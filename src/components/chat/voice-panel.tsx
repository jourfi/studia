"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useAnimationControls,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from "motion/react";
import Avatar from "@winkfold/avatars";
import { Mic, MicOff, PhoneOff, RotateCcw, X } from "lucide-react";
import { Glass } from "@/components/glass";
import { avatarColorProps, type Buddy } from "@/lib/buddy";
import type { VoiceAgent, VoiceContext, VoiceLine, VoiceStatus } from "@/lib/voice";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

const PANEL_W = 340;

/**
 * Voice mode: a sidebar on the right, docked beside the chat like the menu on the left.
 * It shows the buddy and its state (connecting, listening, thinking, speaking); what is
 * said goes into the chat itself through `onLine`. Talks to any `VoiceAgent`.
 */
export function VoicePanel({
  open,
  onClose,
  buddy,
  agent,
  history,
  onLine,
}: {
  open: boolean;
  onClose: () => void;
  buddy: Buddy;
  agent: VoiceAgent;
  /** The chat so far, so the voice agent carries on the same conversation. */
  history: () => VoiceContext["history"];
  /** Every transcript update, again with the same id while a line grows. */
  onLine: (line: VoiceLine) => void;
}) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.aside
          key="voice-panel"
          aria-label={`Voice mode with ${buddy.name}`}
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: PANEL_W, opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 32 }}
          style={{ maxWidth: "calc(100vw - 24px)" }}
          className="fixed inset-y-0 right-0 z-40 shrink-0 overflow-hidden lg:relative lg:inset-auto lg:z-auto"
        >
          <div className="h-full p-3" style={{ width: PANEL_W, maxWidth: "calc(100vw - 24px)" }}>
            <Glass radius={24} height="100%" frost={0.45} className="glass-sidebar">
              <Session buddy={buddy} agent={agent} onClose={onClose} history={history} onLine={onLine} />
            </Glass>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function Session({
  buddy,
  agent,
  onClose,
  history,
  onLine,
}: {
  buddy: Buddy;
  agent: VoiceAgent;
  onClose: () => void;
  history: () => VoiceContext["history"];
  onLine: (line: VoiceLine) => void;
}) {
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [caption, setCaption] = useState<VoiceLine | null>(null);
  const [activity, setActivity] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const level = useMotionValue(0);
  const live = useRef(false);
  // Read through refs so a new parent render doesn't restart the call.
  const out = useRef({ onLine, history });
  useEffect(() => {
    out.current = { onLine, history };
  });

  const start = useCallback(() => {
    setCaption(null);
    setActivity(null);
    setError(null);
    setMuted(false);
    live.current = true;
    // Agents may reuse line ids between calls: make them unique for the chat.
    const call = Math.random().toString(36).slice(2, 8);
    void agent.connect(
      {
        status: (s) => live.current && setStatus(s),
        level: (v) => live.current && level.set(Math.max(0, Math.min(1, v))),
        transcript: (line) => {
          if (!live.current) return;
          const l = { ...line, id: `voice-${call}-${line.id}` };
          setCaption(l);
          out.current.onLine(l);
        },
        error: (message) => {
          if (!live.current) return;
          setError(message);
          setStatus("error");
          setActivity(null);
        },
        activity: (label) => live.current && setActivity(label),
      },
      {
        buddy: { name: buddy.name, personality: buddy.personality, description: buddy.description },
        history: out.current.history(),
      },
    );
  }, [agent, buddy.description, buddy.name, buddy.personality, level]);

  const end = useCallback(() => {
    live.current = false;
    agent.disconnect();
    level.set(0);
    setMuted(false);
    setStatus("idle");
  }, [agent, level]);

  // Opening voice mode starts talking; closing it (or leaving the page) hangs up.
  useEffect(() => {
    const t = setTimeout(start, 250);
    return () => {
      clearTimeout(t);
      live.current = false;
      agent.disconnect();
    };
  }, [agent, start]);

  const active = status !== "idle" && status !== "error";

  return (
    <div className="flex h-full min-h-0 flex-col bg-black/70 text-left">
      {/* header */}
      <div className="flex items-center gap-2 px-5 pt-5">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-semibold">
            Voice mode
            {agent.label && (
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                {agent.label}
              </span>
            )}
          </p>
          <p className="truncate text-xs text-muted-foreground">Talk to {buddy.name} out loud</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close voice mode"
          className="flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* the buddy */}
      <div className="flex flex-col items-center px-5 pt-6 pb-2">
        <Orb
          buddy={buddy}
          status={status}
          level={level}
          muted={muted}
          onStart={start}
        />
        <StatusLabel status={status} name={buddy.name} muted={muted} error={error} activity={activity} />
      </div>

      {/* live caption: the full conversation is in the chat */}
      <Caption line={caption} name={buddy.name} status={status} />

      {/* controls */}
      <div className="flex items-center justify-center gap-4 px-5 pt-3 pb-6">
        {active ? (
          <>
            <RoundButton
              label={muted ? "Unmute microphone" : "Mute microphone"}
              onClick={() => {
                agent.setMuted(!muted);
                setMuted(!muted);
              }}
              className={muted ? "bg-white text-background" : "bg-white/10 hover:bg-white/15"}
            >
              {muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
            </RoundButton>
            <RoundButton label="End conversation" onClick={end} className="size-16 bg-red-500/90 text-white hover:bg-red-500">
              <PhoneOff className="size-6" />
            </RoundButton>
          </>
        ) : (
          <motion.button
            type="button"
            onClick={start}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            className="flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-background"
          >
            {status === "error" ? <RotateCcw className="size-4" /> : <Mic className="size-4" />}
            {status === "error" ? "Try again" : "Start talking"}
          </motion.button>
        )}
      </div>
    </div>
  );
}

/* ---------- the avatar and its states ---------- */

function Orb({
  buddy,
  status,
  level,
  muted,
  onStart,
}: {
  buddy: Buddy;
  status: VoiceStatus;
  level: MotionValue<number>;
  muted: boolean;
  /** Tapping the buddy when no call is running starts one. */
  onStart: () => void;
}) {
  const color = buddy.background;
  const reduce = useReducedMotion();
  const lvl = useSpring(level, { stiffness: 300, damping: 24 });
  const listening = status === "listening";
  const speaking = status === "speaking";
  const idle = status === "idle" || status === "error";
  const [hover, setHover] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [bursts, setBursts] = useState<number[]>([]);
  const react = useAnimationControls();

  // Rings swell with the student's voice; the avatar itself moves with the buddy's.
  const ring1 = useTransform(lvl, (v) => 1 + (listening ? v * 0.22 : 0));
  const ring2 = useTransform(lvl, (v) => 1 + (listening ? v * 0.42 : 0));
  const ring3 = useTransform(lvl, (v) => 1 + (listening ? v * 0.62 : 0));
  const face = useTransform(lvl, (v) => 1 + (speaking ? v * 0.07 : 0));
  const glowOpacity = useTransform(lvl, (v) => (hover ? 0.5 : 0.25) + v * 0.55);

  // The buddy looks toward the pointer: a 3D tilt, and the glow follows.
  const box = useRef<HTMLDivElement>(null);
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  useEffect(() => {
    if (reduce) return;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const move = (e: PointerEvent) => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      px.set(clamp((e.clientX - (r.left + r.width / 2)) / 320));
      py.set(clamp((e.clientY - (r.top + r.height / 2)) / 320));
    };
    const away = () => {
      px.set(0);
      py.set(0);
    };
    window.addEventListener("pointermove", move);
    document.documentElement.addEventListener("pointerleave", away);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", away);
    };
  }, [px, py, reduce]);
  const sx = useSpring(px, { stiffness: 140, damping: 16 });
  const sy = useSpring(py, { stiffness: 140, damping: 16 });
  const rotateY = useTransform(sx, (v) => v * 18);
  const rotateX = useTransform(sy, (v) => -v * 18);
  const lookX = useTransform(sx, (v) => v * 12);
  const lookY = useTransform(sy, (v) => v * 10);
  const glowX = useTransform(sx, (v) => v * 36);
  const glowY = useTransform(sy, (v) => v * 30);
  const glow = useMotionTemplate`radial-gradient(circle, ${color} 0%, transparent 65%)`;

  // A drag ends with a pointer-up on the buddy: that's not a tap.
  const down = useRef({ x: 0, y: 0 });
  const poke = (point: { x: number; y: number }) => {
    if (Math.hypot(point.x - down.current.x, point.y - down.current.y) > 8) return;
    if (idle) onStart();
    // A happy wiggle and a burst of sparks.
    void react.start({
      rotate: [0, -12, 10, -6, 3, 0],
      scale: [1, 1.14, 0.94, 1.04, 1],
      transition: { duration: 0.6, ease: "easeOut" },
    });
    const id = Date.now();
    setBursts((b) => [...b, id]);
    setTimeout(() => setBursts((b) => b.filter((x) => x !== id)), 900);
  };

  return (
    <div ref={box} className="relative flex size-64 items-center justify-center" style={{ perspective: 700 }}>
      {/* glow, following the pointer */}
      <motion.div
        className="absolute inset-2 rounded-full blur-2xl"
        style={{ background: glow, opacity: glowOpacity, x: glowX, y: glowY }}
      />

      {/* sparkles drifting around the buddy */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        animate={reduce ? undefined : { rotate: 360 }}
        transition={{ duration: hover ? 14 : 40, ease: "linear", repeat: Infinity }}
      >
        {SPARKLES.map((sp, i) => (
          <motion.span
            key={i}
            className="absolute rounded-full"
            style={{
              left: `${50 + Math.cos(sp.a) * sp.r}%`,
              top: `${50 + Math.sin(sp.a) * sp.r}%`,
              width: sp.size,
              height: sp.size,
              background: color,
              boxShadow: `0 0 8px ${color}`,
            }}
            animate={{ opacity: [0.15, hover || speaking ? 0.95 : 0.55, 0.15], scale: [0.7, 1.2, 0.7] }}
            transition={{ duration: 2.4 + (i % 3) * 0.7, repeat: Infinity, delay: i * 0.35, ease: "easeInOut" }}
          />
        ))}
      </motion.div>

      {/* idle: a slow arc inviting a tap */}
      <AnimatePresence>
        {idle && !reduce && (
          <motion.div
            key="invite"
            initial={{ opacity: 0 }}
            animate={{ opacity: hover ? 1 : 0.6, rotate: 360 }}
            exit={{ opacity: 0 }}
            transition={{ rotate: { duration: hover ? 2.5 : 6, ease: "linear", repeat: Infinity }, opacity: { duration: 0.3 } }}
            className="absolute size-[176px] rounded-full"
            style={{
              background: `conic-gradient(from 0deg, transparent 0%, ${color} 18%, transparent 40%, transparent 55%, ${color}aa 70%, transparent 90%)`,
              mask: "radial-gradient(circle, transparent 86px, #000 87px)",
              WebkitMask: "radial-gradient(circle, transparent 86px, #000 87px)",
            }}
          />
        )}
      </AnimatePresence>

      {/* listening rings */}
      {[ring3, ring2, ring1].map((scale, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full border"
          style={{
            width: 150,
            height: 150,
            scale,
            borderColor: `${color}${["33", "55", "88"][i]}`,
            opacity: listening && !muted ? 1 : idle ? 0.35 : 0.15,
          }}
        />
      ))}

      {/* connecting: a turning arc */}
      <AnimatePresence>
        {status === "connecting" && (
          <motion.div
            key="arc"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, rotate: 360 }}
            exit={{ opacity: 0 }}
            transition={{ rotate: { duration: 1.1, ease: "linear", repeat: Infinity }, opacity: { duration: 0.2 } }}
            className="absolute size-[164px] rounded-full"
            style={{
              background: `conic-gradient(from 0deg, transparent 0%, ${color} 30%, transparent 32%)`,
              mask: "radial-gradient(circle, transparent 78px, #000 79px)",
              WebkitMask: "radial-gradient(circle, transparent 78px, #000 79px)",
            }}
          />
        )}
      </AnimatePresence>

      {/* thinking: dots orbiting */}
      <AnimatePresence>
        {status === "thinking" && (
          <motion.div
            key="orbit"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1, rotate: 360 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ rotate: { duration: 2.2, ease: "linear", repeat: Infinity }, default: { duration: 0.3 } }}
            className="absolute size-[176px]"
          >
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className="absolute left-1/2 top-0 -ml-1.5 size-3 rounded-full"
                style={{ background: color, rotate: i * 120, transformOrigin: "6px 88px" }}
                animate={{ scale: [1, 1.5, 1] }}
                transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.3 }}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* sparks when poked */}
      {bursts.map((id) => (
        <Burst key={id} color={color} />
      ))}

      {/* the buddy: tilts toward the pointer, bobs, reacts, and can be dragged around */}
      <motion.div style={{ rotateX, rotateY, x: lookX, y: lookY, transformStyle: "preserve-3d" }}>
        <motion.div
          style={{ scale: face }}
          animate={
            dragging
              ? { y: 0, rotate: 0 }
              : idle
                ? { y: [0, -5, 0], rotate: 0 }
                : status === "thinking"
                  ? { y: 0, rotate: [-4, 4, -4] }
                  : speaking
                    ? { y: [0, -6, 0], rotate: 0 }
                    : { y: 0, rotate: 0 }
          }
          transition={
            status === "thinking"
              ? { duration: 1.6, repeat: Infinity, ease: "easeInOut" }
              : speaking
                ? { duration: 0.5, repeat: Infinity, ease: "easeInOut" }
                : { duration: 3, repeat: Infinity, ease: "easeInOut" }
          }
        >
          <motion.div animate={react}>
            <motion.button
              type="button"
              aria-label={idle ? `Start talking to ${buddy.name}` : buddy.name}
              title={idle ? `Tap ${buddy.name} to start talking` : undefined}
              onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY })}
              onTap={(e, info) => poke(e.type.startsWith("key") ? down.current : { x: info.point.x - window.scrollX, y: info.point.y - window.scrollY })}
              onHoverStart={() => setHover(true)}
              onHoverEnd={() => setHover(false)}
              drag={!reduce}
              dragSnapToOrigin
              dragElastic={0.35}
              dragTransition={{ bounceStiffness: 420, bounceDamping: 14 }}
              onDragStart={() => setDragging(true)}
              onDragEnd={() => setDragging(false)}
              whileHover={{ scale: 1.07 }}
              whileTap={{ scale: 0.92 }}
              whileDrag={{ scale: 1.12, rotate: 6, cursor: "grabbing" }}
              className={cn(
                "relative cursor-pointer touch-none rounded-[34px] shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                status === "error" && "grayscale",
              )}
            >
              <Avatar
                avatar={buddy.avatar}
                {...avatarColorProps(buddy.avatar, buddy.background)}
                size={120}
                shape="squircle"
                motion={speaking || listening || hover || dragging ? "always" : "off"}
              />
              {muted && (
                <span className="absolute -right-2 -bottom-2 flex size-8 items-center justify-center rounded-full bg-white text-background shadow-lg">
                  <MicOff className="size-4" />
                </span>
              )}
            </motion.button>
          </motion.div>
        </motion.div>
      </motion.div>

      {/* idle + hover: a little "tap to talk" bubble */}
      <AnimatePresence>
        {idle && hover && !dragging && (
          <motion.span
            key="tip"
            initial={{ opacity: 0, y: 6, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.95 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="pointer-events-none absolute top-2 rounded-full bg-white px-3 py-1 text-xs font-semibold text-background shadow-lg"
          >
            Tap to talk
          </motion.span>
        )}
      </AnimatePresence>

      {/* speaking: bars under the avatar */}
      <div className="pointer-events-none absolute bottom-3 flex h-6 items-end gap-1">
        {[0.55, 0.85, 1, 0.75, 0.5].map((k, i) => (
          <Bar key={i} level={lvl} k={k} on={speaking} color={color} />
        ))}
      </div>
    </div>
  );
}

/** Where the drifting sparkles sit around the buddy (angle in radians, radius in % of the box). */
const SPARKLES = [
  { a: 0.3, r: 44, size: 5 },
  { a: 1.2, r: 40, size: 3 },
  { a: 2.1, r: 46, size: 4 },
  { a: 3.0, r: 41, size: 6 },
  { a: 3.9, r: 45, size: 3 },
  { a: 4.8, r: 42, size: 5 },
  { a: 5.6, r: 47, size: 4 },
];

/** A ring of sparks flying out from the buddy. */
function Burst({ color }: { color: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        const d = 95 + (i % 3) * 18;
        return (
          <motion.span
            key={i}
            className="absolute rounded-full"
            style={{ width: i % 2 ? 6 : 9, height: i % 2 ? 6 : 9, background: i % 3 ? color : "#fff" }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 0.6 }}
            animate={{ x: Math.cos(a) * d, y: Math.sin(a) * d, opacity: 0, scale: 1.2 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          />
        );
      })}
    </div>
  );
}

function Bar({ level, k, on, color }: { level: MotionValue<number>; k: number; on: boolean; color: string }) {
  const h = useTransform(level, (v) => (on ? 4 + v * 20 * k : 4));
  return (
    <motion.span
      className="w-1.5 rounded-full"
      style={{ height: h, background: color }}
      animate={{ opacity: on ? 1 : 0 }}
      transition={{ duration: 0.25 }}
    />
  );
}

function StatusLabel({
  status,
  name,
  muted,
  error,
  activity,
}: {
  status: VoiceStatus;
  name: string;
  muted: boolean;
  error: string | null;
  /** What the buddy is doing, e.g. "Searching your notes". */
  activity: string | null;
}) {
  const text = {
    idle: "Ready when you are",
    connecting: "Connecting…",
    listening: muted ? "Microphone muted" : "Listening…",
    thinking: "Thinking…",
    speaking: `${name} is speaking`,
    error: "Couldn't connect",
  }[status];
  const hint = {
    idle: `Tap ${name} or Start talking to begin.`,
    connecting: "Getting your buddy on the line.",
    listening: muted ? "Unmute to keep talking." : "Go ahead, just talk.",
    thinking: "Working on an answer.",
    speaking: "Just talk to interrupt.",
    error: error ?? "Something went wrong.",
  }[status];
  return (
    <div className="mt-2 min-h-12 text-center">
      <AnimatePresence mode="wait">
        <motion.div
          key={status + String(muted) + (activity ?? "")}
          initial={{ opacity: 0, y: 6, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -4, filter: "blur(4px)" }}
          transition={{ duration: 0.25, ease: EASE }}
        >
          <p className={cn("text-base font-semibold", (status === "thinking" || status === "connecting") && "studia-shimmer")}>
            {text}
          </p>
          <p
            className={cn(
              "text-xs",
              status === "error" ? "text-red-300" : "text-muted-foreground",
              activity && status !== "error" && "studia-shimmer",
            )}
          >
            {activity && status !== "error" ? `${activity}…` : hint}
          </p>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Caption({ line, name, status }: { line: VoiceLine | null; name: string; status: VoiceStatus }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-center px-6">
      <AnimatePresence mode="wait">
        {line && status !== "idle" ? (
          <motion.div
            key={line.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: EASE }}
            className="text-center"
          >
            <p className="mb-1 text-[10px] font-medium tracking-wide text-muted-foreground/70 uppercase">
              {line.role === "user" ? "You" : name}
            </p>
            <p className="line-clamp-4 text-sm leading-relaxed text-foreground/90">
              {line.text}
              {!line.final && <span className="studia-caret" />}
            </p>
          </motion.div>
        ) : (
          <motion.p
            key="hint"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="text-center text-xs text-muted-foreground/70"
          >
            Everything you say shows up in the chat.
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function RoundButton({
  label,
  onClick,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.92 }}
      className={cn("flex size-12 items-center justify-center rounded-full transition-colors", className)}
    >
      {children}
    </motion.button>
  );
}

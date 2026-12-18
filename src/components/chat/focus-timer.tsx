"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Coffee, Minus, Pause, Play, Plus, RotateCcw, SkipForward, Square, Timer, X } from "lucide-react";
import { Glass } from "@/components/glass";
import {
  chime,
  focus,
  formatClock,
  isRunning,
  MODE_LABEL,
  remainingOf,
  totalOf,
  useFocusState,
  useNow,
  type FocusMode,
} from "@/lib/focus";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;
const MODES: FocusMode[] = ["focus", "short", "long"];

/** Live timer values for any component. */
function useTimer() {
  const s = useFocusState();
  const running = isRunning(s);
  const now = useNow(running);
  const total = totalOf(s);
  // `now` can lag a tick right after starting; never show more than the full block.
  const left = Math.min(total, remainingOf(s, now));
  return { s, running, left, total, progress: total ? 1 - left / total : 0 };
}

/** Circular progress ring. */
function Ring({
  progress,
  size,
  stroke,
  color,
  children,
}: {
  progress: number;
  size: number;
  stroke: number;
  color: string;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgb(255 255 255 / 0.1)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, Math.max(0, progress)))}
          style={{ transition: "stroke-dashoffset 0.3s linear" }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

/**
 * Runs once in the page: finishes a block at zero (chime + next block lined up)
 * and shows the time left in the tab title while the timer runs.
 */
export function FocusWatcher() {
  const { s, running, left } = useTimer();
  const base = useRef<string | null>(null);

  useEffect(() => {
    if (running && left <= 0) {
      chime();
      focus.complete();
    }
  }, [running, left]);

  useEffect(() => {
    if (base.current === null) base.current = document.title;
    document.title = running ? `${formatClock(left)} · ${MODE_LABEL[s.mode]}` : base.current;
  }, [running, left, s.mode]);
  useEffect(
    () => () => {
      if (base.current !== null) document.title = base.current;
    },
    [],
  );
  return null;
}

/* ---------- Sidebar ---------- */

export function SidebarFocus({
  collapsed,
  onOpen,
  color,
}: {
  collapsed: boolean;
  onOpen: () => void;
  color: string;
}) {
  const { s, running, left, progress } = useTimer();
  const ring = s.mode === "focus" ? color : "#A3B18A";

  if (collapsed)
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Pomodoro, ${formatClock(left)} left`}
        title={`${MODE_LABEL[s.mode]} · ${formatClock(left)}`}
        className="flex flex-col items-center gap-1 rounded-xl p-1.5 transition-colors hover:bg-white/[0.07]"
      >
        <Ring progress={progress} size={40} stroke={3} color={ring}>
          {running ? (
            <span className="text-[10px] font-semibold tabular-nums">{Math.ceil(left / 60_000)}m</span>
          ) : (
            <Timer className="size-4 text-muted-foreground" />
          )}
        </Ring>
      </button>
    );

  return (
    <div className="mt-2 flex items-center gap-3 rounded-2xl bg-white/[0.05] p-2.5 transition-colors hover:bg-white/[0.08]">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Ring progress={progress} size={40} stroke={3} color={ring}>
          {s.mode === "focus" ? <Timer className="size-4" /> : <Coffee className="size-4" />}
        </Ring>
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-none tabular-nums">{formatClock(left)}</p>
          <p className="mt-1 truncate text-[11px] text-muted-foreground">
            {s.task && s.mode === "focus" ? s.task : MODE_LABEL[s.mode]}
            {s.done > 0 && ` · ${s.done} today`}
          </p>
        </div>
      </button>
      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        onClick={() => focus.toggle()}
        aria-label={running ? "Pause" : "Start"}
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-background"
      >
        {running ? (
          <Pause className="size-4 fill-current" />
        ) : (
          <Play className="ml-0.5 size-4 fill-current" />
        )}
      </motion.button>
    </div>
  );
}

/* ---------- Modal ---------- */

export function FocusModal({ open, onClose, color }: { open: boolean; onClose: () => void; color: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === " " && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        focus.toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="focus"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.25, delay: 0.05 } }}
        >
          <motion.button
            type="button"
            aria-label="Close timer"
            tabIndex={-1}
            onClick={onClose}
            className="absolute inset-0 cursor-default bg-black/55"
            initial={{ backdropFilter: "blur(0px)" }}
            animate={{ backdropFilter: "blur(18px)" }}
            exit={{ backdropFilter: "blur(0px)" }}
            transition={{ duration: 0.4, ease: EASE }}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Pomodoro timer"
            className="relative z-10 w-[min(440px,100%)]"
            initial={{ opacity: 0, y: 28, scale: 0.96, filter: "blur(14px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: 16, scale: 0.98, filter: "blur(10px)" }}
            transition={{ duration: 0.45, ease: EASE }}
          >
            <Glass radius={32} frost={0.75} className="glass-sidebar">
              <FocusPanel onClose={onClose} color={color} />
            </Glass>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function FocusPanel({ onClose, color }: { onClose: () => void; color: string }) {
  const { s, running, left, total, progress } = useTimer();
  const ring = s.mode === "focus" ? color : "#A3B18A";
  const started = running || left < total;

  return (
    <div className="flex flex-col items-center gap-6 bg-black/75 px-6 pb-7 pt-5 text-center">
      <div className="flex w-full items-center justify-between">
        <p className="text-sm font-medium text-muted-foreground">Pomodoro</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Mode switch */}
      <div className="inline-flex rounded-full bg-white/[0.06] p-1">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => focus.setMode(m)}
            className={cn(
              "relative rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors sm:text-sm",
              s.mode === m ? "text-background" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {s.mode === m && (
              <motion.span
                layoutId="focus-mode"
                className="absolute inset-0 rounded-full bg-white"
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative">{MODE_LABEL[m]}</span>
            {s.mode !== m && s.saved[m] !== undefined && (
              <span
                title={`${formatClock(s.saved[m] ?? 0)} left`}
                className="absolute right-1.5 top-1.5 size-1.5 rounded-full"
                style={{ background: m === "focus" ? color : "#A3B18A" }}
              />
            )}
          </button>
        ))}
      </div>

      {/* Countdown */}
      <Ring progress={progress} size={232} stroke={8} color={ring}>
        <div className="flex flex-col items-center">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p
              key={formatClock(left)}
              initial={{ opacity: 0.4, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="text-6xl font-semibold tracking-tight tabular-nums"
            >
              {formatClock(left)}
            </motion.p>
          </AnimatePresence>
          {!started ? (
            <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              <StepButton label="Shorter" onClick={() => focus.setMinutes(s.mode, s.minutes[s.mode] - 5)}>
                <Minus className="size-3" />
              </StepButton>
              {s.minutes[s.mode]} min
              <StepButton label="Longer" onClick={() => focus.setMinutes(s.mode, s.minutes[s.mode] + 5)}>
                <Plus className="size-3" />
              </StepButton>
            </div>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">{running ? MODE_LABEL[s.mode] : "Paused"}</p>
          )}
        </div>
      </Ring>

      {s.mode === "focus" && (
        <input
          value={s.task}
          onChange={(e) => focus.setTask(e.target.value)}
          placeholder="What are you working on?"
          maxLength={80}
          className="w-full rounded-2xl bg-white/[0.07] px-4 py-2.5 text-center text-sm outline-none placeholder:text-muted-foreground/60 focus:ring-1 focus:ring-white/25"
        />
      )}

      {/* Controls */}
      <div className="flex items-center gap-4">
        <ControlButton label="Restart" onClick={() => focus.reset()} disabled={!started}>
          <RotateCcw className="size-5" />
        </ControlButton>
        <motion.button
          type="button"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.92 }}
          onClick={() => focus.toggle()}
          aria-label={running ? "Pause" : started ? "Resume" : "Start"}
          className="flex size-16 items-center justify-center rounded-full bg-white text-background shadow-[0_10px_40px_-10px_rgb(255_255_255/0.5)]"
        >
          {running ? (
            <Pause className="size-6 fill-current" />
          ) : (
            <Play className="ml-1 size-6 fill-current" />
          )}
        </motion.button>
        <ControlButton label="Skip to next" onClick={() => focus.skip()}>
          <SkipForward className="size-5" />
        </ControlButton>
      </div>

      <div className="flex w-full items-center justify-between text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5" aria-label={`${s.done} focus sessions today`}>
          {Array.from({ length: 4 }, (_, i) => (
            <span
              key={i}
              className="size-2 rounded-full transition-colors"
              style={{
                background:
                  i < s.done % 4 || (s.done > 0 && s.done % 4 === 0) ? color : "rgb(255 255 255 / 0.15)",
              }}
            />
          ))}
          <span className="ml-1">{s.done} today</span>
        </div>
        {started && (
          <button
            type="button"
            onClick={() => focus.stop()}
            className="flex items-center gap-1 transition-colors hover:text-foreground"
          >
            <Square className="size-3 fill-current" /> Stop
          </button>
        )}
      </div>
    </div>
  );
}

function ControlButton({
  children,
  label,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.9 }}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="flex size-12 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/15 disabled:opacity-40"
    >
      {children}
    </motion.button>
  );
}

function StepButton({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex size-5 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20 hover:text-foreground"
    >
      {children}
    </button>
  );
}

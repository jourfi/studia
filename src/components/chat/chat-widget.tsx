"use client";

import { useEffect, useState } from "react";
import Avatar from "@winkfold/avatars";
import { AnimatePresence, motion } from "motion/react";
import { BookmarkPlus, Check, Layers, ListChecks, Network, PenTool } from "lucide-react";
import { FlashcardsView, MindMapView, PracticeView, QuizView } from "@/components/chat/study-apps";
import { newId } from "@/lib/chats";
import { loadKnowledge, saveKnowledge } from "@/lib/knowledge";
import { resultToMarkdown, type WidgetResult } from "@/lib/study-apps";
import { avatarColorProps, type Buddy } from "@/lib/buddy";
import { cn, shuffle } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

const META: Record<WidgetResult["app"], { label: string; icon: typeof ListChecks; building: string }> = {
  quiz: { label: "Quiz", icon: ListChecks, building: "Building your quiz…" },
  flashcards: { label: "Flashcards", icon: Layers, building: "Making your flashcards…" },
  mindmap: { label: "Mind map", icon: Network, building: "Mapping it out…" },
  practice: { label: "Practice problems", icon: PenTool, building: "Writing practice problems…" },
};

/** An interactive quiz / flashcards / mind map / practice set inside the chat. */
export function ChatWidget({ result }: { result: WidgetResult }) {
  const meta = META[result.app];
  const [saved, setSaved] = useState(false);

  const save = () => {
    const k = loadKnowledge();
    const now = Date.now();
    saveKnowledge({
      ...k,
      notes: [
        {
          id: newId(),
          title: `${meta.label}: ${result.data.title}`.slice(0, 80),
          text: resultToMarkdown(result),
          subjectId: null,
          result,
          createdAt: now,
          updatedAt: now,
        },
        ...k.notes,
      ],
    });
    setSaved(true);
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 16, scale: 0.98, filter: "blur(8px)" }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
      transition={{ duration: 0.5, ease: EASE }}
      className="glass-card overflow-hidden rounded-3xl"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-white/[0.06] px-4 py-3 sm:px-5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10">
          <meta.icon className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{meta.label}</p>
          <h3 className="truncate font-semibold">{result.data.title}</h3>
        </div>
        <button
          type="button"
          onClick={save}
          disabled={saved}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-white/15 disabled:opacity-70"
        >
          {saved ? <Check className="size-3.5" /> : <BookmarkPlus className="size-3.5" />}
          {saved ? "Saved" : "Save to notes"}
        </button>
      </header>
      <div className="p-4 sm:p-5">
        {result.app === "quiz" && <QuizView quiz={result.data} />}
        {result.app === "flashcards" && <FlashcardsView deck={result.data} />}
        {result.app === "mindmap" && <MindMapView map={result.data} />}
        {result.app === "practice" && <PracticeView set={result.data} />}
      </div>
    </motion.section>
  );
}

const LINES: Record<WidgetResult["app"], string[]> = {
  quiz: [
    "Picking the trickiest questions…",
    "Hiding the right answers among the wrong ones…",
    "Making the wrong answers look convincing…",
    "Checking every answer twice…",
    "Writing explanations for each answer…",
    "Mixing easy and hard questions…",
  ],
  flashcards: [
    "Finding the facts worth remembering…",
    "Writing the fronts…",
    "Keeping the backs short and clear…",
    "Shuffling the deck…",
    "Cutting the cards to size…",
  ],
  mindmap: [
    "Finding the big ideas…",
    "Growing the branches…",
    "Connecting the dots…",
    "Trimming the labels…",
    "Arranging it so it all makes sense…",
  ],
  practice: [
    "Writing the problems…",
    "Working out every solution…",
    "Leaving hints, not answers…",
    "Tuning the difficulty…",
    "Double-checking the math…",
  ],
};

const TITLE: Record<WidgetResult["app"], string> = {
  quiz: "Generating your quiz",
  flashcards: "Making your flashcards",
  mindmap: "Drawing your mind map",
  practice: "Writing practice problems",
};

/** Placeholder card while Claude writes the widget: the buddy at work, rotating lines, a sketch of the result. */
export function WidgetBuilding({ app, buddy }: { app: WidgetResult["app"]; buddy: Buddy }) {
  const meta = META[app];
  const [lines] = useState(() => shuffle(LINES[app]));
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % lines.length), 2200);
    return () => clearInterval(t);
  }, [lines.length]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 14, filter: "blur(8px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 0.97, filter: "blur(8px)", transition: { duration: 0.25 } }}
      transition={{ duration: 0.45, ease: EASE }}
      className="glass-card relative overflow-hidden rounded-3xl p-5"
      role="status"
      aria-live="polite"
    >
      {/* soft glow in the buddy color */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute -left-16 -top-16 size-56 rounded-full blur-3xl"
        style={{ background: buddy.background }}
        animate={{ opacity: [0.12, 0.3, 0.12], scale: [1, 1.15, 1] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
      />

      <div className="relative flex items-center gap-4">
        {/* Buddy at work, with the tool orbiting */}
        <div className="relative size-16 shrink-0">
          <motion.div
            animate={{ y: [0, -5, 0], rotate: [0, -3, 3, 0] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
          >
            <Avatar
              avatar={buddy.avatar}
              {...avatarColorProps(buddy.avatar, buddy.background)}
              size={64}
              shape="squircle"
              motion="always"
            />
          </motion.div>
          <motion.div
            aria-hidden
            className="absolute inset-[-10px]"
            animate={{ rotate: 360 }}
            transition={{ duration: 3.5, repeat: Infinity, ease: "linear" }}
          >
            <span className="absolute left-1/2 top-0 flex size-6 -translate-x-1/2 items-center justify-center rounded-full bg-white text-background shadow-lg">
              <meta.icon className="size-3.5" />
            </span>
          </motion.div>
          {[0, 1, 2].map((n) => (
            <motion.span
              key={n}
              aria-hidden
              className="absolute -right-1 top-2 text-[10px]"
              initial={{ opacity: 0, y: 0, x: 0 }}
              animate={{ opacity: [0, 1, 0], y: -18, x: 6 + n * 4 }}
              transition={{ duration: 1.4, repeat: Infinity, delay: n * 0.45, ease: "easeOut" }}
            >
              ✦
            </motion.span>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <p className="flex items-baseline text-sm font-semibold">
            {TITLE[app]}
            <span className="ml-0.5 inline-flex">
              {[0, 1, 2].map((d) => (
                <motion.span
                  key={d}
                  animate={{ opacity: [0.2, 1, 0.2] }}
                  transition={{ duration: 1.2, repeat: Infinity, delay: d * 0.2 }}
                >
                  .
                </motion.span>
              ))}
            </span>
          </p>
          <div className="relative mt-1 h-5 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.p
                key={i}
                initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -10, filter: "blur(4px)" }}
                transition={{ duration: 0.35, ease: EASE }}
                className="truncate text-xs text-muted-foreground"
              >
                {buddy.name} is {lines[i].charAt(0).toLowerCase() + lines[i].slice(1)}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* A shimmering sketch of what's coming */}
      <div className="relative mt-5 space-y-2">
        {app === "quiz" && (
          <>
            <Skeleton className="h-4 w-3/4" />
            <div className="grid gap-2 sm:grid-cols-2">
              {[0, 1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-10" delay={n * 0.12} />
              ))}
            </div>
          </>
        )}
        {app === "flashcards" && (
          <div className="relative mx-auto h-24 w-full max-w-xs">
            {[2, 1, 0].map((n) => (
              <motion.div
                key={n}
                className="absolute inset-0 rounded-2xl bg-white/[0.06] ring-1 ring-white/10"
                style={{ zIndex: 3 - n }}
                animate={{ rotate: [n * 4 - 4, n * -4 + 4, n * 4 - 4], y: n * 4 }}
                transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut", delay: n * 0.15 }}
              />
            ))}
          </div>
        )}
        {app === "mindmap" && (
          <div className="grid gap-2 sm:grid-cols-3">
            {[0, 1, 2].map((n) => (
              <div key={n} className="space-y-1.5">
                <Skeleton className="h-6 w-2/3" delay={n * 0.15} />
                <Skeleton className="h-3 w-full" delay={n * 0.15 + 0.1} />
                <Skeleton className="h-3 w-4/5" delay={n * 0.15 + 0.2} />
              </div>
            ))}
          </div>
        )}
        {app === "practice" &&
          [0, 1].map((n) => (
            <div key={n} className="space-y-1.5 rounded-xl bg-white/[0.03] p-3">
              <Skeleton className="h-3 w-1/4" delay={n * 0.2} />
              <Skeleton className="h-4 w-5/6" delay={n * 0.2 + 0.1} />
            </div>
          ))}
      </div>
    </motion.div>
  );
}

function Skeleton({ className, delay = 0 }: { className?: string; delay?: number }) {
  return (
    <motion.div
      className={cn("rounded-lg bg-white/[0.07]", className)}
      animate={{ opacity: [0.45, 1, 0.45] }}
      transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut", delay }}
    />
  );
}

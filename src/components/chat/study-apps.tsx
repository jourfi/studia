"use client";

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  BookmarkPlus,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  Lightbulb,
  ListChecks,
  Network,
  NotebookText,
  PenTool,
  RotateCcw,
  ScrollText,
  Sparkles,
  X,
} from "lucide-react";
import { Glass } from "@/components/glass";
import { Markdown, MathText } from "@/components/markdown";
import { newId } from "@/lib/chats";
import { loadKnowledge, saveKnowledge, upcoming, type Knowledge } from "@/lib/knowledge";
import type { Buddy } from "@/lib/buddy";
import {
  resultToMarkdown,
  type AppId,
  type AppRequest,
  type AppResult,
  type Flashcards,
  type MindMap,
  type Practice,
  type Quiz,
} from "@/lib/study-apps";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

type AppDef = {
  id: AppId;
  name: string;
  blurb: string;
  icon: ComponentType<{ className?: string }>;
  counts?: number[];
  placeholder: string;
  topicOptional?: boolean;
};

export const APPS: AppDef[] = [
  {
    id: "quiz",
    name: "Quiz generator",
    blurb: "Multiple choice, scored",
    icon: ListChecks,
    counts: [5, 10, 15],
    placeholder: "e.g. The French Revolution",
  },
  {
    id: "flashcards",
    name: "Flashcards",
    blurb: "Flip, learn, repeat",
    icon: Layers,
    counts: [8, 15, 25],
    placeholder: "e.g. Spanish irregular verbs",
  },
  {
    id: "mindmap",
    name: "Mind map",
    blurb: "See how ideas connect",
    icon: Network,
    placeholder: "e.g. Photosynthesis",
  },
  {
    id: "practice",
    name: "Practice problems",
    blurb: "Hints and worked solutions",
    icon: PenTool,
    counts: [3, 5, 8],
    placeholder: "e.g. Quadratic equations",
  },
  {
    id: "summary",
    name: "Summarizer",
    blurb: "Just the key points",
    icon: FileText,
    placeholder: "Pick a note, or paste a topic",
  },
  {
    id: "cheatsheet",
    name: "Cheat sheet",
    blurb: "One page before the exam",
    icon: ScrollText,
    placeholder: "e.g. Organic chemistry reactions",
  },
  {
    id: "explain",
    name: "Explain a concept",
    blurb: "In plain words",
    icon: Lightbulb,
    placeholder: "e.g. Entropy",
  },
  {
    id: "plan",
    name: "Study planner",
    blurb: "A week around your exams",
    icon: CalendarDays,
    placeholder: "Anything to focus on? (optional)",
    topicOptional: true,
  },
];

const LOADING_LINES = [
  "Reading your material…",
  "Picking out what matters…",
  "Putting it together…",
  "Almost there…",
];

/* ------------------------------------------------------------------ */

export function StudyApps({ open, onClose, buddy }: { open: boolean; onClose: () => void; buddy: Buddy }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="apps"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.25, delay: 0.05 } }}
        >
          <motion.button
            type="button"
            aria-label="Close study apps"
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
            aria-label="Study apps"
            className="relative z-10 h-[min(760px,92dvh)] w-[min(980px,100%)]"
            initial={{ opacity: 0, y: 28, scale: 0.97, filter: "blur(14px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: 16, scale: 0.98, filter: "blur(10px)" }}
            transition={{ duration: 0.45, ease: EASE }}
          >
            <Glass radius={28} frost={0.75} height="100%" className="glass-sidebar">
              <AppsPanel buddy={buddy} onClose={onClose} />
            </Glass>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function AppsPanel({ buddy, onClose }: { buddy: Buddy; onClose: () => void }) {
  const [app, setApp] = useState<AppDef | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-black/75 text-left">
      <div className="flex items-center gap-3 px-5 pb-3 pt-5 sm:px-6">
        {app ? (
          <button
            type="button"
            onClick={() => setApp(null)}
            className="flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> All apps
          </button>
        ) : (
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Study apps</h2>
            <p className="text-sm text-muted-foreground">
              Tools {buddy.name} builds for you, from a topic or your notes.
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="ml-auto flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-2 [scrollbar-width:thin] sm:px-6">
        <AnimatePresence mode="wait" initial={false}>
          {app ? (
            <motion.div
              key={app.id}
              initial={{ opacity: 0, y: 12, filter: "blur(8px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.35, ease: EASE } }}
              exit={{ opacity: 0, y: -8, filter: "blur(8px)", transition: { duration: 0.18 } }}
              className="h-full"
            >
              <AppRunner app={app} buddy={buddy} />
            </motion.div>
          ) : (
            <motion.div
              key="grid"
              className="grid grid-cols-2 gap-3 md:grid-cols-4"
              initial="hidden"
              animate="show"
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              variants={{ show: { transition: { staggerChildren: 0.04, delayChildren: 0.1 } } }}
            >
              {APPS.map((a) => (
                <motion.button
                  key={a.id}
                  type="button"
                  onClick={() => setApp(a)}
                  variants={{
                    hidden: { opacity: 0, y: 16, filter: "blur(8px)" },
                    show: {
                      opacity: 1,
                      y: 0,
                      filter: "blur(0px)",
                      transition: { duration: 0.45, ease: EASE },
                    },
                  }}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.97 }}
                  className="group flex min-h-40 flex-col justify-between rounded-2xl bg-white/[0.05] p-4 text-left transition-colors hover:bg-white/[0.09]"
                >
                  <div className="flex size-11 items-center justify-center rounded-xl bg-white/10 transition-transform group-hover:scale-105">
                    <a.icon className="size-5" />
                  </div>
                  <div>
                    <p className="font-semibold">{a.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{a.blurb}</p>
                  </div>
                </motion.button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ---------- Setup → generate → result ---------- */

function AppRunner({ app, buddy }: { app: AppDef; buddy: Buddy }) {
  const [k, setK] = useState<Knowledge>(() => loadKnowledge());
  const [mode, setMode] = useState<"topic" | "note">(() => (loadKnowledge().notes.length ? "note" : "topic"));
  const [topic, setTopic] = useState("");
  const [noteId, setNoteId] = useState<string | null>(null);
  const [count, setCount] = useState(app.counts?.[1] ?? 10);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [result, setResult] = useState<AppResult | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const note = k.notes.find((n) => n.id === noteId) ?? null;
  const ready = mode === "note" ? !!note : app.topicOptional || !!topic.trim();

  const generate = async () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setStatus("loading");
    setSaved(false);
    setError("");
    const body: AppRequest = {
      app: app.id,
      topic: mode === "topic" ? topic : app.id === "plan" ? topic : "",
      source: mode === "note" && note ? { title: note.title, text: note.text } : undefined,
      count: app.counts ? count : undefined,
      buddy: { name: buddy.name, personality: buddy.personality, description: buddy.description },
      events:
        app.id === "plan"
          ? upcoming(k.events).map((e) => ({
              title: e.title,
              date: e.date,
              kind: e.kind,
              subject: k.subjects.find((s) => s.id === e.subjectId)?.name,
            }))
          : undefined,
    };
    // The planner can run with no topic at all.
    if (app.id === "plan" && !body.topic.trim() && !body.source) body.topic = "My upcoming week";
    try {
      const res = await fetch("/api/study-tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const json = (await res.json()) as AppResult | { error: string };
      if (!res.ok || "error" in json) {
        setError("error" in json ? json.error : "Something went wrong.");
        setStatus("error");
        return;
      }
      setResult(json);
      setStatus("done");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError("Couldn't reach the server. Is the dev server running?");
      setStatus("error");
    }
  };

  const saveToNotes = () => {
    if (!result) return;
    const fresh = loadKnowledge();
    const now = Date.now();
    const next: Knowledge = {
      ...fresh,
      notes: [
        {
          id: newId(),
          title: `${app.name}: ${resultTitle(result)}`.slice(0, 80),
          text: resultToMarkdown(result),
          subjectId: note?.subjectId ?? null,
          result,
          source: note ? note.title : undefined,
          createdAt: now,
          updatedAt: now,
        },
        ...fresh.notes,
      ],
    };
    saveKnowledge(next);
    setK(next);
    setSaved(true);
  };

  if (status === "loading") return <Generating app={app} />;

  if (status === "done" && result)
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-white/10">
              <app.icon className="size-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{app.name}</p>
              <h3 className="font-semibold">{resultTitle(result)}</h3>
            </div>
          </div>
          <Pill onClick={() => setStatus("idle")}>
            <ArrowLeft className="size-3.5" /> Change
          </Pill>
          <Pill onClick={generate}>
            <RotateCcw className="size-3.5" /> New version
          </Pill>
          <Pill onClick={saveToNotes} primary disabled={saved}>
            {saved ? <Check className="size-3.5" /> : <BookmarkPlus className="size-3.5" />}
            {saved ? "Saved to notes" : "Save to notes"}
          </Pill>
        </div>
        <ResultView result={result} />
      </div>
    );

  return (
    <div className="mx-auto max-w-xl space-y-5 pt-2">
      <div className="flex items-center gap-3">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-white/10">
          <app.icon className="size-6" />
        </div>
        <div>
          <h3 className="text-xl font-semibold">{app.name}</h3>
          <p className="text-sm text-muted-foreground">{app.blurb}</p>
        </div>
      </div>

      <div className="inline-flex rounded-full bg-white/[0.06] p-1">
        {(
          [
            ["note", "From my notes"],
            ["topic", "Any topic"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={cn(
              "relative rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              mode === id ? "text-background" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {mode === id && (
              <motion.span
                layoutId="app-source"
                className="absolute inset-0 rounded-full bg-white"
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative">{label}</span>
          </button>
        ))}
      </div>

      {mode === "topic" ? (
        <input
          autoFocus
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && ready) generate();
          }}
          placeholder={app.placeholder}
          maxLength={200}
          className="w-full rounded-2xl bg-white/[0.07] px-4 py-3 text-base outline-none ring-1 ring-transparent placeholder:text-muted-foreground/60 focus:ring-white/25"
        />
      ) : k.notes.length === 0 ? (
        <p className="rounded-2xl bg-white/[0.04] p-4 text-sm text-muted-foreground">
          You haven&apos;t saved any study notes yet. Add some in{" "}
          <span className="text-foreground">My study notes</span>, or switch to{" "}
          <span className="text-foreground">Any topic</span>.
        </p>
      ) : (
        <ul className="max-h-60 space-y-1 overflow-y-auto rounded-2xl bg-white/[0.04] p-1.5 [scrollbar-width:thin]">
          {k.notes.map((n) => {
            const s = k.subjects.find((x) => x.id === n.subjectId);
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => setNoteId(n.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors",
                    noteId === n.id ? "bg-white text-background" : "hover:bg-white/[0.07]",
                  )}
                >
                  <NotebookText className="size-4 shrink-0 opacity-70" />
                  <span className="min-w-0 flex-1 truncate">{n.title}</span>
                  {s && (
                    <span className="flex shrink-0 items-center gap-1.5 text-xs opacity-70">
                      <span className="size-1.5 rounded-full" style={{ background: s.color }} />
                      {s.name}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {app.id === "plan" && mode === "note" && (
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={app.placeholder}
          className="w-full rounded-2xl bg-white/[0.07] px-4 py-3 text-sm outline-none focus:ring-1 focus:ring-white/25"
        />
      )}

      {app.id === "plan" && (
        <p className="text-xs text-muted-foreground">
          Uses your {upcoming(k.events).length} upcoming class{upcoming(k.events).length === 1 ? "" : "es"},
          exams and deadlines from Course planning.
        </p>
      )}

      {app.counts && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">How many</span>
          {app.counts.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCount(c)}
              className={cn(
                "rounded-full px-3 py-1 text-xs tabular-nums transition-colors",
                count === c
                  ? "bg-white text-background"
                  : "bg-white/[0.07] text-muted-foreground hover:text-foreground",
              )}
            >
              {c}
            </button>
          ))}
        </div>
      )}

      {status === "error" && (
        <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>
      )}

      <motion.button
        type="button"
        onClick={generate}
        disabled={!ready}
        whileHover={ready ? { scale: 1.01 } : undefined}
        whileTap={ready ? { scale: 0.98 } : undefined}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-3 font-medium text-background transition-opacity disabled:opacity-40"
      >
        <Sparkles className="size-4" /> Generate
      </motion.button>
    </div>
  );
}

function Generating({ app }: { app: AppDef }) {
  const [line, setLine] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setLine((l) => Math.min(l + 1, LOADING_LINES.length - 1)), 2600);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="flex h-full min-h-80 flex-col items-center justify-center gap-5">
      <motion.div
        animate={{ scale: [1, 1.08, 1], rotate: [0, 6, -6, 0] }}
        transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
        className="flex size-16 items-center justify-center rounded-2xl bg-white/10"
      >
        <app.icon className="size-7" />
      </motion.div>
      <AnimatePresence mode="wait">
        <motion.p
          key={line}
          initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -8, filter: "blur(6px)" }}
          className="text-sm text-muted-foreground"
        >
          {LOADING_LINES[line]}
        </motion.p>
      </AnimatePresence>
      <div className="h-1 w-48 overflow-hidden rounded-full bg-white/10">
        <motion.div
          className="h-full w-1/3 rounded-full bg-white/70"
          animate={{ x: ["-100%", "300%"] }}
          transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
        />
      </div>
    </div>
  );
}

/* ---------- Results ---------- */

export function ResultView({ result }: { result: AppResult }) {
  switch (result.app) {
    case "quiz":
      return <QuizView quiz={result.data} />;
    case "flashcards":
      return <FlashcardsView deck={result.data} />;
    case "mindmap":
      return <MindMapView map={result.data} />;
    case "practice":
      return <PracticeView set={result.data} />;
    default:
      return (
        <div className="rounded-2xl bg-white/[0.04] p-5">
          <Markdown text={result.data.markdown} />
        </div>
      );
  }
}

export function QuizView({ quiz }: { quiz: Quiz }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<(number | null)[]>(() => quiz.questions.map(() => null));
  const done = i >= quiz.questions.length;
  const score = picked.filter((p, j) => p === quiz.questions[j]?.answerIndex).length;

  if (done)
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col items-center gap-3 rounded-2xl bg-white/[0.05] p-10 text-center"
      >
        <p className="text-5xl font-semibold tabular-nums">
          {score}/{quiz.questions.length}
        </p>
        <p className="text-muted-foreground">
          {score === quiz.questions.length
            ? "Perfect score!"
            : score >= quiz.questions.length * 0.7
              ? "Nice work. Review the ones you missed."
              : "Keep going. Try it again after a quick review."}
        </p>
        <Pill
          primary
          onClick={() => {
            setPicked(quiz.questions.map(() => null));
            setI(0);
          }}
        >
          <RotateCcw className="size-3.5" /> Try again
        </Pill>
      </motion.div>
    );

  const q = quiz.questions[i];
  const answer = picked[i];
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <motion.div
            className="h-full rounded-full bg-white"
            animate={{ width: `${(i / quiz.questions.length) * 100}%` }}
            transition={{ duration: 0.4, ease: EASE }}
          />
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">
          {i + 1} / {quiz.questions.length}
        </span>
      </div>
      <AnimatePresence mode="wait">
        <motion.div
          key={i}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.25, ease: EASE }}
          className="space-y-3"
        >
          <p className="text-lg font-medium">
            <MathText text={q.question} />
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {q.options.map((o, j) => {
              const isAnswer = j === q.answerIndex;
              const state = answer === null ? "idle" : isAnswer ? "right" : answer === j ? "wrong" : "dim";
              return (
                <button
                  key={j}
                  type="button"
                  disabled={answer !== null}
                  onClick={() => setPicked((p) => p.map((x, n) => (n === i ? j : x)))}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-4 py-3 text-left text-sm transition-colors",
                    state === "idle" && "bg-white/[0.06] hover:bg-white/[0.11]",
                    state === "right" && "bg-emerald-500/20 ring-1 ring-emerald-400/60",
                    state === "wrong" && "bg-red-500/15 ring-1 ring-red-400/50",
                    state === "dim" && "bg-white/[0.03] opacity-50",
                  )}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-white/10 text-xs font-semibold">
                    {String.fromCharCode(65 + j)}
                  </span>
                  <span className="min-w-0">
                    <MathText text={o} />
                  </span>
                </button>
              );
            })}
          </div>
          {answer !== null && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-start justify-between gap-4 rounded-xl bg-white/[0.04] p-4"
            >
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">
                  {answer === q.answerIndex ? "Correct. " : "Not quite. "}
                </span>
                <MathText text={q.explanation} />
              </p>
              <Pill primary onClick={() => setI(i + 1)}>
                {i + 1 === quiz.questions.length ? "See score" : "Next"} <ChevronRight className="size-3.5" />
              </Pill>
            </motion.div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export function FlashcardsView({ deck }: { deck: Flashcards }) {
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState<Set<number>>(() => new Set());
  const card = deck.cards[i];
  const go = (n: number) => {
    setFlipped(false);
    setI((n + deck.cards.length) % deck.cards.length);
  };
  return (
    <div className="flex flex-col items-center gap-5">
      <p className="text-xs tabular-nums text-muted-foreground">
        Card {i + 1} of {deck.cards.length} · {known.size} known
      </p>
      <div className="w-full max-w-lg [perspective:1200px]">
        <motion.button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 26 }}
          className="relative h-64 w-full [transform-style:preserve-3d]"
          aria-label={flipped ? "Show front" : "Show answer"}
        >
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-3xl bg-white/[0.07] p-8 text-center [backface-visibility:hidden]">
            <span className="text-xl font-semibold">
              <MathText text={card.front} />
            </span>
            <span className="text-xs text-muted-foreground">Click to flip</span>
          </span>
          <span className="absolute inset-0 flex items-center justify-center rounded-3xl bg-white p-8 text-center text-base text-background [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <span>
              <MathText text={card.back} />
            </span>
          </span>
        </motion.button>
      </div>
      <div className="flex items-center gap-2">
        <IconPill label="Previous card" onClick={() => go(i - 1)}>
          <ChevronLeft className="size-4" />
        </IconPill>
        <Pill
          onClick={() => {
            setKnown((s) => {
              const n = new Set(s);
              n.delete(i);
              return n;
            });
            go(i + 1);
          }}
        >
          Study again
        </Pill>
        <Pill
          primary
          onClick={() => {
            setKnown((s) => new Set(s).add(i));
            go(i + 1);
          }}
        >
          <Check className="size-3.5" /> Got it
        </Pill>
        <IconPill label="Next card" onClick={() => go(i + 1)}>
          <ChevronRight className="size-4" />
        </IconPill>
      </div>
    </div>
  );
}

const BRANCH_COLORS = [
  "#EE774D",
  "#F2B562",
  "#A3B18A",
  "#FF97B7",
  "#A06CD5",
  "#C9ADA7",
  "#F4D35E",
  "#00D85A",
];

export function MindMapView({ map }: { map: MindMap }) {
  return (
    <div className="space-y-4">
      <div className="mx-auto w-fit rounded-2xl bg-white px-5 py-3 text-center font-semibold text-background">
        <MathText text={map.title} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {map.branches.map((b, i) => {
          const color = BRANCH_COLORS[i % BRANCH_COLORS.length];
          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06, duration: 0.4, ease: EASE }}
              className="rounded-2xl bg-white/[0.05] p-4"
              style={{ boxShadow: `inset 3px 0 0 ${color}` }}
            >
              <p className="flex items-center gap-2 font-semibold">
                <span className="size-2.5 rounded-full" style={{ background: color }} />
                <MathText text={b.label} />
              </p>
              <ul className="mt-2.5 space-y-2">
                {b.children.map((c, j) => (
                  <li key={j}>
                    <p className="text-sm font-medium">
                      <MathText text={c.label} />
                    </p>
                    {c.children.length > 0 && (
                      <ul className="mt-1 space-y-0.5 border-l border-white/10 pl-3">
                        {c.children.map((d, n) => (
                          <li key={n} className="text-xs text-muted-foreground">
                            <MathText text={d.label} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export function PracticeView({ set }: { set: Practice }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const toggle = (key: string) => setOpen((o) => ({ ...o, [key]: !o[key] }));
  return (
    <ol className="space-y-3">
      {set.problems.map((p, i) => (
        <li key={i} className="rounded-2xl bg-white/[0.05] p-4">
          <p className="text-xs text-muted-foreground">Problem {i + 1}</p>
          <div className="mt-1">
            <Markdown text={p.question} />
          </div>
          <div className="mt-3 flex gap-2">
            <Pill onClick={() => toggle(`h${i}`)}>{open[`h${i}`] ? "Hide hint" : "Hint"}</Pill>
            <Pill onClick={() => toggle(`s${i}`)}>{open[`s${i}`] ? "Hide solution" : "Solution"}</Pill>
          </div>
          <AnimatePresence initial={false}>
            {open[`h${i}`] && (
              <Reveal key="h" label="Hint">
                {p.hint}
              </Reveal>
            )}
            {open[`s${i}`] && (
              <Reveal key="s" label="Solution">
                {p.solution}
              </Reveal>
            )}
          </AnimatePresence>
        </li>
      ))}
    </ol>
  );
}

function Reveal({ label, children }: { label: string; children: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden"
    >
      <div className="mt-3 rounded-xl bg-black/30 p-3">
        <p className="mb-1 text-xs font-medium text-muted-foreground">{label}</p>
        <Markdown text={children} />
      </div>
    </motion.div>
  );
}

/* ---------- helpers ---------- */

function resultTitle(r: AppResult) {
  return r.data.title;
}

function Pill({
  children,
  onClick,
  primary = false,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60",
        primary ? "bg-white text-background hover:bg-white/90" : "bg-white/10 hover:bg-white/15",
      )}
    >
      {children}
    </button>
  );
}

function IconPill({ children, label, onClick }: { children: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex size-8 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/15"
    >
      {children}
    </button>
  );
}

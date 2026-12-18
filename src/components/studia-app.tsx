"use client";

import { useCallback, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { Preloader } from "@/components/preloader";
import { BuddyWizard } from "@/components/onboarding/buddy-wizard";
import { StudiaBackground } from "@/components/background";
import { GlassButton } from "@/components/glass";
import { BuddyBadge } from "@/components/buddy-badge";
import { DEFAULT_BUDDY, findPersonality, loadBuddy, saveBuddy, type Buddy } from "@/lib/buddy";

type View = "loading" | "wizard" | "done";

export function StudiaApp() {
  const [view, setView] = useState<View>("loading");
  const [buddy, setBuddy] = useState<Buddy | null>(null);
  const [accent, setAccent] = useState(DEFAULT_BUDDY.background);

  const finishLoading = useCallback(() => {
    const saved = loadBuddy();
    setBuddy(saved);
    if (saved) setAccent(saved.background);
    // "/?edit=1" (from the chat sidebar) opens the editor for the saved buddy.
    const editing = new URLSearchParams(window.location.search).has("edit");
    if (editing) window.history.replaceState(null, "", "/");
    setView(saved && !editing ? "done" : "wizard");
  }, []);

  const complete = (b: Buddy) => {
    saveBuddy(b);
    setBuddy(b);
    setView("done");
  };

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden">
      {view !== "loading" && <StudiaBackground color={accent} />}
      <AnimatePresence mode="wait">
        {view === "loading" && <Preloader key="loading" onDone={finishLoading} />}

        {view === "wizard" && (
          <motion.div
            key="wizard"
            className="flex min-h-0 flex-1 flex-col"
            exit={{ opacity: 0, filter: "blur(8px)" }}
            transition={{ duration: 0.4 }}
          >
            <TopBar />
            <BuddyWizard initial={buddy ?? DEFAULT_BUDDY} onComplete={complete} onColorChange={setAccent} />
          </motion.div>
        )}

        {view === "done" && buddy && (
          <motion.div key="done" className="flex min-h-0 flex-1 flex-col" exit={{ opacity: 0 }}>
            <TopBar />
            <MeetBuddy buddy={buddy} />
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

function TopBar() {
  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.1 }}
      className="mx-auto flex w-full max-w-5xl items-center px-6 pt-6"
    >
      <span className="text-lg font-semibold tracking-tight">Studia</span>
    </motion.header>
  );
}

const reveal = {
  hidden: { opacity: 0, y: 14, filter: "blur(8px)" },
  show: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const },
  },
};

function MeetBuddy({ buddy }: { buddy: Buddy }) {
  const router = useRouter();
  const personality = findPersonality(buddy.personality);
  return (
    <div className="pointer-events-none mx-auto grid min-h-0 w-full max-w-5xl flex-1 grid-rows-[1fr_auto] gap-2 px-6 pb-10 lg:grid-cols-2 lg:grid-rows-1 lg:items-center lg:gap-10">
      {/* The card hangs on a full-screen canvas, so dragging it never hits an edge.
          It drops in from the side and swings over the left column (top on phones). */}
      <div className="pointer-events-auto absolute inset-0 z-0">
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 size-80 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-20 blur-3xl lg:left-[28%]"
          style={{ backgroundColor: buddy.background }}
        />
        <BuddyBadge buddy={buddy} />
      </div>
      <div aria-hidden />

      <motion.div
        initial="hidden"
        animate="show"
        variants={{ show: { transition: { staggerChildren: 0.12, delayChildren: 0.9 } } }}
        className="relative z-10 text-center lg:text-left [&_button]:pointer-events-auto"
      >
        <motion.p variants={reveal} className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
          Say hi to your study buddy
        </motion.p>
        <motion.h1 variants={reveal} className="mt-2 text-4xl font-semibold tracking-tight sm:text-6xl">
          {buddy.name}
        </motion.h1>
        {personality && (
          <motion.p variants={reveal} className="mt-3 text-muted-foreground">
            {personality.label}
            {personality.id !== "custom" && <> · {personality.blurb}</>}
          </motion.p>
        )}
        {personality?.id === "custom" && buddy.description && (
          <motion.p
            variants={reveal}
            className="mt-3 max-w-md text-sm text-muted-foreground/80 max-lg:mx-auto"
          >
            “{buddy.description}”
          </motion.p>
        )}
        <motion.div
          variants={reveal}
          className="mt-6 flex items-center justify-center gap-4 lg:justify-start"
        >
          <GlassButton primary onClick={() => router.push("/chat")}>
            <MessageCircle /> Start chat
          </GlassButton>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            Drag the card · click to flip
          </span>
        </motion.div>
      </motion.div>
    </div>
  );
}

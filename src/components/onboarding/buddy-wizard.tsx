"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, type Variants } from "motion/react";
import Avatar from "@winkfold/avatars";
import { ArrowLeft, ArrowRight, Check, Sparkles } from "lucide-react";
import { Glass, GlassButton } from "@/components/glass";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  AVATAR_PACKS,
  BACKGROUNDS,
  CUSTOM_PERSONALITY,
  NAME_IDEAS,
  PERSONALITIES,
  avatarColorProps,
  findPersonality,
  type AvatarPackName,
  type Buddy,
} from "@/lib/buddy";
import { cn, shuffle } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

const STEPS = [
  { title: "Name your buddy", hint: "What should your buddy be called?" },
  { title: "Pick a look", hint: "Choose how your study buddy looks." },
  { title: "Pick a personality", hint: "How should your buddy talk to you?" },
];

/** How long the "Hey!" intro stays before moving on, in ms. */
const INTRO_MS = 3000;

const slide: Variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 40, filter: "blur(6px)" }),
  center: { opacity: 1, x: 0, filter: "blur(0px)" },
  exit: (dir: number) => ({ opacity: 0, x: dir * -40, filter: "blur(6px)" }),
};

// Used when switching between the intro, the name screen and the detail steps.
const screen: Variants = {
  hidden: { opacity: 0, y: 24, filter: "blur(10px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.7, ease: EASE } },
  exit: { opacity: 0, y: -24, filter: "blur(10px)", transition: { duration: 0.5, ease: EASE } },
};

const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.03 } },
};
const pop: Variants = {
  hidden: { opacity: 0, y: 10, scale: 0.96 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.4, ease: EASE } },
};

type Props = {
  initial: Buddy;
  onComplete: (buddy: Buddy) => void;
  /** Called when the color changes, so the page background can follow it. */
  onColorChange?: (color: string) => void;
};

export function BuddyWizard({ initial, onComplete, onColorChange }: Props) {
  const [buddy, setBuddy] = useState<Buddy>(initial);
  // Editing an existing buddy skips the intro.
  const [showIntro, setShowIntro] = useState(!initial.name);
  const [step, setStep] = useState(0);
  const endIntro = useCallback(() => setShowIntro(false), []);
  const [dir, setDir] = useState(1);

  const update = (patch: Partial<Buddy>) => {
    if (patch.background) onColorChange?.(patch.background);
    setBuddy((b) => ({ ...b, ...patch }));
  };

  const canContinue =
    (step === 0 && buddy.name.trim().length > 0) ||
    step === 1 ||
    (step === 2 && findPersonality(buddy.personality) !== undefined);

  const go = (next: number) => {
    setDir(next > step ? 1 : -1);
    setStep(next);
  };

  const next = () => {
    if (!canContinue) return;
    if (step === STEPS.length - 1) onComplete({ ...buddy, name: buddy.name.trim() });
    else go(step + 1);
  };

  const view = showIntro ? "intro" : step === 0 ? "name" : "details";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AnimatePresence mode="wait">
        {view === "intro" && <IntroScreen key="intro" color={buddy.background} onDone={endIntro} />}

        {view === "name" && (
          <NameScreen key="name" buddy={buddy} update={update} onNext={next} canContinue={canContinue} />
        )}

        {view === "details" && (
          <motion.div
            key="details"
            variants={screen}
            initial="hidden"
            animate="show"
            exit="exit"
            className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-4 sm:px-6 lg:grid lg:grid-cols-[280px_1fr] lg:gap-10 lg:py-8"
          >
            <BuddyPreview buddy={buddy} />

            <section className="flex min-h-0 min-w-0 flex-1 flex-col">
              <StepProgress step={step} onJump={(i) => i < step && go(i)} />

              {/* Steps fit the screen; only very small screens scroll inside this box. */}
              <div className="relative -mx-1 mt-5 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-1 pb-1 [scrollbar-width:none]">
                <AnimatePresence mode="wait" custom={dir} initial={false}>
                  <motion.div
                    key={step}
                    custom={dir}
                    variants={slide}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.45, ease: EASE }}
                  >
                    <header className="mb-5">
                      <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
                        Step {step + 1} of {STEPS.length}
                      </p>
                      <h2 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">
                        {STEPS[step].title}
                      </h2>
                      <p className="mt-1 text-sm text-muted-foreground sm:text-base">{STEPS[step].hint}</p>
                    </header>

                    {step === 1 && <AvatarStep buddy={buddy} update={update} />}
                    {step === 2 && <PersonalityStep buddy={buddy} update={update} />}
                  </motion.div>
                </AnimatePresence>
              </div>

              <footer className="mt-4 flex shrink-0 items-center justify-between border-t border-white/5 pt-4">
                <GlassButton onClick={() => go(step - 1)}>
                  <ArrowLeft /> Back
                </GlassButton>
                <GlassButton primary onClick={next} disabled={!canContinue}>
                  {step === STEPS.length - 1 ? (
                    <>
                      Create my buddy <Sparkles />
                    </>
                  ) : (
                    <>
                      Continue <ArrowRight />
                    </>
                  )}
                </GlassButton>
              </footer>
            </section>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- Intro ---------- */

// Faces the intro avatar flips through, like a changing emoji.
const CYCLE = [
  "blocks/bright-eyed",
  "doodles/winking",
  "pixels/headphones",
  "blocks/starry-beam",
  "stamps/delighted",
  "doodles/sunglasses",
  "bloom/giddy",
  "blocks/cheeky-bleb",
  "pixels/cat-ears",
  "doodles/heart-eyes",
];

function AvatarCycle({ color, size, interval = 450 }: { color: string; size: number; interval?: number }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % CYCLE.length), interval);
    return () => clearInterval(t);
  }, [interval]);
  const id = CYCLE[i];
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={id}
          className="absolute inset-0"
          initial={{ opacity: 0, scale: 0.5, rotate: -12 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={{ opacity: 0, scale: 0.5, rotate: 12 }}
          transition={{ type: "spring", stiffness: 420, damping: 22 }}
        >
          <Avatar avatar={id} {...avatarColorProps(id, color)} size={size} shape="squircle" motion="always" />
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

const introWord: Variants = {
  hidden: { opacity: 0, y: 18, filter: "blur(8px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.6, ease: EASE } },
};

function IntroScreen({ color, onDone }: { color: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, INTRO_MS);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <motion.div
      variants={screen}
      initial="hidden"
      animate="show"
      exit="exit"
      onClick={onDone}
      className="flex flex-1 cursor-default items-center justify-center px-6 pb-16"
    >
      <motion.div
        variants={{ show: { transition: { staggerChildren: 0.12, delayChildren: 0.1 } } }}
        initial="hidden"
        animate="show"
        className="text-center"
      >
        <motion.div variants={introWord} className="flex items-center justify-center gap-3 sm:gap-4">
          <span className="text-5xl font-semibold tracking-tight sm:text-7xl">Hey!</span>
          <AvatarCycle color={color} size={64} />
        </motion.div>
        <motion.p variants={introWord} className="mt-5 text-xl text-foreground/80 sm:text-3xl">
          Let&apos;s create your Studia agent.
        </motion.p>
      </motion.div>
    </motion.div>
  );
}

/* ---------- Name ---------- */

function NameScreen({
  buddy,
  update,
  onNext,
  canContinue,
}: StepProps & { onNext: () => void; canContinue: boolean }) {
  return (
    <motion.div
      variants={screen}
      initial="hidden"
      animate="show"
      exit="exit"
      className="flex flex-1 items-center justify-center px-5 pb-16"
    >
      <div className="w-full max-w-xl">
        <StepProgress step={0} onJump={() => {}} />
        <div className="mt-10 flex items-center gap-3 sm:gap-4">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">What&apos;s its name?</h1>
          <AvatarCycle color={buddy.background} size={44} interval={700} />
        </div>
        <p className="mt-3 text-sm text-muted-foreground sm:text-base">
          Give your study buddy a name. You can change it later.
        </p>

        <form
          className="mt-8 flex items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onNext();
          }}
        >
          <div className="min-w-0 flex-1">
            <Glass radius={22}>
              <Input
                autoFocus
                aria-label="Buddy name"
                maxLength={24}
                placeholder="e.g. Nova"
                value={buddy.name}
                onChange={(e) => update({ name: e.target.value })}
                className="h-11 border-0 bg-transparent px-5 text-base shadow-none focus-visible:ring-0 dark:bg-transparent"
              />
            </Glass>
          </div>
          <GlassButton primary type="submit" disabled={!canContinue}>
            Next <ArrowRight />
          </GlassButton>
        </form>

        <NameMarquee selected={buddy.name} onPick={(n) => update({ name: n })} />
      </div>
    </motion.div>
  );
}

/** Name ideas drifting by in an endless row, in a random order each visit. Hover to pause. */
function NameMarquee({ selected, onPick }: { selected: string; onPick: (name: string) => void }) {
  const [names] = useState(() => shuffle(NAME_IDEAS));
  const chip = (n: string, key: string, hidden = false) => (
    <button
      key={key}
      type="button"
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
      onClick={() => onPick(n)}
      className={cn(
        "shrink-0 rounded-full border px-4 py-1.5 text-sm transition-colors",
        selected === n
          ? "border-white bg-white text-background"
          : "border-white/10 bg-black/30 text-muted-foreground backdrop-blur-md hover:border-white/30 hover:text-foreground",
      )}
    >
      {n}
    </button>
  );
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.8, delay: 0.3 }}
      className="marquee mt-6 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]"
    >
      {/* Two copies side by side; sliding by one copy's width loops seamlessly. */}
      <div className="marquee-track flex w-max gap-2">
        {names.map((n) => chip(n, n))}
        {names.map((n) => chip(n, `${n}-copy`, true))}
      </div>
    </motion.div>
  );
}


/* ---------- Live preview ---------- */

function BuddyPreview({ buddy }: { buddy: Buddy }) {
  const personality = findPersonality(buddy.personality);
  return (
    <aside className="shrink-0 lg:self-start">
      <Glass radius={24}>
        <div className="relative flex items-center gap-4 overflow-hidden p-3 lg:flex-col lg:gap-0 lg:p-6">
          <motion.div
            aria-hidden
            className="pointer-events-none absolute -top-24 left-1/2 size-64 -translate-x-1/2 rounded-full blur-3xl"
            animate={{ backgroundColor: buddy.background, opacity: 0.18 }}
            transition={{ duration: 0.6 }}
          />
          <p className="relative hidden self-start text-xs uppercase tracking-[0.12em] text-muted-foreground lg:block">
            Your study buddy
          </p>
          <div className="relative size-14 shrink-0 lg:mt-5 lg:size-[140px]">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={buddy.avatar + buddy.background}
                className="absolute inset-0"
                initial={{ opacity: 0, scale: 0.8, rotate: -6 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.8, rotate: 6 }}
                transition={{ type: "spring", stiffness: 260, damping: 20 }}
              >
                <Avatar
                  avatar={buddy.avatar}
                  {...avatarColorProps(buddy.avatar, buddy.background)}
                  size="100%"
                  shape="squircle"
                  motion="always"
                  interactive
                />
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="relative min-w-0 lg:mt-5 lg:text-center">
            <motion.h3 layout className="truncate text-lg font-semibold tracking-tight lg:text-2xl">
              {buddy.name.trim() || <span className="text-muted-foreground/50">Unnamed buddy</span>}
            </motion.h3>
            <AnimatePresence mode="wait">
              {personality && (
                <motion.div
                  key={personality.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs lg:mt-3"
                >
                  <personality.icon className="size-3.5" /> {personality.label}
                </motion.div>
              )}
            </AnimatePresence>
            {personality?.id === CUSTOM_PERSONALITY.id && buddy.description && (
              <p className="mt-3 line-clamp-3 hidden text-sm text-muted-foreground lg:block">
                {buddy.description}
              </p>
            )}
          </div>
        </div>
      </Glass>
    </aside>
  );
}

/* ---------- Progress ---------- */

function StepProgress({ step, onJump }: { step: number; onJump: (i: number) => void }) {
  return (
    <ol className="flex shrink-0 gap-2">
      {STEPS.map((s, i) => (
        <li key={s.title} className="flex-1">
          <button
            type="button"
            onClick={() => onJump(i)}
            disabled={i >= step}
            aria-label={s.title}
            className="group block w-full py-2 disabled:cursor-default"
          >
            <div className="h-1 overflow-hidden rounded-full bg-white/10">
              <motion.div
                className="h-full rounded-full bg-white"
                initial={false}
                animate={{ width: i <= step ? "100%" : "0%", opacity: i === step ? 1 : 0.5 }}
                transition={{ duration: 0.5, ease: EASE }}
              />
            </div>
          </button>
        </li>
      ))}
    </ol>
  );
}

/* ---------- Steps ---------- */

type StepProps = { buddy: Buddy; update: (patch: Partial<Buddy>) => void };

/** Avatar pack, avatar and color. Also used by the avatar editor in the buddy panel. */
export function AvatarStep({ buddy, update }: StepProps) {
  const initialPack = (buddy.avatar.split("/")[0] as AvatarPackName) ?? "blocks";
  const [pack, setPack] = useState<AvatarPackName>(initialPack);
  const packs = Object.keys(AVATAR_PACKS) as AvatarPackName[];

  return (
    <div className="space-y-5">
      <Glass radius={16}>
        <div className="flex gap-1 overflow-x-auto p-1 [scrollbar-width:none]">
          {packs.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPack(p)}
              className={cn(
                "relative shrink-0 rounded-lg px-3 py-1.5 text-sm capitalize transition-colors",
                pack === p ? "text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {pack === p && (
                <motion.span
                  layoutId="pack-pill"
                  className="absolute inset-0 rounded-lg bg-white"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                />
              )}
              <span className="relative">{p}</span>
            </button>
          ))}
        </div>
      </Glass>

      <AnimatePresence mode="wait">
        <motion.div
          key={pack}
          variants={stagger}
          initial="hidden"
          animate="show"
          exit={{ opacity: 0, transition: { duration: 0.15 } }}
          className="grid max-w-md grid-cols-6 gap-2"
        >
          {AVATAR_PACKS[pack].map((slug) => {
            const id = `${pack}/${slug}`;
            const selected = buddy.avatar === id;
            return (
              <motion.button
                key={id}
                type="button"
                variants={pop}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => update({ avatar: id })}
                aria-label={slug.replace(/-/g, " ")}
                aria-pressed={selected}
                className={cn(
                  "relative flex aspect-square items-center justify-center rounded-xl border bg-black/30 backdrop-blur-md transition-colors",
                  selected ? "border-white/70 bg-white/[0.06]" : "border-white/10 hover:border-white/25",
                )}
              >
                <span className="size-[72%]">
                  <Avatar
                    avatar={id}
                    {...avatarColorProps(id, buddy.background)}
                    size="100%"
                    shape="squircle"
                    motion="hover"
                  />
                </span>
                {selected && (
                  <motion.span
                    layoutId="avatar-check"
                    className="absolute -right-1.5 -top-1.5 flex size-4 items-center justify-center rounded-full bg-white text-background"
                  >
                    <Check className="size-2.5" strokeWidth={3} />
                  </motion.span>
                )}
              </motion.button>
            );
          })}
        </motion.div>
      </AnimatePresence>

      <div>
        <Label className="mb-2.5 text-muted-foreground">Color</Label>
        <div className="flex flex-wrap gap-2">
          {BACKGROUNDS.map((c) => (
            <motion.button
              key={c}
              type="button"
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => update({ background: c })}
              aria-label={`Color ${c}`}
              aria-pressed={buddy.background === c}
              className={cn(
                "size-7 rounded-full ring-offset-2 ring-offset-background transition-shadow",
                buddy.background === c ? "ring-2 ring-white" : "ring-1 ring-white/10",
              )}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function PersonalityCard({
  icon: Icon,
  label,
  blurb,
  selected,
  onClick,
}: {
  icon: (typeof PERSONALITIES)[number]["icon"];
  label: string;
  blurb: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      type="button"
      variants={pop}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      aria-pressed={selected}
      className="relative rounded-[18px] text-left"
    >
      <Glass radius={18} selected={selected}>
        <div className="flex items-center gap-3 p-3">
          <div
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors",
              selected ? "bg-white text-background" : "bg-white/5",
            )}
          >
            <Icon className="size-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium">{label}</p>
            <p className="truncate text-xs text-muted-foreground">{blurb}</p>
          </div>
        </div>
      </Glass>
    </motion.button>
  );
}

function PersonalityStep({ buddy, update }: StepProps) {
  const isCustom = buddy.personality === CUSTOM_PERSONALITY.id;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(isCustom ? buddy.description : "");

  const openCustom = () => {
    setDraft(isCustom ? buddy.description : "");
    setOpen(true);
  };

  const saveCustom = () => {
    const text = draft.trim();
    if (!text) return;
    update({ personality: CUSTOM_PERSONALITY.id, description: text });
    setOpen(false);
  };

  return (
    <>
      <motion.div
        variants={stagger}
        initial="hidden"
        animate="show"
        className="grid max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-2"
      >
        {PERSONALITIES.map((p) => (
          <PersonalityCard
            key={p.id}
            icon={p.icon}
            label={p.label}
            blurb={p.blurb}
            selected={buddy.personality === p.id}
            onClick={() => update({ personality: p.id, description: "" })}
          />
        ))}
        <PersonalityCard
          icon={CUSTOM_PERSONALITY.icon}
          label={CUSTOM_PERSONALITY.label}
          blurb={isCustom && buddy.description ? buddy.description : CUSTOM_PERSONALITY.blurb}
          selected={isCustom}
          onClick={openCustom}
        />
      </motion.div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="border-0 bg-transparent p-0 ring-0 sm:max-w-md">
          <Glass radius={24} frost={0.7}>
            <form
              className="space-y-4 p-6"
              onSubmit={(e) => {
                e.preventDefault();
                saveCustom();
              }}
            >
              <div className="space-y-1">
                <DialogTitle className="text-lg font-semibold">Custom personality</DialogTitle>
                <DialogDescription className="text-sm text-muted-foreground">
                  Describe how {buddy.name.trim() || "your buddy"} should talk to you.
                </DialogDescription>
              </div>
              <Textarea
                autoFocus
                rows={4}
                maxLength={200}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) saveCustom();
                }}
                placeholder="e.g. Funny but honest. Quizzes me before exams and reminds me to take breaks."
                className="resize-none border-white/10 bg-black/30 dark:bg-black/30"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">{draft.length}/200</span>
                <div className="flex gap-2">
                  <GlassButton onClick={() => setOpen(false)}>Cancel</GlassButton>
                  <GlassButton primary type="submit" disabled={!draft.trim()}>
                    Save <Check />
                  </GlassButton>
                </div>
              </div>
            </form>
          </Glass>
        </DialogContent>
      </Dialog>
    </>
  );
}

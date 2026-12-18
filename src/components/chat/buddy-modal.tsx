"use client";

import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import Avatar from "@winkfold/avatars";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  FolderOpen,
  FolderPlus,
  GraduationCap,
  Image as ImageIcon,
  Inbox,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
  Loader2,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Glass } from "@/components/glass";
import { avatarColorProps, findPersonality, type Buddy } from "@/lib/buddy";
import {
  EVENT_KINDS,
  SUBJECT_COLORS,
  addStudyFiles,
  daysUntil,
  formatSize,
  fromYmd,
  loadKnowledge,
  makeSubject,
  monthGrid,
  saveKnowledge,
  upcoming,
  whenLabel,
  ymd,
  type EventKind,
  type Knowledge,
  type PlanEvent,
  type StudyFile,
  type Subject,
} from "@/lib/knowledge";
import { newId } from "@/lib/chats";
import { AvatarStep } from "@/components/onboarding/buddy-wizard";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;
const swap = {
  initial: { opacity: 0, y: 10, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.35, ease: EASE } },
  exit: { opacity: 0, y: -6, filter: "blur(6px)", transition: { duration: 0.18 } },
};

type Tab = "buddy" | "knowledge";
type Section =
  { view: "home" } | { view: "planning" } | { view: "materials" } | { view: "folder"; id: string };

/* ------------------------------------------------------------------ */

export function BuddyModal({
  open,
  onOpenChange,
  buddy,
  chatCount,
  onUpdate,
  startOnCalendar = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  buddy: Buddy;
  chatCount: number;
  onUpdate: (patch: Partial<Buddy>) => void;
  /** Open straight on the calendar (the voice agent asked for it). */
  startOnCalendar?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="h-[min(760px,92dvh)] w-[min(980px,95vw)] max-w-none border-0 bg-transparent p-0 ring-0 sm:max-w-none"
      >
        <Glass radius={28} frost={0.75} height="100%" className="glass-sidebar">
          {open && (
            <BuddyPanel
              buddy={buddy}
              chatCount={chatCount}
              onUpdate={onUpdate}
              onClose={() => onOpenChange(false)}
              startOnCalendar={startOnCalendar}
            />
          )}
        </Glass>
      </DialogContent>
    </Dialog>
  );
}

function BuddyPanel({
  buddy,
  chatCount,
  onUpdate,
  onClose,
  startOnCalendar,
}: {
  buddy: Buddy;
  chatCount: number;
  onUpdate: (patch: Partial<Buddy>) => void;
  onClose: () => void;
  startOnCalendar?: boolean;
}) {
  const [tab, setTab] = useState<Tab>(startOnCalendar ? "knowledge" : "buddy");
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [section, setSection] = useState<Section>(startOnCalendar ? { view: "planning" } : { view: "home" });
  const [k, setK] = useState<Knowledge>(() => loadKnowledge());
  useEffect(() => saveKnowledge(k), [k]);
  // The voice agent can add events and notes while this is open.
  useEffect(() => {
    const reload = () => setK(loadKnowledge());
    window.addEventListener("studia:knowledge", reload);
    return () => window.removeEventListener("studia:knowledge", reload);
  }, []);

  const personality = findPersonality(buddy.personality);
  const goKnowledge = (s: Section) => {
    setTab("knowledge");
    setSection(s);
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-black/75 text-left">
      {/* Header */}
      <div className="flex items-start gap-4 p-5 pb-4 sm:p-6 sm:pb-4">
        <motion.button
          type="button"
          onClick={() => setAvatarOpen(true)}
          whileHover={{ scale: 1.05, rotate: -2 }}
          whileTap={{ scale: 0.95 }}
          aria-label="Change avatar"
          title="Change avatar"
          className="group relative shrink-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <Avatar
            avatar={buddy.avatar}
            {...avatarColorProps(buddy.avatar, buddy.background)}
            size={56}
            shape="squircle"
            motion="always"
          />
          <span className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-white text-background shadow-md transition-transform group-hover:scale-110">
            <Pencil className="size-2.5" strokeWidth={2.6} />
          </span>
        </motion.button>
        <div className="min-w-0 flex-1 pt-1">
          <NameEditor name={buddy.name} onRename={(name) => onUpdate({ name })} />
          <DialogDescription className="mt-0.5 truncate text-sm text-muted-foreground">
            {personality?.label ?? "Study buddy"}
            {personality && personality.id !== "custom" ? ` · ${personality.blurb}` : ""}
          </DialogDescription>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex size-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Switcher */}
      <div className="px-5 sm:px-6">
        <div className="inline-flex rounded-full bg-white/[0.06] p-1">
          {(
            [
              ["buddy", buddy.name],
              ["knowledge", "Knowledge"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                if (id === "knowledge") setSection({ view: "home" });
              }}
              className={cn(
                "relative rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
                tab === id ? "text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab === id && (
                <motion.span
                  layoutId="buddy-tab"
                  className="absolute inset-0 rounded-full bg-white"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                />
              )}
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="relative min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-5 [scrollbar-width:thin] sm:px-6">
        <AnimatePresence mode="wait" initial={false}>
          {tab === "buddy" ? (
            <motion.div key="buddy" {...swap}>
              <BuddyTab buddy={buddy} k={k} chatCount={chatCount} go={goKnowledge} />
            </motion.div>
          ) : (
            <motion.div key={section.view === "folder" ? `folder-${section.id}` : section.view} {...swap}>
              {section.view === "home" && <KnowledgeHome k={k} setK={setK} go={setSection} />}
              {section.view === "planning" && (
                <>
                  <BackTo onClick={() => setSection({ view: "home" })} />
                  <Planning k={k} setK={setK} />
                </>
              )}
              {section.view === "materials" && (
                <>
                  <BackTo onClick={() => setSection({ view: "home" })} />
                  <Materials k={k} setK={setK} open={(id) => setSection({ view: "folder", id })} />
                </>
              )}
              {section.view === "folder" && (
                <>
                  <BackTo label="Course materials" onClick={() => setSection({ view: "materials" })} />
                  <Folder
                    id={section.id}
                    k={k}
                    setK={setK}
                    onDeleted={() => setSection({ view: "materials" })}
                  />
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {avatarOpen && <AvatarEditor buddy={buddy} onSave={onUpdate} onClose={() => setAvatarOpen(false)} />}
      </AnimatePresence>
    </div>
  );
}

/* ---------- Avatar editor ---------- */

/** Pick a new avatar and color, with a live preview. Nothing changes until Save. */
function AvatarEditor({
  buddy,
  onSave,
  onClose,
}: {
  buddy: Buddy;
  onSave: (patch: Partial<Buddy>) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(buddy);
  const changed = draft.avatar !== buddy.avatar || draft.background !== buddy.background;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="absolute inset-0 z-20 flex flex-col bg-black/85 backdrop-blur-xl"
    >
      <motion.div
        initial={{ opacity: 0, y: 14, filter: "blur(8px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        exit={{ opacity: 0, y: 8, filter: "blur(6px)" }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex items-center justify-between p-5 sm:p-6">
          <div>
            <p className="text-lg font-semibold">Change avatar</p>
            <p className="text-sm text-muted-foreground">Pick a look and a color for {buddy.name}.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close avatar editor"
            className="flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto px-5 pb-4 [scrollbar-width:thin] sm:grid-cols-[220px_1fr] sm:px-6">
          <div className="flex flex-col items-center gap-3 sm:pt-2">
            <motion.div key={draft.avatar + draft.background} initial={{ scale: 0.85, rotate: -4 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 380, damping: 18 }}>
              <Avatar
                avatar={draft.avatar}
                {...avatarColorProps(draft.avatar, draft.background)}
                size={150}
                shape="squircle"
                motion="always"
              />
            </motion.div>
            <p className="text-lg font-semibold">{buddy.name}</p>
          </div>
          <AvatarStep buddy={draft} update={(patch) => setDraft((d) => ({ ...d, ...patch }))} />
        </div>
        <div className="flex justify-end gap-2 border-t border-white/5 p-4 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2 text-sm text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!changed}
            onClick={() => {
              onSave({ avatar: draft.avatar, background: draft.background });
              onClose();
            }}
            className="rounded-full bg-white px-5 py-2 text-sm font-medium text-background transition-opacity disabled:opacity-40"
          >
            Save
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ---------- Header name with pen ---------- */

function NameEditor({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const save = () => {
    const v = value.trim();
    if (v && v !== name) onRename(v);
    else setValue(name);
    setEditing(false);
  };

  if (editing)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="flex items-center gap-2"
      >
        <DialogTitle className="sr-only">Rename {name}</DialogTitle>
        <input
          autoFocus
          value={value}
          maxLength={24}
          onChange={(e) => setValue(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setValue(name);
              setEditing(false);
            }
          }}
          className="min-w-0 max-w-64 rounded-lg bg-white/10 px-2 py-0.5 text-2xl font-semibold tracking-tight outline-none ring-1 ring-white/20 focus:ring-white/50"
        />
        <button type="submit" aria-label="Save name" className="rounded-lg p-1.5 hover:bg-white/10">
          <Check className="size-4" />
        </button>
      </form>
    );

  return (
    <div className="group flex items-center gap-2">
      <DialogTitle className="truncate text-2xl font-semibold tracking-tight">{name}</DialogTitle>
      <button
        type="button"
        onClick={() => {
          setValue(name);
          setEditing(true);
        }}
        aria-label={`Rename ${name}`}
        className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
      >
        <Pencil className="size-4" />
      </button>
    </div>
  );
}

/* ---------- Buddy tab ---------- */

function BuddyTab({
  buddy,
  k,
  chatCount,
  go,
}: {
  buddy: Buddy;
  k: Knowledge;
  chatCount: number;
  go: (s: Section) => void;
}) {
  const personality = findPersonality(buddy.personality);
  const next = upcoming(k.events);
  const nextExam = next.find((e) => e.kind === "exam");
  const subjectOf = (id: string | null) => k.subjects.find((s) => s.id === id);

  const stats = [
    { label: "Chats", value: chatCount, icon: MessageCircle },
    { label: "Subjects", value: k.subjects.length, icon: FolderOpen },
    { label: "Files", value: k.files.length, icon: FileText },
    { label: "Upcoming", value: next.length, icon: CalendarDays },
  ];

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:col-span-2">
        {stats.map((s) => (
          <Card key={s.label} className="p-4">
            <s.icon className="size-4 text-muted-foreground" />
            <p className="mt-3 text-2xl font-semibold tabular-nums">{s.value}</p>
            <p className="text-xs text-muted-foreground">{s.label}</p>
          </Card>
        ))}
      </div>

      <Card className="p-5">
        <CardTitle icon={Sparkles}>Personality</CardTitle>
        <p className="mt-3 font-medium">{personality?.label ?? "Study buddy"}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {personality?.id === "custom" ? buddy.description || "Your own style." : personality?.blurb}
        </p>
        <Link
          href="/?edit=1"
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-white/15"
        >
          <Pencil className="size-3" /> Change look &amp; personality
        </Link>
      </Card>

      <Card className="p-5">
        <CardTitle icon={GraduationCap}>Next exam</CardTitle>
        {nextExam ? (
          <div className="mt-3 flex items-end gap-3">
            <p className="text-4xl font-semibold tabular-nums">
              {daysUntil(nextExam.date) === 0 ? "Today" : daysUntil(nextExam.date)}
            </p>
            <div className="pb-1">
              {daysUntil(nextExam.date) > 0 && (
                <p className="text-xs text-muted-foreground">
                  {daysUntil(nextExam.date) === 1 ? "day" : "days"} to
                </p>
              )}
              <p className="font-medium">{nextExam.title}</p>
            </div>
          </div>
        ) : (
          <EmptyHint text="No exams planned yet." action="Add one" onClick={() => go({ view: "planning" })} />
        )}
      </Card>

      <Card className="p-5 md:col-span-2">
        <div className="flex items-center justify-between">
          <CardTitle icon={CalendarDays}>Up next</CardTitle>
          <button
            type="button"
            onClick={() => go({ view: "planning" })}
            className="text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            Open planner →
          </button>
        </div>
        {next.length ? (
          <ul className="mt-3 divide-y divide-white/5">
            {next.slice(0, 4).map((e) => (
              <EventRow key={e.id} e={e} subject={subjectOf(e.subjectId)} />
            ))}
          </ul>
        ) : (
          <EmptyHint
            text={`Add your classes, exams and deadlines so ${buddy.name} can plan around them.`}
            action="Plan your courses"
            onClick={() => go({ view: "planning" })}
          />
        )}
      </Card>
    </div>
  );
}

/* ---------- Knowledge home ---------- */

function KnowledgeHome({
  k,
  setK,
  go,
}: {
  k: Knowledge;
  setK: React.Dispatch<React.SetStateAction<Knowledge>>;
  go: (s: Section) => void;
}) {
  const next = upcoming(k.events);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return d;
  });
  const unsorted = k.files.filter((f) => !f.subjectId).length;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <HomeCard
          icon={CalendarDays}
          title="Course planning"
          text="Classes, exams and deadlines on a calendar."
          meta={next.length ? `${next.length} upcoming` : "Nothing planned yet"}
          onClick={() => go({ view: "planning" })}
        >
          <div className="grid grid-cols-7 gap-1.5">
            {week.map((d) => {
              const evs = k.events.filter((e) => e.date === ymd(d));
              return (
                <div
                  key={ymd(d)}
                  className="flex flex-col items-center gap-1 rounded-lg bg-white/[0.04] py-2"
                >
                  <span className="text-[10px] uppercase text-muted-foreground">
                    {d.toLocaleDateString(undefined, { weekday: "narrow" })}
                  </span>
                  <span className="text-sm font-medium tabular-nums">{d.getDate()}</span>
                  <span className="flex h-1.5 gap-0.5">
                    {evs.slice(0, 3).map((e) => (
                      <span
                        key={e.id}
                        className="size-1.5 rounded-full"
                        style={{ background: k.subjects.find((s) => s.id === e.subjectId)?.color ?? "#fff" }}
                      />
                    ))}
                  </span>
                </div>
              );
            })}
          </div>
        </HomeCard>

        <HomeCard
          icon={FolderOpen}
          title="Course materials"
          text="Subjects as folders, with your notes, slides and PDFs."
          meta={`${k.subjects.length} subject${k.subjects.length === 1 ? "" : "s"} · ${k.files.length} file${k.files.length === 1 ? "" : "s"}`}
          onClick={() => go({ view: "materials" })}
        >
          <div className="flex gap-3">
            {k.subjects.slice(0, 4).map((s) => (
              <FolderShape key={s.id} color={s.color} small />
            ))}
            {k.subjects.length === 0 && (
              <>
                <FolderShape color="#3F3F46" small />
                <FolderShape color="#3F3F46" small />
              </>
            )}
          </div>
        </HomeCard>
      </div>

      <FileDrop onFiles={(files) => addStudyFiles(files, null, setK)}>
        {(pick) => (
          <Card className="flex flex-col items-center gap-2 border border-dashed border-white/15 bg-transparent p-6 text-center">
            <Upload className="size-5 text-muted-foreground" />
            <p className="text-sm font-medium">Drop files here, or add them straight away</p>
            <p className="text-xs text-muted-foreground">
              They go to <span className="text-foreground">Unsorted</span>
              {unsorted ? ` (${unsorted})` : ""}; you can file them into a subject later.
            </p>
            <PillButton onClick={pick} className="mt-1">
              <Plus className="size-3.5" /> Add files
            </PillButton>
          </Card>
        )}
      </FileDrop>
      <p className="px-1 text-xs text-muted-foreground/70">
        Files are listed here by name for now; they aren&apos;t uploaded or read yet.
      </p>
    </div>
  );
}

function HomeCard({
  icon: Icon,
  title,
  text,
  meta,
  onClick,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  text: string;
  meta: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.985 }}
      className="group flex flex-col gap-4 rounded-2xl bg-white/[0.05] p-5 text-left transition-colors hover:bg-white/[0.08]"
    >
      <div className="flex items-start gap-3">
        <div className="flex size-9 items-center justify-center rounded-xl bg-white/10">
          <Icon className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          <p className="text-sm text-muted-foreground">{text}</p>
        </div>
        <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </div>
      {children}
      <p className="text-xs text-muted-foreground">{meta}</p>
    </motion.button>
  );
}

/* ---------- Course planning ---------- */

function Planning({ k, setK }: { k: Knowledge; setK: React.Dispatch<React.SetStateAction<Knowledge>> }) {
  const today = ymd(new Date());
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [selected, setSelected] = useState(today);
  const [dir, setDir] = useState(0);
  const days = monthGrid(cursor.y, cursor.m);
  const byDay = useMemo(() => {
    const map = new Map<string, PlanEvent[]>();
    for (const e of k.events) map.set(e.date, [...(map.get(e.date) ?? []), e]);
    return map;
  }, [k.events]);
  const subjectOf = (id: string | null) => k.subjects.find((s) => s.id === id);

  const shift = (n: number) => {
    setDir(n);
    setCursor(({ y, m }) => {
      const d = new Date(y, m + n, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };
  const dayEvents = [...(byDay.get(selected) ?? [])].sort((a, b) =>
    (a.time ?? "").localeCompare(b.time ?? ""),
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <Card className="p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">
            {new Date(cursor.y, cursor.m).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </h3>
          <div className="flex items-center gap-1">
            <PillButton
              onClick={() => {
                const d = new Date();
                setCursor({ y: d.getFullYear(), m: d.getMonth() });
                setSelected(today);
              }}
            >
              Today
            </PillButton>
            <IconButton label="Previous month" onClick={() => shift(-1)}>
              <ChevronLeft className="size-4" />
            </IconButton>
            <IconButton label="Next month" onClick={() => shift(1)}>
              <ChevronRight className="size-4" />
            </IconButton>
          </div>
        </div>
        <div className="mb-1 grid grid-cols-7 text-center text-[11px] uppercase tracking-wider text-muted-foreground">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <span key={d} className="py-1">
              {d}
            </span>
          ))}
        </div>
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={`${cursor.y}-${cursor.m}`}
            custom={dir}
            initial={{ opacity: 0, x: dir * 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -24 }}
            transition={{ duration: 0.25, ease: EASE }}
            className="grid grid-cols-7 gap-1"
          >
            {days.map((d) => {
              const key = ymd(d);
              const inMonth = d.getMonth() === cursor.m;
              const evs = byDay.get(key) ?? [];
              const isSel = key === selected;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelected(key)}
                  className={cn(
                    "relative flex aspect-square flex-col items-center justify-center gap-1 rounded-xl text-sm tabular-nums transition-colors sm:aspect-[1.6]",
                    isSel ? "bg-white text-background" : "hover:bg-white/[0.07]",
                    !inMonth && !isSel && "text-muted-foreground/40",
                    key === today && !isSel && "ring-1 ring-white/40",
                  )}
                >
                  {d.getDate()}
                  <span className="flex h-1.5 gap-0.5">
                    {evs.slice(0, 3).map((e) => (
                      <span
                        key={e.id}
                        className="size-1.5 rounded-full"
                        style={{ background: subjectOf(e.subjectId)?.color ?? (isSel ? "#000" : "#fff") }}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </Card>

      <Card className="flex flex-col p-4 sm:p-5">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">{whenLabel(selected)}</p>
        <p className="font-semibold">
          {fromYmd(selected).toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </p>
        <ul className="mt-3 divide-y divide-white/5">
          <AnimatePresence initial={false}>
            {dayEvents.map((e) => (
              <motion.li
                key={e.id}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <EventRow
                  e={e}
                  subject={subjectOf(e.subjectId)}
                  hideDate
                  onDelete={() => setK((x) => ({ ...x, events: x.events.filter((y) => y.id !== e.id) }))}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        {dayEvents.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Nothing on this day.</p>}
        <AddEvent
          date={selected}
          subjects={k.subjects}
          onAdd={(e) => setK((x) => ({ ...x, events: [...x.events, e] }))}
        />
      </Card>
    </div>
  );
}

function AddEvent({
  date,
  subjects,
  onAdd,
}: {
  date: string;
  subjects: Subject[];
  onAdd: (e: PlanEvent) => void;
}) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<EventKind>("class");
  const [subjectId, setSubjectId] = useState<string>("");
  const [time, setTime] = useState("");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onAdd({
          id: newId(),
          title: title.trim(),
          date,
          kind,
          time: time || undefined,
          subjectId: subjectId || null,
        });
        setTitle("");
        setTime("");
      }}
      className="mt-auto space-y-2.5 pt-5"
    >
      <p className="text-xs font-medium text-muted-foreground">Add to this day</p>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="e.g. Biology midterm"
        maxLength={60}
        className="w-full rounded-xl bg-white/[0.07] px-3 py-2 text-sm outline-none ring-1 ring-transparent placeholder:text-muted-foreground/70 focus:ring-white/30"
      />
      <div className="flex flex-wrap gap-1.5">
        {EVENT_KINDS.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setKind(x.id)}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs transition-colors",
              kind === x.id
                ? "bg-white text-background"
                : "bg-white/[0.07] text-muted-foreground hover:text-foreground",
            )}
          >
            {x.label}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <select
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          aria-label="Subject"
          className="min-w-0 flex-1 rounded-xl bg-white/[0.07] px-2.5 py-2 text-sm outline-none [color-scheme:dark] focus:ring-1 focus:ring-white/30"
        >
          <option value="">No subject</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          aria-label="Time"
          className="w-28 rounded-xl bg-white/[0.07] px-2.5 py-2 text-sm outline-none [color-scheme:dark] focus:ring-1 focus:ring-white/30"
        />
      </div>
      <button
        type="submit"
        disabled={!title.trim()}
        className="w-full rounded-xl bg-white py-2 text-sm font-medium text-background transition-opacity disabled:opacity-40"
      >
        Add
      </button>
    </form>
  );
}

function EventRow({
  e,
  subject,
  hideDate = false,
  onDelete,
}: {
  e: PlanEvent;
  subject?: Subject;
  hideDate?: boolean;
  onDelete?: () => void;
}) {
  return (
    <div className="group flex items-center gap-3 py-2.5">
      <span
        className="h-8 w-1 shrink-0 rounded-full"
        style={{ background: subject?.color ?? "rgb(255 255 255 / .4)" }}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{e.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {EVENT_KINDS.find((x) => x.id === e.kind)?.label}
          {subject ? ` · ${subject.name}` : ""}
        </p>
      </div>
      <div className="shrink-0 text-right text-xs text-muted-foreground">
        {!hideDate && <p className="text-foreground">{whenLabel(e.date)}</p>}
        {e.time && (
          <p className="flex items-center justify-end gap-1">
            <Clock className="size-3" />
            {e.end ? `${e.time}–${e.end}` : e.time}
          </p>
        )}
      </div>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${e.title}`}
          className="rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-white/10 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Trash2 className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/* ---------- Course materials ---------- */

type SetK = React.Dispatch<React.SetStateAction<Knowledge>>;

function Materials({ k, setK, open }: { k: Knowledge; setK: SetK; open: (id: string) => void }) {
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const unsorted = k.files.filter((f) => !f.subjectId);
  const results = query.trim()
    ? k.files.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase()))
    : null;
  const addFiles = (files: FileList | File[]) => addStudyFiles(files, null, setK);

  return (
    <FileDrop onFiles={addFiles}>
      {(pick) => (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto text-lg font-semibold">Course materials</h3>
            <label className="flex items-center gap-2 rounded-full bg-white/[0.07] px-3 py-1.5 text-sm focus-within:ring-1 focus-within:ring-white/30">
              <Search className="size-3.5 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search files"
                className="w-32 bg-transparent outline-none placeholder:text-muted-foreground/70 sm:w-40"
              />
            </label>
            <PillButton onClick={() => setCreating(true)}>
              <FolderPlus className="size-3.5" /> New subject
            </PillButton>
            <PillButton onClick={pick} primary>
              <Upload className="size-3.5" /> Add files
            </PillButton>
          </div>

          {results ? (
            <FileList files={results} k={k} setK={setK} empty={`No files match “${query}”.`} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                <AnimatePresence initial={false}>
                  {creating && (
                    <NewSubject
                      key="new"
                      onCancel={() => setCreating(false)}
                      onCreate={(s) => {
                        setK((x) => ({ ...x, subjects: [...x.subjects, s] }));
                        setCreating(false);
                      }}
                    />
                  )}
                  {k.subjects.map((s) => (
                    <motion.button
                      key={s.id}
                      layout
                      type="button"
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      whileHover={{ y: -3 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => open(s.id)}
                      className="rounded-2xl p-3 text-left transition-colors hover:bg-white/[0.05]"
                    >
                      <FolderShape
                        color={s.color}
                        count={k.files.filter((f) => f.subjectId === s.id).length}
                      />
                      <p className="mt-2.5 truncate text-sm font-medium">{s.name}</p>
                    </motion.button>
                  ))}
                </AnimatePresence>
                {!creating && (
                  <button
                    type="button"
                    onClick={() => setCreating(true)}
                    className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 text-sm text-muted-foreground transition-colors hover:border-white/30 hover:text-foreground"
                  >
                    <FolderPlus className="size-5" />
                    New subject
                  </button>
                )}
              </div>

              <div>
                <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                  <Inbox className="size-4 text-muted-foreground" /> Unsorted
                  <span className="text-xs font-normal text-muted-foreground">{unsorted.length}</span>
                </div>
                <FileList
                  files={unsorted}
                  k={k}
                  setK={setK}
                  empty="Drop files anywhere here, or use Add files. Move them into a subject when you’re ready."
                />
              </div>
            </>
          )}
        </div>
      )}
    </FileDrop>
  );
}

function NewSubject({ onCreate, onCancel }: { onCreate: (s: Subject) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(SUBJECT_COLORS[0]);
  return (
    <motion.form
      layout
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onCreate(makeSubject(name, color));
      }}
      className="col-span-2 flex flex-col gap-3 rounded-2xl bg-white/[0.06] p-3 sm:col-span-3 lg:col-span-2"
    >
      <div className="flex items-center gap-3">
        <FolderShape color={color} small />
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              onCancel();
            }
          }}
          placeholder="Subject name, e.g. Biology"
          maxLength={40}
          className="min-w-0 flex-1 rounded-xl bg-white/[0.07] px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-white/30"
        />
      </div>
      <div className="flex items-center gap-1.5">
        {SUBJECT_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setColor(c)}
            aria-label={`Color ${c}`}
            className={cn(
              "size-5 rounded-full transition-transform",
              c === color && "scale-110 ring-2 ring-white",
            )}
            style={{ background: c }}
          />
        ))}
        <div className="ml-auto flex gap-1.5">
          <PillButton onClick={onCancel}>Cancel</PillButton>
          <PillButton type="submit" primary disabled={!name.trim()}>
            Create
          </PillButton>
        </div>
      </div>
    </motion.form>
  );
}

function Folder({ id, k, setK, onDeleted }: { id: string; k: Knowledge; setK: SetK; onDeleted: () => void }) {
  const subject = k.subjects.find((s) => s.id === id);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(subject?.name ?? "");
  if (!subject) return null;
  const files = k.files.filter((f) => f.subjectId === id);
  const events = upcoming(k.events.filter((e) => e.subjectId === id));

  const rename = () => {
    const v = name.trim();
    if (v) setK((x) => ({ ...x, subjects: x.subjects.map((s) => (s.id === id ? { ...s, name: v } : s)) }));
    setRenaming(false);
  };
  const remove = () => {
    // Files go back to Unsorted and events lose the subject; nothing else is deleted.
    setK((x) => ({
      ...x,
      subjects: x.subjects.filter((s) => s.id !== id),
      files: x.files.map((f) => (f.subjectId === id ? { ...f, subjectId: null } : f)),
      events: x.events.map((e) => (e.subjectId === id ? { ...e, subjectId: null } : e)),
      notes: x.notes.map((n) => (n.subjectId === id ? { ...n, subjectId: null } : n)),
    }));
    onDeleted();
  };

  return (
    <FileDrop onFiles={(list) => addStudyFiles(list, id, setK)}>
      {(pick) => (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <FolderShape color={subject.color} small />
            {renaming ? (
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={rename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") rename();
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setRenaming(false);
                  }
                }}
                className="rounded-lg bg-white/10 px-2 py-0.5 text-lg font-semibold outline-none ring-1 ring-white/30"
              />
            ) : (
              <h3 className="text-lg font-semibold">{subject.name}</h3>
            )}
            <IconButton
              label="Rename subject"
              onClick={() => {
                setName(subject.name);
                setRenaming(true);
              }}
            >
              <Pencil className="size-3.5" />
            </IconButton>
            <div className="ml-auto flex gap-2">
              <PillButton onClick={remove}>
                <Trash2 className="size-3.5" /> Remove subject
              </PillButton>
              <PillButton onClick={pick} primary>
                <Upload className="size-3.5" /> Add files
              </PillButton>
            </div>
          </div>

          <FileList
            files={files}
            k={k}
            setK={setK}
            empty={`No files in ${subject.name} yet. Drop them here or use Add files.`}
          />

          {events.length > 0 && (
            <div>
              <p className="mb-1 text-sm font-medium">Coming up in {subject.name}</p>
              <ul className="divide-y divide-white/5">
                {events.slice(0, 5).map((e) => (
                  <EventRow key={e.id} e={e} subject={subject} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </FileDrop>
  );
}

function FileList({
  files,
  k,
  setK,
  empty,
}: {
  files: StudyFile[];
  k: Knowledge;
  setK: SetK;
  empty: string;
}) {
  if (!files.length)
    return (
      <p className="rounded-2xl bg-white/[0.03] p-5 text-center text-sm text-muted-foreground">{empty}</p>
    );
  return (
    <ul className="divide-y divide-white/5 rounded-2xl bg-white/[0.04] px-3">
      <AnimatePresence initial={false}>
        {files.map((f) => (
          <motion.li
            key={f.id}
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="group overflow-hidden"
          >
            <div className="flex items-center gap-3 py-2.5">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.07]">
                {f.type.startsWith("image/") ? (
                  <ImageIcon className="size-4" />
                ) : (
                  <FileText className="size-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{f.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {formatSize(f.size)} ·{" "}
                  {new Date(f.addedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })} ·{" "}
                  <FileStatus file={f} />
                </p>
              </div>
              <select
                value={f.subjectId ?? ""}
                onChange={(e) =>
                  setK((x) => ({
                    ...x,
                    files: x.files.map((y) =>
                      y.id === f.id ? { ...y, subjectId: e.target.value || null } : y,
                    ),
                  }))
                }
                aria-label={`Subject for ${f.name}`}
                className="hidden max-w-36 rounded-lg bg-white/[0.07] px-2 py-1 text-xs text-muted-foreground outline-none [color-scheme:dark] sm:block"
              >
                <option value="">Unsorted</option>
                {k.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setK((x) => ({ ...x, files: x.files.filter((y) => y.id !== f.id) }))}
                aria-label={`Remove ${f.name}`}
                className="rounded-md p-1.5 text-muted-foreground opacity-0 transition-opacity hover:bg-white/10 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

/** Whether the buddy can use this file's contents. */
function FileStatus({ file }: { file: StudyFile }) {
  if (file.status === "reading")
    return (
      <span className="inline-flex items-center gap-1">
        <Loader2 className="size-3 animate-spin" /> Reading…
      </span>
    );
  if (file.status === "unreadable") return <span title={file.problem}>Couldn&apos;t read: name only</span>;
  if (file.text !== undefined) return <span className="text-foreground/70">Your buddy has read it</span>;
  return <span title="Added before Studia read files. Remove it and add it again so your buddy can read it.">Name only</span>;
}

/* ---------- small pieces ---------- */

/** A drop target plus a hidden file picker; children get a function that opens the picker. */
function FileDrop({
  onFiles,
  children,
}: {
  onFiles: (files: FileList | File[]) => void;
  children: (pick: () => void) => ReactNode;
}) {
  const [over, setOver] = useState(false);
  const inputId = useId();
  // Opens the hidden picker by id, so no ref is read while rendering.
  const pick = useCallback(
    () => (document.getElementById(inputId) as HTMLInputElement | null)?.click(),
    [inputId],
  );
  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
      }}
      className={cn(
        "relative rounded-2xl transition-shadow",
        over && "ring-2 ring-white/50 ring-offset-4 ring-offset-transparent",
      )}
    >
      <input
        id={inputId}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) onFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {children(pick)}
    </div>
  );
}

function FolderShape({ color, count, small = false }: { color: string; count?: number; small?: boolean }) {
  return (
    <div className={cn("relative shrink-0", small ? "h-9 w-11" : "aspect-[4/3] w-full")}>
      <div
        className={cn("absolute left-0 top-0 rounded-t-md", small ? "h-2 w-5" : "h-4 w-2/5")}
        style={{ background: `color-mix(in oklab, ${color} 70%, black)` }}
      />
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 rounded-lg rounded-tl-none shadow-lg",
          small ? "top-1.5" : "top-3",
        )}
        style={{ background: `linear-gradient(160deg, ${color}, color-mix(in oklab, ${color} 65%, black))` }}
      >
        {count !== undefined && (
          <span className="absolute bottom-2 right-2.5 text-xs font-medium text-black/70">
            {count} file{count === 1 ? "" : "s"}
          </span>
        )}
      </div>
    </div>
  );
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-2xl bg-white/[0.05]", className)}>{children}</div>;
}

function CardTitle({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: ReactNode;
}) {
  return (
    <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
      <Icon className="size-3.5" /> {children}
    </p>
  );
}

function EmptyHint({ text, action, onClick }: { text: string; action: string; onClick: () => void }) {
  return (
    <div className="mt-3">
      <p className="text-sm text-muted-foreground">{text}</p>
      <PillButton onClick={onClick} className="mt-3">
        <Plus className="size-3.5" /> {action}
      </PillButton>
    </div>
  );
}

function BackTo({ onClick, label = "Knowledge" }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-4" /> {label}
    </button>
  );
}

function PillButton({
  children,
  onClick,
  primary = false,
  disabled = false,
  type = "button",
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40",
        primary ? "bg-white text-background hover:bg-white/90" : "bg-white/10 hover:bg-white/15",
        className,
      )}
    >
      {children}
    </button>
  );
}

function IconButton({
  children,
  label,
  onClick,
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
    >
      {children}
    </button>
  );
}

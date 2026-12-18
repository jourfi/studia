"use client";

import { getOriginal, keepOriginal } from "@/lib/file-store";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  Check,
  FileText,
  FolderPlus,
  Layers,
  ListChecks,
  Network,
  PenTool,
  Image as ImageIcon,
  Loader2,
  NotebookText,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Glass } from "@/components/glass";
import {
  MAX_NOTE,
  SUBJECT_COLORS,
  loadKnowledge,
  makeSubject,
  saveKnowledge,
  titleFromFile,
  transcribe,
  type Knowledge,
  type StudyNote,
  type Subject,
  type Transcription,
} from "@/lib/knowledge";
import { newId } from "@/lib/chats";
import { ResultView } from "@/components/chat/study-apps";
import type { AppResult } from "@/lib/study-apps";
import { cn } from "@/lib/utils";
import { ProjectFolder } from "@/components/motion/project-folder";

const EASE = [0.22, 1, 0.36, 1] as const;
const swap = {
  initial: { opacity: 0, y: 10, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.3, ease: EASE } },
  exit: { opacity: 0, y: -6, filter: "blur(6px)", transition: { duration: 0.15 } },
};

type View = { name: "list" } | { name: "note"; id: string } | { name: "upload" };
/** "all", "unsorted" or a subject id. */
type Filter = string;

export function NotesModal({
  open,
  onOpenChange,
  initialFile = null,
  initialNoteId = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A file dropped on the chat page: opens straight into the upload flow with it. */
  initialFile?: File | null;
  /** Opens straight on this note (from search). */
  initialNoteId?: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[8dvh] h-[min(640px,84dvh)] w-[min(760px,95vw)] max-w-none translate-y-0 border-0 bg-transparent p-0 ring-0 sm:max-w-none"
      >
        <Glass radius={26} frost={0.75} height="100%" className="glass-sidebar">
          {open && (
            <NotesPanel
              initialFile={initialFile}
              initialNoteId={initialNoteId}
              onClose={() => onOpenChange(false)}
            />
          )}
        </Glass>
      </DialogContent>
    </Dialog>
  );
}

function NotesPanel({
  onClose,
  initialFile,
  initialNoteId,
}: {
  onClose: () => void;
  initialFile: File | null;
  initialNoteId: string | null;
}) {
  const [k, setK] = useState<Knowledge>(() => loadKnowledge());
  useEffect(() => saveKnowledge(k), [k]);
  // The voice agent can save notes while this is open.
  useEffect(() => {
    const reload = () => setK(loadKnowledge());
    window.addEventListener("studia:knowledge", reload);
    return () => window.removeEventListener("studia:knowledge", reload);
  }, []);
  const [view, setView] = useState<View>(
    initialFile ? { name: "upload" } : initialNoteId ? { name: "note", id: initialNoteId } : { name: "list" },
  );
  const [filter, setFilter] = useState<Filter>("all");
  const [justSaved, setJustSaved] = useState<string | null>(null);

  const addSubject = (s: Subject) => setK((x) => ({ ...x, subjects: [...x.subjects, s] }));

  return (
    <div className="flex h-full min-h-0 flex-col bg-black/75 text-left">
      <DialogTitle className="sr-only">My study notes</DialogTitle>
      <DialogDescription className="sr-only">Search, organize and add your study notes.</DialogDescription>
      <AnimatePresence mode="wait" initial={false}>
        {view.name === "list" && (
          <motion.div key="list" {...swap} className="flex min-h-0 flex-1 flex-col">
            <NotesList
              k={k}
              filter={filter}
              setFilter={setFilter}
              highlight={justSaved}
              onOpen={(id) => setView({ name: "note", id })}
              onUpload={() => setView({ name: "upload" })}
              onAddSubject={addSubject}
              onClose={onClose}
            />
          </motion.div>
        )}
        {view.name === "note" && (
          <motion.div key={`note-${view.id}`} {...swap} className="flex min-h-0 flex-1 flex-col">
            <NoteView id={view.id} k={k} setK={setK} onBack={() => setView({ name: "list" })} />
          </motion.div>
        )}
        {view.name === "upload" && (
          <motion.div key="upload" {...swap} className="flex min-h-0 flex-1 flex-col">
            <UploadFlow
              initialFile={initialFile}
              subjects={k.subjects}
              defaultSubject={filter !== "all" && filter !== "unsorted" ? filter : null}
              onAddSubject={addSubject}
              onCancel={() => setView({ name: "list" })}
              onSave={(note) => {
                setK((x) => ({ ...x, notes: [note, ...x.notes] }));
                setJustSaved(note.id);
                setFilter("all");
                setView({ name: "list" });
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- Search + list ---------- */

function NotesList({
  k,
  filter,
  setFilter,
  highlight,
  onOpen,
  onUpload,
  onAddSubject,
  onClose,
}: {
  k: Knowledge;
  filter: Filter;
  setFilter: (f: Filter) => void;
  highlight: string | null;
  onOpen: (id: string) => void;
  onUpload: () => void;
  onAddSubject: (s: Subject) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const q = query.trim().toLowerCase();

  const notes = useMemo(
    () =>
      k.notes
        .filter((n) =>
          filter === "all" ? true : filter === "unsorted" ? !n.subjectId : n.subjectId === filter,
        )
        .filter((n) => !q || n.title.toLowerCase().includes(q) || n.text.toLowerCase().includes(q))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [k.notes, filter, q],
  );
  const cursor = Math.min(active, Math.max(0, notes.length - 1));
  const subjectOf = (id: string | null) => k.subjects.find((s) => s.id === id);
  const count = (f: Filter) =>
    k.notes.filter((n) => (f === "unsorted" ? !n.subjectId : n.subjectId === f)).length;

  // Folders: one per subject, plus Unsorted when it has notes. Shown on "All" when not searching.
  const showFolders = filter === "all" && !q && (k.subjects.length > 0 || k.notes.length > 0);
  const folders = useMemo(() => {
    const of = (id: string | null) =>
      k.notes.filter((n) => n.subjectId === id).sort((a, b) => b.updatedAt - a.updatedAt);
    const list = k.subjects.map((s) => ({ id: s.id, name: s.name, color: s.color, notes: of(s.id) }));
    const unsorted = of(null);
    if (unsorted.length) list.push({ id: "unsorted", name: "Unsorted", color: "#52525B", notes: unsorted });
    return list;
  }, [k.notes, k.subjects]);

  return (
    <>
      {/* Search bar */}
      <div className="flex items-center gap-3 border-b border-white/[0.06] px-5 py-4">
        <Search className="size-5 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (notes.length)
                setActive((cursor + (e.key === "ArrowDown" ? 1 : notes.length - 1)) % notes.length);
            } else if (e.key === "Enter" && notes[cursor]) {
              e.preventDefault();
              onOpen(notes[cursor].id);
            }
          }}
          placeholder="Search your study notes…"
          aria-label="Search notes"
          className="min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground/60"
        />
        <Pill onClick={onUpload} primary>
          <Upload className="size-3.5" /> Upload notes
        </Pill>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Subjects */}
      <div className="flex items-center gap-1.5 overflow-x-auto px-5 py-3 [scrollbar-width:none]">
        <Chip on={filter === "all"} onClick={() => setFilter("all")}>
          All <span className="opacity-60">{k.notes.length}</span>
        </Chip>
        {k.subjects.map((s) => (
          <Chip key={s.id} on={filter === s.id} onClick={() => setFilter(s.id)}>
            <span className="size-2 rounded-full" style={{ background: s.color }} />
            {s.name} <span className="opacity-60">{count(s.id)}</span>
          </Chip>
        ))}
        {count("unsorted") > 0 && (
          <Chip on={filter === "unsorted"} onClick={() => setFilter("unsorted")}>
            Unsorted <span className="opacity-60">{count("unsorted")}</span>
          </Chip>
        )}
        {creating ? (
          <SubjectInput
            onDone={(s) => {
              setCreating(false);
              if (s) {
                onAddSubject(s);
                setFilter(s.id);
              }
            }}
          />
        ) : (
          <Chip onClick={() => setCreating(true)}>
            <FolderPlus className="size-3.5" /> New subject
          </Chip>
        )}
      </div>

      {/* Results */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-width:thin]">
        {showFolders && folders.length > 0 && (
          <section className="pb-2">
            <SectionLabel>Subjects</SectionLabel>
            <div className="grid grid-cols-2 gap-x-1 gap-y-2 min-[520px]:grid-cols-3 md:grid-cols-4">
              {folders.map((f, i) => (
                <motion.div
                  key={f.id}
                  initial={{ opacity: 0, y: 12, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: i * 0.04 }}
                >
                  <ProjectFolder
                    title={f.name}
                    description={
                      f.notes.length
                        ? `Updated ${new Date(f.notes[0].updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
                        : "Empty"
                    }
                    count={f.notes.length}
                    color={f.color}
                    previews={f.notes.slice(0, 4).map((n) => ({ id: n.id, content: <PagePreview note={n} color={f.color} /> }))}
                    onClick={() => setFilter(f.id)}
                  />
                </motion.div>
              ))}
            </div>
            {notes.length > 0 && <SectionLabel>All notes</SectionLabel>}
          </section>
        )}
        {filter !== "all" && !q && (
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="mb-1 ml-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> All subjects
          </button>
        )}
        {notes.length === 0 && showFolders ? null : notes.length === 0 ? (
          <Empty
            searching={!!q}
            onUpload={onUpload}
            text={
              q
                ? `No notes match “${query.trim()}”.`
                : k.notes.length
                  ? "No notes in this subject yet."
                  : "Upload a photo of your notes, a PDF or a text file and keep it here, searchable."
            }
          />
        ) : (
          <ul>
            <AnimatePresence initial={false}>
              {notes.map((n, i) => {
                const subject = subjectOf(n.subjectId);
                return (
                  <motion.li
                    key={n.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                  >
                    <button
                      type="button"
                      onClick={() => onOpen(n.id)}
                      onMouseMove={() => setActive(i)}
                      className={cn(
                        "flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors",
                        i === cursor && "bg-white/[0.07]",
                        n.id === highlight && "ring-1 ring-white/25",
                      )}
                    >
                      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.07]">
                        <NoteIcon note={n} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium">
                            <Mark text={n.title} q={q} />
                          </p>
                          {n.id === highlight && (
                            <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              Saved
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                          {n.result && !q.trim() ? (
                            resultSummary(n.result)
                          ) : (
                            <Mark text={snippet(n.text, q)} q={q} />
                          )}
                        </p>
                      </div>
                      <div className="shrink-0 text-right text-[11px] text-muted-foreground">
                        {subject && (
                          <p className="flex items-center justify-end gap-1.5">
                            <span className="size-1.5 rounded-full" style={{ background: subject.color }} />
                            {subject.name}
                          </p>
                        )}
                        <p className="mt-0.5">
                          {new Date(n.updatedAt).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                          })}
                        </p>
                      </div>
                    </button>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>

      <div className="flex items-center gap-4 border-t border-white/[0.06] px-5 py-2.5 text-[11px] text-muted-foreground/70">
        <span>↑↓ to move</span>
        <span>↵ to open</span>
        <span>esc to close</span>
        <span className="ml-auto">Saved in this browser</span>
      </div>
    </>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="px-3 pt-2 pb-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{children}</p>;
}

/** A note drawn as a small page inside its subject folder. */
function PagePreview({ note, color }: { note: StudyNote; color: string }) {
  // Notes made from a photo show the photo itself on the page.
  const photo = useOriginalImage(note.id);
  if (photo)
    return (
      <span className="relative block h-full w-full overflow-hidden bg-[#f4f1ea]">
        {/* eslint-disable-next-line @next/next/no-img-element -- a local blob URL */}
        <img src={photo} alt="" className="h-full w-full object-cover object-top" draggable={false} />
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-2 pt-4 pb-1.5">
          <span className="block truncate text-[8px] leading-tight font-semibold text-white">{note.title}</span>
        </span>
      </span>
    );
  return (
    <span className="relative block h-full w-full bg-[#f4f1ea] p-2.5 text-left">
      <span className="block h-1.5 w-7 rounded-full" style={{ background: color }} />
      <span className="mt-1.5 block truncate text-[9px] leading-tight font-semibold text-black/75">{note.title}</span>
      <span className="mt-1 line-clamp-3 block text-[7px] leading-[1.4] text-black/45">
        {note.result ? resultSummary(note.result) : note.text.slice(0, 180)}
      </span>
      <span className="absolute inset-x-2.5 bottom-3 h-px bg-black/10" />
      <span className="absolute inset-x-2.5 bottom-5 h-px bg-black/10" />
    </span>
  );
}

/** An object URL for the photo a note was made from, or null. */
function useOriginalImage(id: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let made: string | null = null;
    let live = true;
    void getOriginal(id).then((blob) => {
      if (!live || !blob || !blob.type.startsWith("image/")) return;
      made = URL.createObjectURL(blob);
      setUrl(made);
    });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return url;
}

function Empty({ text, searching, onUpload }: { text: string; searching: boolean; onUpload: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <div className="flex size-12 items-center justify-center rounded-2xl bg-white/[0.06]">
        {searching ? <Search className="size-5" /> : <NotebookText className="size-5" />}
      </div>
      <p className="max-w-xs text-sm text-muted-foreground">{text}</p>
      {!searching && (
        <Pill onClick={onUpload} primary>
          <Upload className="size-3.5" /> Upload notes
        </Pill>
      )}
    </div>
  );
}

/** Text around the first match (or the start), on one line. */
function snippet(text: string, q: string) {
  const flat = text.replace(/\s+/g, " ").trim();
  const i = q ? flat.toLowerCase().indexOf(q) : -1;
  if (i < 0) return flat.slice(0, 160);
  const start = Math.max(0, i - 50);
  return (start ? "…" : "") + flat.slice(start, start + 160);
}

function Mark({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-white/20 px-0.5 text-foreground">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

const RESULT_ICON = { quiz: ListChecks, flashcards: Layers, mindmap: Network, practice: PenTool } as const;

function NoteIcon({ note }: { note: StudyNote }) {
  const app = note.result?.app;
  const Icon = app && app in RESULT_ICON ? RESULT_ICON[app as keyof typeof RESULT_ICON] : NotebookText;
  return <Icon className="size-4" />;
}

function resultSummary(r: AppResult) {
  switch (r.app) {
    case "quiz":
      return `Interactive quiz · ${r.data.questions.length} questions`;
    case "flashcards":
      return `Flashcards · ${r.data.cards.length} cards`;
    case "mindmap":
      return `Mind map · ${r.data.branches.length} branches`;
    case "practice":
      return `Practice · ${r.data.problems.length} problems`;
    default:
      return snippet(r.data.markdown, "");
  }
}

/* ---------- One note ---------- */

function NoteView({
  id,
  k,
  setK,
  onBack,
}: {
  id: string;
  k: Knowledge;
  setK: React.Dispatch<React.SetStateAction<Knowledge>>;
  onBack: () => void;
}) {
  const note = k.notes.find((n) => n.id === id);
  const [view, setView] = useState<"interactive" | "text" | "photo">("interactive");
  // The photo the note was made from, if Studia kept it.
  const photo = useOriginalImage(id);
  if (!note) return null;
  const views = note.result
    ? ([
        ["interactive", "Interactive"],
        ["text", "Text"],
      ] as const)
    : photo
      ? ([
          ["text", "Text"],
          ["photo", "Photo"],
        ] as const)
      : null;
  const shown = views?.some(([v]) => v === view) ? view : (views?.[0][0] ?? "text");
  const patch = (p: Partial<StudyNote>) =>
    setK((x) => ({
      ...x,
      notes: x.notes.map((n) => (n.id === id ? { ...n, ...p, updatedAt: Date.now() } : n)),
    }));

  return (
    <>
      <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3">
        <IconBtn label="Back to notes" onClick={onBack}>
          <ArrowLeft className="size-4" />
        </IconBtn>
        <input
          value={note.title}
          onChange={(e) => patch({ title: e.target.value })}
          aria-label="Note title"
          maxLength={80}
          className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-1 text-lg font-semibold outline-none focus:bg-white/[0.06]"
        />
        <SubjectSelect
          value={note.subjectId}
          subjects={k.subjects}
          onChange={(subjectId) => patch({ subjectId })}
        />
        <IconBtn
          label="Delete note"
          onClick={() => {
            setK((x) => ({ ...x, notes: x.notes.filter((n) => n.id !== id) }));
            onBack();
          }}
        >
          <Trash2 className="size-4" />
        </IconBtn>
      </div>
      {views && (
        <div className="flex justify-center pt-3">
          <div className="inline-flex rounded-full bg-white/[0.06] p-1">
            {views.map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={cn(
                  "relative rounded-full px-4 py-1 text-xs font-medium transition-colors",
                  shown === v ? "text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {shown === v && (
                  <motion.span
                    layoutId="note-view"
                    className="absolute inset-0 rounded-full bg-white"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {note.result && shown === "interactive" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 [scrollbar-width:thin]">
          <ResultView result={note.result} />
        </div>
      ) : photo && shown === "photo" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 [scrollbar-width:thin]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local blob URL */}
          <img src={photo} alt={`Photo of ${note.title}`} className="mx-auto w-full max-w-xl rounded-xl" />
        </div>
      ) : (
        <textarea
          value={note.text}
          onChange={(e) => patch({ text: e.target.value.slice(0, MAX_NOTE) })}
          aria-label="Note text"
          className="min-h-0 flex-1 resize-none bg-transparent px-6 py-5 text-sm leading-relaxed outline-none [scrollbar-width:thin]"
        />
      )}
      <div className="flex items-center gap-3 border-t border-white/[0.06] px-5 py-2.5 text-[11px] text-muted-foreground/70">
        {note.source && (
          <span className="flex items-center gap-1">
            <FileText className="size-3" /> {note.source}
          </span>
        )}
        <span>{note.text.trim() ? note.text.trim().split(/\s+/).length : 0} words</span>
        <span className="ml-auto">Changes save automatically</span>
      </div>
    </>
  );
}

/* ---------- Upload → convert to text → save ---------- */

const STEPS = ["Upload", "Convert to text", "Save"] as const;

function UploadFlow({
  initialFile,
  subjects,
  defaultSubject,
  onAddSubject,
  onCancel,
  onSave,
}: {
  initialFile: File | null;
  subjects: Subject[];
  defaultSubject: string | null;
  onAddSubject: (s: Subject) => void;
  onCancel: () => void;
  onSave: (note: StudyNote) => void;
}) {
  const [step, setStep] = useState(initialFile ? 1 : 0);
  const [file, setFile] = useState<File | null>(initialFile);
  const [result, setResult] = useState<Transcription | null>(null);
  const [text, setText] = useState("");
  const [title, setTitle] = useState(initialFile ? titleFromFile(initialFile.name) : "");
  const [subjectId, setSubjectId] = useState<string | null>(defaultSubject);
  const run = useRef(0);

  // Image preview while converting.
  const preview = useMemo(() => (file?.type.startsWith("image/") ? URL.createObjectURL(file) : null), [file]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  function convert(f: File) {
    const seq = ++run.current;
    // A short minimum so the step reads as a step, not a flicker.
    Promise.all([transcribe(f), new Promise((r) => setTimeout(r, 900))]).then(([r]) => {
      if (seq !== run.current) return;
      setResult(r);
      if (r.status === "done") setText(r.text);
    });
  }

  // Started with a dropped file: convert it right away.
  useEffect(() => {
    if (initialFile) convert(initialFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the file it opened with
  }, []);

  const choose = (f: File) => {
    setFile(f);
    setTitle(titleFromFile(f.name));
    setResult(null);
    setText("");
    setStep(1);
    convert(f);
  };

  const save = () => {
    const id = newId();
    // Keep the photo or PDF itself, so the buddy can show it again later.
    if (file) void keepOriginal(id, file);
    onSave({
      id,
      title: title.trim() || "Untitled note",
      text: text.slice(0, MAX_NOTE),
      subjectId,
      source: file?.name,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  };

  return (
    <>
      <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3">
        <IconBtn label="Back to notes" onClick={onCancel}>
          <ArrowLeft className="size-4" />
        </IconBtn>
        <p className="font-semibold">Upload study notes</p>
        <Stepper step={step} />
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto p-5 [scrollbar-width:thin]">
        <AnimatePresence mode="wait" initial={false}>
          {step === 0 && (
            <motion.div key="s0" {...swap} className="h-full">
              <Dropzone onFile={choose} />
            </motion.div>
          )}

          {step === 1 && file && (
            <motion.div key="s1" {...swap} className="flex h-full flex-col gap-4">
              <FileBadge file={file} preview={preview} />
              {!result ? (
                <Converting />
              ) : result.status === "done" ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  {result.method === "ai" ? (
                    <Sparkles className="size-4 text-foreground" />
                  ) : (
                    <Check className="size-4 text-foreground" />
                  )}
                  {result.method === "ai" ? "Converted with AI." : "Text read from the file."} Check it and
                  fix anything before saving.
                  {result.truncated && " It was very long, so the end may be missing."}
                </p>
              ) : (
                <div className="rounded-xl bg-white/[0.05] p-3 text-sm">
                  <p className="flex items-center gap-2 font-medium">
                    <Sparkles className="size-4" /> {result.reason}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    You can still type or paste the text below and save it, or go back and try again.
                  </p>
                </div>
              )}
              {result && (
                <textarea
                  autoFocus={result.status !== "done"}
                  value={text}
                  onChange={(e) => setText(e.target.value.slice(0, MAX_NOTE))}
                  placeholder="Your notes as text…"
                  aria-label="Note text"
                  className="min-h-40 flex-1 resize-none rounded-xl bg-white/[0.05] p-4 text-sm leading-relaxed outline-none ring-1 ring-transparent placeholder:text-muted-foreground/60 focus:ring-white/20"
                />
              )}
            </motion.div>
          )}

          {step === 2 && (
            <motion.div key="s2" {...swap} className="mx-auto flex max-w-md flex-col gap-4 pt-4">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">Title</span>
                <input
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={80}
                  className="w-full rounded-xl bg-white/[0.07] px-3 py-2.5 text-sm outline-none focus:ring-1 focus:ring-white/30"
                />
              </label>
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">Subject</span>
                <div className="flex flex-wrap gap-1.5">
                  <Chip on={subjectId === null} onClick={() => setSubjectId(null)}>
                    None
                  </Chip>
                  {subjects.map((s) => (
                    <Chip key={s.id} on={subjectId === s.id} onClick={() => setSubjectId(s.id)}>
                      <span className="size-2 rounded-full" style={{ background: s.color }} />
                      {s.name}
                    </Chip>
                  ))}
                  <NewSubjectChip
                    onCreate={(s) => {
                      onAddSubject(s);
                      setSubjectId(s.id);
                    }}
                  />
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-3 text-xs text-muted-foreground">
                <p className="line-clamp-4 whitespace-pre-wrap">{text}</p>
                <p className="mt-2 text-muted-foreground/70">
                  {text.trim().split(/\s+/).filter(Boolean).length} words
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {step > 0 && (
        <div className="flex items-center justify-between border-t border-white/[0.06] px-5 py-3">
          <Pill onClick={() => setStep(step - 1)}>Back</Pill>
          {step === 1 ? (
            <Pill primary disabled={!result || !text.trim()} onClick={() => setStep(2)}>
              Continue
            </Pill>
          ) : (
            <Pill primary disabled={!text.trim()} onClick={save}>
              <Check className="size-3.5" /> Save note
            </Pill>
          )}
        </div>
      )}
    </>
  );
}

function Stepper({ step }: { step: number }) {
  return (
    <ol className="ml-auto hidden items-center gap-2 sm:flex">
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          {i > 0 && (
            <span className={cn("h-px w-5 transition-colors", i <= step ? "bg-white/60" : "bg-white/15")} />
          )}
          <span
            className={cn(
              "flex items-center gap-1.5 text-xs transition-colors",
              i <= step ? "text-foreground" : "text-muted-foreground/60",
            )}
          >
            <span
              className={cn(
                "flex size-5 items-center justify-center rounded-full text-[10px] font-semibold transition-colors",
                i < step ? "bg-white text-background" : i === step ? "bg-white/20" : "bg-white/[0.06]",
              )}
            >
              {i < step ? <Check className="size-3" /> : i + 1}
            </span>
            {s}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Dropzone({ onFile }: { onFile: (f: File) => void }) {
  const inputId = useId();
  const [over, setOver] = useState(false);
  const pick = useCallback(
    () => (document.getElementById(inputId) as HTMLInputElement | null)?.click(),
    [inputId],
  );
  return (
    <button
      type="button"
      onClick={pick}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      className={cn(
        "flex h-full min-h-64 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed text-center transition-colors",
        over
          ? "border-white/60 bg-white/[0.07]"
          : "border-white/15 hover:border-white/30 hover:bg-white/[0.03]",
      )}
    >
      <input
        id={inputId}
        type="file"
        hidden
        accept="image/*,.pdf,.txt,.md,.markdown,.csv,.rtf,.tex,.json,.html"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
      <motion.div
        animate={over ? { y: -4, scale: 1.05 } : { y: 0, scale: 1 }}
        className="flex size-14 items-center justify-center rounded-2xl bg-white/[0.08]"
      >
        <Upload className="size-6" />
      </motion.div>
      <div>
        <p className="font-medium">Drop your notes here, or click to choose</p>
        <p className="mt-1 text-sm text-muted-foreground">Photos of handwritten notes, PDFs, or text files</p>
      </div>
    </button>
  );
}

function Converting() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-sm text-muted-foreground">
      <Loader2 className="size-6 animate-spin text-foreground" />
      Converting to text…
      <span className="text-xs text-muted-foreground/70">Photos and PDFs can take a little while.</span>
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

function FileBadge({ file, preview }: { file: File; preview: string | null }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-2.5">
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
        <img src={preview} alt="" className="size-12 rounded-lg object-cover" />
      ) : (
        <div className="flex size-12 items-center justify-center rounded-lg bg-white/[0.07]">
          {file.type.startsWith("image/") ? (
            <ImageIcon className="size-5" />
          ) : (
            <FileText className="size-5" />
          )}
        </div>
      )}
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{file.name}</p>
        <p className="text-xs text-muted-foreground">
          {file.size < 1024 * 1024
            ? `${Math.max(1, Math.round(file.size / 1024))} KB`
            : `${(file.size / 1024 ** 2).toFixed(1)} MB`}
        </p>
      </div>
    </div>
  );
}

/* ---------- small pieces ---------- */

function SubjectSelect({
  value,
  subjects,
  onChange,
}: {
  value: string | null;
  subjects: Subject[];
  onChange: (id: string | null) => void;
}) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
      aria-label="Subject"
      className="max-w-40 rounded-lg bg-white/[0.07] px-2 py-1.5 text-xs outline-none [color-scheme:dark]"
    >
      <option value="">No subject</option>
      {subjects.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
}

function SubjectInput({ onDone }: { onDone: (s: Subject | null) => void }) {
  const [name, setName] = useState("");
  const finish = () =>
    onDone(
      name.trim()
        ? makeSubject(name, SUBJECT_COLORS[Math.floor(Math.random() * SUBJECT_COLORS.length)])
        : null,
    );
  return (
    <input
      autoFocus
      value={name}
      onChange={(e) => setName(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish();
        if (e.key === "Escape") {
          e.stopPropagation();
          onDone(null);
        }
      }}
      placeholder="Subject name"
      maxLength={40}
      className="w-36 shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs outline-none ring-1 ring-white/30"
    />
  );
}

function NewSubjectChip({ onCreate }: { onCreate: (s: Subject) => void }) {
  const [creating, setCreating] = useState(false);
  return creating ? (
    <SubjectInput
      onDone={(s) => {
        setCreating(false);
        if (s) onCreate(s);
      }}
    />
  ) : (
    <Chip onClick={() => setCreating(true)}>
      <Plus className="size-3.5" /> New subject
    </Chip>
  );
}

function Chip({ children, on = false, onClick }: { children: ReactNode; on?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition-colors",
        on ? "bg-white text-background" : "bg-white/[0.07] text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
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
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40",
        primary ? "bg-white text-background hover:bg-white/90" : "bg-white/10 hover:bg-white/15",
      )}
    >
      {children}
    </button>
  );
}

function IconBtn({ children, label, onClick }: { children: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
    >
      {children}
    </button>
  );
}

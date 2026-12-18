import { newId } from "@/lib/chats";
import { keepOriginal } from "@/lib/file-store";

/* What the student gives their buddy to work with: subjects (folders),
   course files, and a course plan (classes, exams, deadlines).
   Saved in the browser. When a file is added, Studia reads it (text files directly,
   photos and PDFs through /api/transcribe) and keeps the text, so the buddy can use it. */

export type Subject = { id: string; name: string; color: string; createdAt: number };

export type StudyFile = {
  id: string;
  name: string;
  size: number;
  type: string;
  subjectId: string | null;
  addedAt: number;
  /** The file's contents as text, once read. */
  text?: string;
  /** Missing on files added before Studia read them: those are known by name only. */
  status?: "reading" | "ready" | "unreadable";
  /** Why the file couldn't be read. */
  problem?: string;
};

export type EventKind = "class" | "exam" | "deadline" | "study";

export type PlanEvent = {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD, local
  time?: string; // HH:MM
  /** When it ends, HH:MM (optional). */
  end?: string;
  kind: EventKind;
  subjectId: string | null;
};

/** A study note: text the student saved, optionally converted from an uploaded file. */
export type StudyNote = {
  id: string;
  title: string;
  text: string;
  subjectId: string | null;
  source?: string; // original file name
  /** Set for saved study-app results (quiz, flashcards, ...): opens interactive. `text` is a plain copy for search and the AI. */
  result?: import("@/lib/study-apps").AppResult;
  createdAt: number;
  updatedAt: number;
};

export type Knowledge = { subjects: Subject[]; files: StudyFile[]; events: PlanEvent[]; notes: StudyNote[] };

const KEY = "studia.knowledge";
const EMPTY: Knowledge = { subjects: [], files: [], events: [], notes: [] };

export function loadKnowledge(): Knowledge {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Knowledge) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function saveKnowledge(k: Knowledge) {
  try {
    localStorage.setItem(KEY, JSON.stringify(k));
  } catch {
    // Storage full: keep what's in memory; the next smaller save will go through.
  }
}

/** Folder colors: warm and neutral, no blue. */
export const SUBJECT_COLORS = [
  "#EE774D",
  "#F2B562",
  "#F4D35E",
  "#A3B18A",
  "#00D85A",
  "#FF97B7",
  "#A06CD5",
  "#C9ADA7",
];

export const EVENT_KINDS: { id: EventKind; label: string }[] = [
  { id: "class", label: "Class" },
  { id: "exam", label: "Exam" },
  { id: "deadline", label: "Deadline" },
  { id: "study", label: "Study" },
];

export const makeSubject = (name: string, color: string): Subject => ({
  id: newId(),
  name: name.trim(),
  color,
  createdAt: Date.now(),
});

export const filesFrom = (list: FileList | File[], subjectId: string | null): StudyFile[] =>
  Array.from(list).map((f) => ({
    id: newId(),
    name: f.name,
    size: f.size,
    type: f.type,
    subjectId,
    addedAt: Date.now(),
    status: "reading" as const,
  }));

type SetKnowledge = (fn: (k: Knowledge) => Knowledge) => void;

/** Adds files and reads each one in the background, so the buddy can use its contents.
 *  Resolves with each file once it has been read (or found unreadable). */
export function addStudyFiles(
  list: FileList | File[],
  subjectId: string | null,
  setK: SetKnowledge,
): Promise<StudyFile[]> {
  const files = Array.from(list);
  const entries = filesFrom(files, subjectId);
  setK((k) => ({ ...k, files: [...entries, ...k.files] }));
  return Promise.all(
    entries.map(async (entry, i): Promise<StudyFile> => {
    void keepOriginal(entry.id, files[i]);
    const r = await transcribe(files[i]);
    const patch: Partial<StudyFile> =
      r.status === "done" ? { status: "ready", text: r.text } : { status: "unreadable", problem: r.reason };
    const apply = (k: Knowledge) => ({ ...k, files: k.files.map((f) => (f.id === entry.id ? { ...f, ...patch } : f)) });
    setK(apply);
    // Also write it straight to storage, in case the window was closed while reading.
    const stored = loadKnowledge();
    if (stored.files.some((f) => f.id === entry.id)) saveKnowledge(apply(stored));
    return { ...entry, ...patch };
    }),
  );
}

/** Changes what's saved and tells open panels to reload. */
export function updateStored(fn: (k: Knowledge) => Knowledge) {
  saveKnowledge(fn(loadKnowledge()));
  window.dispatchEvent(new Event("studia:knowledge"));
}

/* ---------- what the buddy knows ---------- */

export type StudyContext = {
  today: string;
  subjects: { name: string; files: number; notes: number }[];
  events: { title: string; kind: EventKind; subject?: string; date: string; time?: string; when: string }[];
  files: { name: string; subject?: string; text?: string; problem?: string }[];
  notes: { title: string; subject?: string; text: string }[];
};

function relative(n: number) {
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** Everything the student keeps in Studia, in the shape the chat API sends to Claude. */
export function studyContext(k: Knowledge): StudyContext {
  const subjectName = (id: string | null) => k.subjects.find((s) => s.id === id)?.name;
  const events = k.events
    .filter((e) => daysUntil(e.date) >= -14) // upcoming, plus the last two weeks
    .sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")))
    .map((e) => ({
      title: e.title,
      kind: e.kind,
      subject: subjectName(e.subjectId),
      date: fromYmd(e.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
      time: e.time && e.end ? `${e.time}–${e.end}` : e.time,
      when: relative(daysUntil(e.date)),
    }));
  return {
    today: new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    subjects: k.subjects.map((s) => ({
      name: s.name,
      files: k.files.filter((f) => f.subjectId === s.id).length,
      notes: k.notes.filter((n) => n.subjectId === s.id).length,
    })),
    events,
    files: k.files.map((f) => ({
      name: f.name,
      subject: subjectName(f.subjectId),
      text: f.text,
      problem:
        f.status === "reading"
          ? "still being read"
          : f.status === "unreadable"
            ? f.problem
            : f.text === undefined
              ? "added before Studia read files: name only"
              : undefined,
    })),
    notes: k.notes.map((n) => ({ title: n.title, subject: subjectName(n.subjectId), text: n.text })),
  };
}

/* ---------- dates ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** 42 days (6 weeks, Monday first) covering the given month. */
export function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - offset + i));
}

/** Days from today to the given day (0 = today). */
export function daysUntil(date: string) {
  const today = fromYmd(ymd(new Date())).getTime();
  return Math.round((fromYmd(date).getTime() - today) / 86_400_000);
}

export function whenLabel(date: string) {
  const n = daysUntil(date);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n > 1 && n < 7) return `In ${n} days`;
  return fromYmd(date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export const upcoming = (events: PlanEvent[]) =>
  events
    .filter((e) => daysUntil(e.date) >= 0)
    .sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

/* ---------- study notes: file → text ---------- */

const TEXT_EXT = /\.(txt|md|markdown|csv|json|tex|rtf|html?)$/i;

export type Transcription =
  | { status: "done"; text: string; method: "read" | "ai"; truncated?: boolean }
  | { status: "error"; reason: string };

/**
 * Turns an uploaded file into text.
 * Text files are read directly in the browser; photos and PDFs are sent to
 * Claude (via /api/transcribe), which transcribes them.
 */
export async function transcribe(file: File): Promise<Transcription> {
  if (file.type.startsWith("text/") || TEXT_EXT.test(file.name)) {
    return { status: "done", text: (await file.text()).slice(0, MAX_NOTE), method: "read" };
  }
  try {
    const body = new FormData();
    body.append("file", file);
    const res = await fetch("/api/transcribe", { method: "POST", body });
    const json = (await res.json()) as { text?: string; truncated?: boolean; error?: string };
    if (!res.ok || json.text === undefined)
      return { status: "error", reason: json.error ?? "Conversion failed." };
    return { status: "done", text: json.text.slice(0, MAX_NOTE), method: "ai", truncated: json.truncated };
  } catch {
    return { status: "error", reason: "Couldn't reach the server. Is the dev server running?" };
  }
}

/** Notes are kept in the browser, so cap their size. */
export const MAX_NOTE = 100_000;

export const titleFromFile = (name: string) =>
  name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim()
    .slice(0, 80) || "Untitled note";

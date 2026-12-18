/* What the voice agent can do in Studia. ElevenLabs calls these "client tools":
   the agent asks, the browser runs them against the student's own data, and the
   string we return is what the agent reads. Their names, descriptions and parameters
   are in lib/voice-agent/spec.ts. */

import type { Buddy } from "@/lib/buddy";
import type { Message } from "@/lib/chats";
import { newId } from "@/lib/chats";
import { getOriginal } from "@/lib/file-store";
import { describeFocusAction, type FocusAction } from "@/lib/focus-tool";
import { focusSnapshot, runFocusAction } from "@/lib/focus";
import {
  loadKnowledge,
  saveKnowledge,
  whenLabel,
  type EventKind,
  type Knowledge,
  type PlanEvent,
  type StudyNote,
} from "@/lib/knowledge";
import type { AppRequest, AppResult, WidgetResult } from "@/lib/study-apps";
import type { PANELS, STUDY_KINDS, ToolName } from "@/lib/voice-agent/spec";

export type Panel = (typeof PANELS)[number];

/** What the chat page lends the voice agent. */
export type VoiceHost = {
  buddy: Buddy;
  /** Adds a message from the buddy to the open chat (opening one if needed); returns its id. */
  post: (m: Omit<Message, "id" | "role">) => string;
  patch: (id: string, fn: (m: Message) => Message) => void;
  /** Runs the written assistant on a question (it can search the web); resolves with its answer. */
  ask: (question: string) => Promise<string>;
  open: (panel: Panel) => void;
};

/** Tells the agent about something that happened later, e.g. a quiz finished building. */
export type Notify = (text: string) => void;

type Args = Record<string, unknown>;
type Tool = (args: Args) => Promise<string> | string;

const MAX_READ = 12_000;
const MAX_SHOWN = 8_000;
const WIDGET_KINDS = ["quiz", "flashcards", "mindmap", "practice"] as const;
const LABEL: Record<(typeof STUDY_KINDS)[number], string> = {
  quiz: "quiz",
  flashcards: "flashcards",
  mindmap: "mind map",
  practice: "practice problems",
  summary: "summary",
  cheatsheet: "cheat sheet",
  explain: "explanation",
  plan: "study plan",
};

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const json = (v: unknown) => JSON.stringify(v);
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/* ---------- the student's material ---------- */

type Material = {
  id: string;
  kind: "note" | "file";
  title: string;
  subject: string | null;
  text: string | null;
  /** Files only: still being read, or why it couldn't be. */
  reading?: boolean;
  problem?: string;
};

function materials(k: Knowledge): Material[] {
  const subject = (id: string | null) => k.subjects.find((s) => s.id === id)?.name ?? null;
  return [
    ...k.notes.map((n) => ({ id: n.id, kind: "note" as const, title: n.title, subject: subject(n.subjectId), text: n.text })),
    ...k.files.map((f) => ({
      id: f.id,
      kind: "file" as const,
      title: f.name,
      subject: subject(f.subjectId),
      text: f.text ?? null,
      reading: f.status === "reading",
      problem: f.problem,
    })),
  ];
}

const findMaterial = (id: string) => materials(loadKnowledge()).find((m) => m.id === id) ?? null;

/** The best passage of each note or file for a query, by how often its words appear. */
function search(query: string) {
  const words = [...new Set(fold(query).split(/[^\p{L}\p{N}]+/u))].filter((w) => w.length > 1);
  if (!words.length) return [];
  return materials(loadKnowledge())
    .map((m) => {
      const hay = fold(`${m.title}\n${m.text ?? ""}`);
      let score = 0;
      let first = -1;
      for (const w of words) {
        let i = hay.indexOf(w);
        if (i >= 0 && (first < 0 || i < first)) first = i;
        while (i >= 0) {
          score += fold(m.title).includes(w) ? 3 : 1;
          i = hay.indexOf(w, i + w.length);
        }
      }
      const start = Math.max(0, first - 250);
      const text = m.text ?? "";
      return {
        score,
        id: m.id,
        kind: m.kind,
        title: m.title,
        subject: m.subject,
        passage: text
          ? (start > 0 ? "…" : "") + text.slice(start, start + 900) + (start + 900 < text.length ? "…" : "")
          : m.reading
            ? "(Studia is still reading this file: its contents arrive in a few seconds.)"
            : `(couldn't be read${m.problem ? `: ${m.problem}` : ""})`,
      };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((r) => ({ id: r.id, kind: r.kind, title: r.title, subject: r.subject, passage: r.passage }));
}

/** Everything the agent may want at a glance (also used as the call's starting context). */
export function studyOverview(k = loadKnowledge()) {
  const subject = (id: string | null) => k.subjects.find((s) => s.id === id)?.name ?? null;
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const recent = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  return {
    subjects: k.subjects.map((s) => ({
      name: s.name,
      notes: k.notes.filter((n) => n.subjectId === s.id).length,
      files: k.files.filter((f) => f.subjectId === s.id).length,
    })),
    calendar: k.events
      .filter((e) => e.date >= recent && e.date <= soon)
      .sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")))
      .map((e) => ({
        title: e.title,
        kind: e.kind,
        date: e.date,
        time: e.time ? (e.end ? `${e.time}–${e.end}` : e.time) : null,
        when: e.date < today ? "past" : whenLabel(e.date),
        subject: subject(e.subjectId),
      })),
    notes: k.notes.map((n) => ({ id: n.id, title: n.title, subject: subject(n.subjectId) })),
    files: k.files.map((f) => ({
      id: f.id,
      name: f.name,
      subject: subject(f.subjectId),
      readable: f.text !== undefined,
    })),
    timer: focusSnapshot(),
  };
}

/** A few lines for the start of the call, so the agent knows the basics without a tool call. */
export function studySummary(k = loadKnowledge()) {
  const o = studyOverview(k);
  const lines: string[] = [];
  lines.push(
    o.subjects.length
      ? `Subjects: ${o.subjects.map((s) => `${s.name} (${s.notes} notes, ${s.files} files)`).join("; ")}.`
      : "No subjects yet.",
  );
  const next = o.calendar.filter((e) => e.when !== "past").slice(0, 6);
  lines.push(
    next.length
      ? `Coming up: ${next.map((e) => `${e.kind} "${e.title}" ${e.when} (${e.date}${e.time ? ` ${e.time}` : ""})`).join("; ")}.`
      : "Nothing in the calendar yet.",
  );
  lines.push(`${o.notes.length} study note(s) and ${o.files.length} course file(s) saved.`);
  const t = o.timer;
  lines.push(
    t.status === "idle"
      ? "The Pomodoro timer isn't running."
      : `The Pomodoro timer is ${t.status}: ${t.mode}, ${t.remaining} left${t.task ? `, on "${t.task}"` : ""}.`,
  );
  return lines.join("\n");
}

function updateKnowledge(fn: (k: Knowledge) => Knowledge) {
  saveKnowledge(fn(loadKnowledge()));
  // Open panels reload from storage.
  window.dispatchEvent(new Event("studia:knowledge"));
}

const subjectIdOf = (k: Knowledge, name: string) =>
  (name && k.subjects.find((s) => fold(s.name) === fold(name))?.id) || null;

const longDate = (ymd: string) =>
  new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

/* ---------- the tools ---------- */

export function voiceTools(host: () => VoiceHost, notify: Notify): Record<ToolName, Tool> {
  return {
    get_study_overview: () => json(studyOverview()),

    search_material: ({ query }) => {
      const found = search(str(query));
      return found.length ? json(found) : `Nothing in the student's notes or files matches "${str(query)}".`;
    },

    read_material: ({ id }) => {
      const m = findMaterial(str(id));
      if (!m) return "No note or file has that id. Call get_study_overview for the list.";
      if (m.text === null)
        return m.reading
          ? `Studia is still reading "${m.title}" (photos and PDFs take a few seconds to a minute). It is NOT an error: tell the student you're still reading it, and that you'll come back to them as soon as it's done. Studia will tell you when it is.`
          : `"${m.title}" couldn't be read${m.problem ? `: ${m.problem}` : ""}.`;
      return json({
        title: m.title,
        subject: m.subject,
        text: m.text.slice(0, MAX_READ) + (m.text.length > MAX_READ ? "\n…(cut: the rest is longer)" : ""),
      });
    },

    show_in_chat: ({ markdown }) => {
      const text = str(markdown);
      if (!text) return "Nothing to show: markdown was empty.";
      host().post({ content: text });
      return "It's on the student's screen now.";
    },

    show_material: async ({ id }) => {
      const k = loadKnowledge();
      const note = k.notes.find((n) => n.id === str(id));
      const m = findMaterial(str(id));
      if (!m) return "No note or file has that id. Call get_study_overview for the list.";
      // Saved quizzes, flashcards, ... open interactive again.
      const result = note?.result;
      if (result && (WIDGET_KINDS as readonly string[]).includes(result.app)) {
        host().post({ content: `**${m.title}**`, widgets: [result as WidgetResult] });
        return `Showing "${m.title}" as an interactive ${result.app}.`;
      }
      const blob = await getOriginal(m.id);
      const text = m.text ? m.text.slice(0, MAX_SHOWN) + (m.text.length > MAX_SHOWN ? "\n\n…" : "") : "";
      host().post({
        content: `### ${m.title}${m.subject ? `\n*${m.subject}*` : ""}${text ? `\n\n${text}` : ""}`,
        originals: blob ? [{ id: m.id, name: m.title, type: blob.type }] : undefined,
      });
      return blob
        ? `Showing "${m.title}" with its original ${blob.type.startsWith("image/") ? "photo" : "PDF"}.`
        : `Showing the text of "${m.title}" (Studia didn't keep an original photo or PDF for it).`;
    },

    create_study_material: ({ kind, topic, source_id, count }) => {
      const app = str(kind) as (typeof STUDY_KINDS)[number];
      if (!(app in LABEL)) return `Unknown kind "${str(kind)}".`;
      const src = str(source_id) ? findMaterial(str(source_id)) : null;
      if (str(source_id) && !src) return "No note or file has that source_id. Call get_study_overview for the list.";
      if (src && src.text === null) return `"${src.title}" can't be used: its text hasn't been read.`;
      const h = host();
      const k = loadKnowledge();
      const isWidget = (WIDGET_KINDS as readonly string[]).includes(app);
      const label = LABEL[app];
      const msg = h.post(
        isWidget
          ? { content: "", building: app as WidgetResult["app"] }
          : { content: "", status: `Writing a ${label}${str(topic) ? ` on ${str(topic)}` : ""}` },
      );
      const body: AppRequest = {
        app,
        topic: str(topic),
        source: src ? { title: src.title, text: src.text ?? "" } : undefined,
        count: typeof count === "number" && count > 0 ? Math.min(30, Math.round(count)) : undefined,
        buddy: { name: h.buddy.name, personality: h.buddy.personality, description: h.buddy.description },
        events:
          app === "plan"
            ? k.events.map((e) => ({
                title: e.title,
                date: e.date,
                kind: e.kind,
                subject: k.subjects.find((s) => s.id === e.subjectId)?.name,
              }))
            : undefined,
      };
      void (async () => {
        try {
          const res = await fetch("/api/study-tool", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const r = (await res.json()) as AppResult | { error: string };
          if (!res.ok || "error" in r) throw new Error("error" in r ? r.error : "failed");
          if (r.app === "quiz" || r.app === "flashcards" || r.app === "mindmap" || r.app === "practice") {
            h.patch(msg, (m) => ({ ...m, building: null, widgets: [r] }));
            const size =
              r.app === "quiz"
                ? `${r.data.questions.length} questions`
                : r.app === "flashcards"
                  ? `${r.data.cards.length} cards`
                  : r.app === "practice"
                    ? `${r.data.problems.length} problems`
                    : `${r.data.branches.length} branches`;
            notify(`The ${label} "${r.data.title}" (${size}) is now on the student's screen.`);
          } else {
            h.patch(msg, (m) => ({ ...m, status: null, content: `## ${r.data.title}\n\n${r.data.markdown}` }));
            notify(`The ${label} "${r.data.title}" is now on the student's screen. Its first lines: ${r.data.markdown.slice(0, 600)}`);
          }
        } catch (e) {
          const why = e instanceof Error && e.message !== "failed" ? e.message : "Something went wrong.";
          h.patch(msg, (m) => ({ ...m, building: null, status: null, content: `⚠️ Couldn't make the ${label}: ${why}` }));
          notify(`Making the ${label} failed: ${why}`);
        }
      })();
      return `Started building the ${label}. It will appear in the chat in about 15 to 40 seconds, and you'll get a message when it's there. Tell the student it's on its way.`;
    },

    ask_studia: async ({ question }) => {
      const q = str(question);
      if (!q) return "The question was empty.";
      const answer = await host().ask(q);
      return answer
        ? `The full answer is now written in the chat. Here it is, to summarize out loud:\n${answer.slice(0, 4000)}`
        : "The written assistant didn't answer. Tell the student and offer to try again.";
    },

    focus_timer: ({ action, mode, minutes, task }) => {
      const a: FocusAction = {
        action: (["start", "pause", "resume", "restart", "stop"].includes(str(action)) ? str(action) : "start") as FocusAction["action"],
        mode: (["focus", "short", "long"].includes(str(mode)) ? str(mode) : null) as FocusAction["mode"],
        minutes: typeof minutes === "number" && minutes > 0 ? Math.min(180, Math.round(minutes)) : null,
        task: str(task) || null,
      };
      runFocusAction(a);
      host().post({ content: "", notes: [describeFocusAction(a)] });
      return json({ done: describeFocusAction(a), timer: focusSnapshot() });
    },

    add_calendar_event: ({ title, date, time, kind, subject }) => {
      const d = str(date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(new Date(`${d}T12:00:00`).getTime()))
        return "The date must be YYYY-MM-DD.";
      const t = /^\d{1,2}:\d{2}$/.test(str(time)) ? str(time).padStart(5, "0") : undefined;
      const k = loadKnowledge();
      const event: PlanEvent = {
        id: newId(),
        title: str(title) || "Untitled",
        date: d,
        time: t,
        kind: (["class", "exam", "deadline", "study"].includes(str(kind)) ? str(kind) : "study") as EventKind,
        subjectId: subjectIdOf(k, str(subject)),
      };
      updateKnowledge((k) => ({ ...k, events: [...k.events, event] }));
      host().post({ content: `Added **${event.title}** to your calendar: ${longDate(d)}${t ? `, ${t}` : ""}.` });
      return `Added "${event.title}" on ${longDate(d)}${t ? ` at ${t}` : ""} (${whenLabel(d)}).`;
    },

    save_note: ({ title, markdown, subject }) => {
      const text = str(markdown);
      if (!text) return "The note was empty.";
      const k = loadKnowledge();
      const note: StudyNote = {
        id: newId(),
        title: str(title) || "Untitled note",
        text,
        subjectId: subjectIdOf(k, str(subject)),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      updateKnowledge((k) => ({ ...k, notes: [note, ...k.notes] }));
      host().post({ content: `Saved **${note.title}** to your study notes.` });
      return `Saved the note "${note.title}" (id ${note.id}).`;
    },

    open_panel: ({ panel }) => {
      const p = str(panel) as Panel;
      if (!["notes", "calendar", "study_apps", "timer", "search"].includes(p)) return `Unknown panel "${p}".`;
      host().open(p);
      return `Opened ${p.replace("_", " ")} on the student's screen.`;
    },
  };
}

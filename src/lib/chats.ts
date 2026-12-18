import type { WidgetResult } from "@/lib/study-apps";

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments?: string[];
  /** Interactive results the buddy showed (quiz, flashcards, ...), after the text. */
  widgets?: WidgetResult[];
  /** Set while the buddy is building a widget. */
  building?: WidgetResult["app"] | null;
  /** Things the buddy did in the app (e.g. "Started a 25-minute focus session"). */
  notes?: string[];
};

export type Chat = {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
};

const KEY = "studia.chats";

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function loadChats(): Chat[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Chat[]) : [];
  } catch {
    return [];
  }
}

export function saveChats(chats: Chat[]) {
  localStorage.setItem(KEY, JSON.stringify(chats));
}

export const titleFrom = (text: string) => {
  const clean = text.replace(/^\/\w+\s*/, "").trim() || text.trim();
  return clean.length > 42 ? clean.slice(0, 40).trimEnd() + "…" : clean;
};

/** "Today", "Yesterday" or a short date, for grouping the history list. */
export function dayLabel(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return "This week";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

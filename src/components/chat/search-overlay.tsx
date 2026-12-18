"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MessageCircle, NotebookText, Search } from "lucide-react";
import { Glass } from "@/components/glass";
import { loadKnowledge } from "@/lib/knowledge";
import type { Chat } from "@/lib/chats";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

type Result =
  | { kind: "chat"; id: string; title: string; snippet: string; when: number }
  | {
      kind: "note";
      id: string;
      title: string;
      snippet: string;
      when: number;
      color?: string;
      subject?: string;
    };

/** Full-screen search over chats and study notes: a glass field over a blurred page. */
export function SearchOverlay({
  open,
  onClose,
  chats,
  onOpenChat,
  onOpenNote,
}: {
  open: boolean;
  onClose: () => void;
  chats: Chat[];
  onOpenChat: (id: string) => void;
  onOpenNote: (id: string) => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="search"
          className="fixed inset-0 z-50 flex justify-center px-4 pt-[16dvh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.25, delay: 0.05 } }}
        >
          {/* Blurred backdrop */}
          <motion.button
            type="button"
            aria-label="Close search"
            tabIndex={-1}
            onClick={onClose}
            className="absolute inset-0 cursor-default bg-black/55"
            initial={{ backdropFilter: "blur(0px)" }}
            animate={{ backdropFilter: "blur(18px)" }}
            exit={{ backdropFilter: "blur(0px)" }}
            transition={{ duration: 0.4, ease: EASE }}
          />
          <SearchPanel chats={chats} onClose={onClose} onOpenChat={onOpenChat} onOpenNote={onOpenNote} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function SearchPanel({
  chats,
  onClose,
  onOpenChat,
  onOpenNote,
}: {
  chats: Chat[];
  onClose: () => void;
  onOpenChat: (id: string) => void;
  onOpenNote: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [knowledge] = useState(() => loadKnowledge());
  const q = query.trim().toLowerCase();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const results = useMemo<Result[]>(() => {
    const chatHits: Result[] = chats
      .map((c) => {
        const body = c.messages.map((m) => m.content).join(" ");
        if (q && !c.title.toLowerCase().includes(q) && !body.toLowerCase().includes(q)) return null;
        return {
          kind: "chat" as const,
          id: c.id,
          title: c.title,
          snippet: around(body, q),
          when: c.updatedAt,
        };
      })
      .filter((r) => r !== null);
    const noteHits: Result[] = knowledge.notes
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.text.toLowerCase().includes(q))
      .map((n) => {
        const s = knowledge.subjects.find((x) => x.id === n.subjectId);
        return {
          kind: "note" as const,
          id: n.id,
          title: n.title,
          snippet: around(n.text, q),
          when: n.updatedAt,
          color: s?.color,
          subject: s?.name,
        };
      });
    // With no query, show the most recent few of each.
    const sort = (a: Result, b: Result) => b.when - a.when;
    return q
      ? [...chatHits.sort(sort), ...noteHits.sort(sort)].slice(0, 12)
      : [...chatHits.sort(sort).slice(0, 4), ...noteHits.sort(sort).slice(0, 4)];
  }, [chats, knowledge, q]);

  const cursor = Math.min(active, Math.max(0, results.length - 1));
  const choose = (r: Result) => (r.kind === "chat" ? onOpenChat(r.id) : onOpenNote(r.id));

  return (
    <motion.div
      className="relative z-10 w-full max-w-xl"
      initial={{ opacity: 0, y: 28, scale: 0.97, filter: "blur(14px)" }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, y: 16, scale: 0.98, filter: "blur(10px)" }}
      transition={{ duration: 0.45, ease: EASE }}
    >
      <Glass radius={22} frost={0.6} className="glass-sidebar">
        <div className="flex items-center gap-3 bg-black/40 px-5 py-4">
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
                if (results.length)
                  setActive((cursor + (e.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
              } else if (e.key === "Enter" && results[cursor]) {
                e.preventDefault();
                choose(results[cursor]);
              }
            }}
            placeholder="Search chats and notes…"
            aria-label="Search chats and notes"
            className="min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground/60"
          />
          <kbd className="rounded-md bg-white/10 px-1.5 py-0.5 font-sans text-[10px] text-muted-foreground">
            esc
          </kbd>
        </div>
      </Glass>

      <motion.div
        className="mt-3"
        initial={{ opacity: 0, y: 12, filter: "blur(8px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.45, delay: 0.12, ease: EASE }}
      >
        <Glass radius={22} frost={0.6} className="glass-sidebar">
          <div className="max-h-[50dvh] overflow-y-auto bg-black/40 p-2 [scrollbar-width:thin]">
            {results.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                {q ? `Nothing matches “${query.trim()}”.` : "Your chats and study notes will show up here."}
              </p>
            ) : (
              <ul>
                {results.map((r, i) => {
                  const header = results[i - 1]?.kind !== r.kind;
                  return (
                    <motion.li
                      key={`${r.kind}-${r.id}`}
                      initial={{ opacity: 0, y: 10, filter: "blur(6px)" }}
                      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                      transition={{ duration: 0.35, delay: 0.15 + i * 0.035, ease: EASE }}
                    >
                      {header && (
                        <p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground/70">
                          {r.kind === "chat" ? "Chats" : "Study notes"}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => choose(r)}
                        onMouseMove={() => setActive(i)}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                          i === cursor && "bg-white/10",
                        )}
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.07]">
                          {r.kind === "chat" ? (
                            <MessageCircle className="size-4" />
                          ) : (
                            <NotebookText className="size-4" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            <Mark text={r.title} q={q} />
                          </span>
                          {r.snippet && (
                            <span className="block truncate text-xs text-muted-foreground">
                              <Mark text={r.snippet} q={q} />
                            </span>
                          )}
                        </span>
                        {r.kind === "note" && r.subject && (
                          <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                            <span className="size-1.5 rounded-full" style={{ background: r.color }} />
                            {r.subject}
                          </span>
                        )}
                      </button>
                    </motion.li>
                  );
                })}
              </ul>
            )}
          </div>
        </Glass>
      </motion.div>
    </motion.div>
  );
}

function around(text: string, q: string) {
  const flat = text.replace(/\s+/g, " ").trim();
  const i = q ? flat.toLowerCase().indexOf(q) : -1;
  if (i < 0) return flat.slice(0, 120);
  const start = Math.max(0, i - 40);
  return (start ? "…" : "") + flat.slice(start, start + 120);
}

function Mark({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-white/25 px-0.5 text-foreground">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

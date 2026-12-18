"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { AnimatePresence, LayoutGroup, motion, type Variants } from "motion/react";
import Avatar from "@winkfold/avatars";
import { Attachment01Icon } from "@hugeicons/core-free-icons";
import {
  BookOpenText,
  ChevronRight,
  Globe,
  Loader2,
  CalendarDays,
  FileText,
  Layers,
  LayoutGrid,
  Languages,
  Lightbulb,
  ListChecks,
  Menu,
  NotebookText,
  Network,
  PanelLeftClose,
  PenTool,
  ScrollText,
  Search,
  Timer,
  PanelLeftOpen,
  Paperclip,
  Plus,
  Trash2,
  X,
  AudioLines,
} from "lucide-react";
import PromptBarJS from "@/components/reactbits/PromptBar";
import { StudiaBackground } from "@/components/background";
import { Glass } from "@/components/glass";
import { avatarColorProps, findPersonality, saveBuddy, type Buddy } from "@/lib/buddy";
import { BuddyModal } from "@/components/chat/buddy-modal";
import { NotesModal } from "@/components/chat/notes-modal";
import { addStudyFiles, loadKnowledge, studyContext, updateStored, type StudyFile } from "@/lib/knowledge";
import { Markdown } from "@/components/markdown";
import { resultToMarkdown, type ChatEvent, type Source } from "@/lib/study-apps";
import { ChatWidget, WidgetBuilding } from "@/components/chat/chat-widget";
import { SearchOverlay } from "@/components/chat/search-overlay";
import { StudyApps } from "@/components/chat/study-apps";
import { FocusModal, FocusWatcher, SidebarFocus } from "@/components/chat/focus-timer";
import { VoicePanel } from "@/components/chat/voice-panel";
import type { VoiceLine } from "@/lib/voice";
import { elevenLabsVoiceAgent } from "@/lib/voice-eleven";
import { getOriginal } from "@/lib/file-store";
import type { Panel, VoiceHost } from "@/lib/voice-tools";
import { focusSnapshot, formatClock, isRunning, remainingOf, runFocusAction, totalOf, useFocusState, useNow } from "@/lib/focus";
import { dayLabel, loadChats, newId, saveChats, titleFrom, type Chat, type Message } from "@/lib/chats";
import { cn, shuffle } from "@/lib/utils";
import { seedDemo } from "@/lib/demo-notes";

/* ---------- PromptBar (React Bits, plain JS) with real prop types ---------- */

type PromptBarProps = {
  placeholder?: string;
  sources?: { key: string; name: string; description?: string; icon: unknown; attach?: boolean }[];
  commands?: { key: string; name: string; description?: string }[];
  models?: { key: string; name: string; tag?: string }[];
  efforts?: string[];
  defaultEffort?: string;
  busy?: boolean;
  onSend?: (text: string, extra: { attachments: string[] }) => void;
  onStop?: () => void;
  onAttach?: () => Promise<string[]> | string[];
  onVoice?: () => void;
  voiceLabel?: string;
  background?: string;
  color?: string;
  menuBackground?: string;
  sparkColor?: string;
  sparkBoost?: number;
  width?: number;
  radius?: number;
  maxRows?: number;
  className?: string;
};
const PromptBar = PromptBarJS as unknown as ComponentType<PromptBarProps>;

const SOURCES = [
  {
    key: "files",
    name: "Photos & files",
    description: "Notes, slides, PDFs",
    icon: Attachment01Icon,
    attach: true,
  },
];

const COMMANDS = [
  { key: "quiz", name: "/quiz", description: "Test yourself on a topic" },
  { key: "flashcards", name: "/flashcards", description: "Turn notes into cards" },
  { key: "mindmap", name: "/mindmap", description: "See how ideas connect" },
  { key: "summarize", name: "/summarize", description: "Key points of your notes" },
  { key: "plan", name: "/plan", description: "A schedule for your exams" },
  { key: "explain", name: "/explain", description: "A concept in plain words" },
];

// The model picker is removed and the effort control is hidden in CSS (.studia-prompt).
// Two levels with "Max" selected keep the bar in its Max look: the glowing shader.
const EFFORTS = ["Focus", "Max"];

const SUGGESTIONS: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  hint: string;
  prompt: string;
}[] = [
  {
    icon: ListChecks,
    title: "Generate a quiz",
    hint: "Test what you know",
    prompt: "Generate a quiz for me",
  },
  {
    icon: Layers,
    title: "Make flashcards",
    hint: "From your notes",
    prompt: "Make flashcards from my notes",
  },
  {
    icon: Network,
    title: "Build a mind map",
    hint: "Connect the ideas",
    prompt: "Build a mind map of a topic",
  },
  { icon: FileText, title: "Summarize notes", hint: "Just the key points", prompt: "Summarize my notes" },
  { icon: CalendarDays, title: "Plan my week", hint: "Around your exams", prompt: "Plan my study week" },
  { icon: Lightbulb, title: "Explain a concept", hint: "In plain words", prompt: "Explain a concept to me" },
  { icon: PenTool, title: "Practice problems", hint: "Step by step", prompt: "Give me practice problems" },
  {
    icon: ScrollText,
    title: "Make a cheat sheet",
    hint: "One page",
    prompt: "Make a cheat sheet for my exam",
  },
  {
    icon: Timer,
    title: "Start a focus session",
    hint: "25 minutes",
    prompt: "Start a focus session with me",
  },
  { icon: Languages, title: "Quiz my vocabulary", hint: "Any language", prompt: "Quiz my vocabulary" },
];

/** Opens the file picker and resolves with the chosen file names. */
const pickFiles = () =>
  new Promise<string[]>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.onchange = () => resolve(Array.from(input.files ?? []).map((f) => f.name));
    input.click();
  });

const EASE = [0.22, 1, 0.36, 1] as const;

const SIDEBAR_KEY = "studia.sidebar";
const SIDEBAR_W = 288;
const RAIL_W = 84;
const fadeUp: Variants = {
  hidden: { opacity: 0, y: 14, filter: "blur(8px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.6, ease: EASE } },
  exit: { opacity: 0, y: -10, filter: "blur(8px)", transition: { duration: 0.3, ease: EASE } },
};

/* ------------------------------------------------------------------ */

export function ChatApp({ buddy }: { buddy: Buddy }) {
  const [chats, setChats] = useState<Chat[]>(() => loadChats());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [buddyOpen, setBuddyOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesFile, setNotesFile] = useState<File | null>(null);
  const [notesNote, setNotesNote] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const openFocus = useCallback(() => setFocusOpen(true), []);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const closeVoice = useCallback(() => setVoiceOpen(false), []);
  const [calendarFirst, setCalendarFirst] = useState(false);
  // The voice agent (ElevenLabs) acts in the page through this host; see lib/voice-tools.ts.
  const hostRef = useRef<VoiceHost | null>(null);
  const voiceAgent = useMemo(() => elevenLabsVoiceAgent(() => hostRef.current!), []);
  const [pending, setPending] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  // Dragging files from the desktop anywhere over the page shows the drop overlay.
  // The demo folder of course notes, added once per browser.
  useEffect(() => {
    void seedDemo();
  }, []);

  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    // Without this the browser would open the dropped file and leave Studia.
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const end = () => {
      depth = 0;
      setDragging(false);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", end);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", end);
    };
  }, []);

  // Dropped files are read (text, photos and PDFs) and kept as course files, so the buddy
  // can use what's in them. A message waits for its attachments to be read before it goes.
  const reading = useRef(new Map<string, Promise<StudyFile | undefined>>());
  const readFiles = (files: FileList | File[]) => {
    const list = Array.from(files);
    const done = addStudyFiles(list, null, updateStored);
    list.forEach((f, i) => reading.current.set(f.name, done.then((r) => r[i]).catch(() => undefined)));
    return done;
  };
  const attachDropped = (files: FileList) => {
    const list = Array.from(files);
    setPending((p) => [...p, ...list.map((f) => f.name).filter((n) => !p.includes(n))]);
    void readFiles(list);
  };
  /** During a call: the files show up in the chat, and the buddy says it got them. */
  const voiceDropped = (files: FileList) => {
    const list = Array.from(files);
    if (!list.length) return;
    const names = list.map((f) => f.name);
    const content = names.length > 1 ? `Here are ${names.length} files.` : "Here's a file.";
    const chatId = ensureChat(titleFrom(names[0]));
    const msg: Message = { id: newId(), role: "user", content, attachments: names, voice: "done" };
    setChats((all) => {
      const chat = all.find((c) => c.id === chatId);
      if (!chat) return [{ id: chatId, title: titleFrom(names[0]), updatedAt: Date.now(), messages: [msg] }, ...all];
      return [{ ...chat, updatedAt: Date.now(), messages: [...chat.messages, msg] }, ...all.filter((c) => c.id !== chatId)];
    });
    const read = readFiles(list).then((r) => r.map((f) => ({ name: f.name, text: f.text, problem: f.problem })));
    voiceAgent.filesDropped?.(names, read);
  };
  const noteDropped = (files: FileList) => {
    if (!files[0]) return;
    setNotesFile(files[0]);
    setNotesOpen(true);
  };
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "collapsed");

  const toggleSidebar = () =>
    setCollapsed((c) => {
      localStorage.setItem(SIDEBAR_KEY, c ? "open" : "collapsed");
      return !c;
    });

  // ⌘B / Ctrl+B toggles the sidebar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      } else if (e.key.toLowerCase() === "k") {
        // ⌘K / Ctrl+K opens search (chats and study notes).
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const stream = useRef<AbortController | null>(null);

  const active = chats.find((c) => c.id === activeId) ?? null;
  const messages = active?.messages ?? [];
  const started = messages.length > 0;

  // Voice mode writes into the open chat: one conversation, typed or spoken.
  const activeRef = useRef(activeId);
  const chatsRef = useRef(chats);
  useEffect(() => {
    activeRef.current = activeId;
    chatsRef.current = chats;
  });
  const voiceHistory = useCallback(() => {
    const chat = chatsRef.current.find((c) => c.id === activeRef.current);
    return (chat?.messages ?? [])
      .filter((m) => m.content.trim())
      .map((m) => ({ role: m.role, content: m.content }));
  }, []);
  const onVoiceLine = useCallback((line: VoiceLine) => {
    const msg: Message = {
      id: line.id,
      role: line.role === "user" ? "user" : "assistant",
      content: line.text,
      voice: line.final ? "done" : "live",
    };
    // The ref is set at once, so the next words of the same line reuse the new chat.
    let id = activeRef.current;
    if (!id) {
      id = newId();
      activeRef.current = id;
      setActiveId(id);
    }
    const chatId = id;
    setChats((all) => {
      const chat = all.find((c) => c.id === chatId);
      if (!chat) return [{ id: chatId, title: titleFrom(line.text), updatedAt: Date.now(), messages: [msg] }, ...all];
      const has = chat.messages.some((m) => m.id === msg.id);
      const next = {
        ...chat,
        // A chat opened by voice is named after its first line, once it's complete.
        title: chat.messages[0]?.id === msg.id ? titleFrom(line.text) : chat.title,
        updatedAt: Date.now(),
        messages: has ? chat.messages.map((m) => (m.id === msg.id ? msg : m)) : [...chat.messages, msg],
      };
      return [next, ...all.filter((c) => c.id !== chatId)];
    });
  }, []);

  // Save at most a few times a second: replies stream in many small pieces.
  useEffect(() => {
    const t = setTimeout(() => saveChats(chats), busy ? 600 : 0);
    return () => clearTimeout(t);
  }, [chats, busy]);
  // Stop a running reply if the page goes away.
  useEffect(
    () => () => {
      stream.current?.abort();
    },
    [],
  );

  function stopStream() {
    stream.current?.abort();
    stream.current = null;
    setBusy(false);
  }

  const patchChat = (id: string, fn: (c: Chat) => Chat) =>
    setChats((all) => all.map((c) => (c.id === id ? fn(c) : c)));

  /**
   * Sends a message and streams the buddy's reply. Resolves with the reply's text.
   * `quiet`: the question isn't shown in the chat (the voice agent asked it for the student).
   */
  const send = (text: string, attachments: string[] = [], opts: { quiet?: boolean } = {}): Promise<string> => {
    if (busy) return Promise.resolve("");
    const content = text.trim() || (attachments.length ? "Here are my files." : "");
    if (!content) return Promise.resolve("");

    const userMsg: Message = { id: newId(), role: "user", content, attachments };
    const reply: Message = { id: newId(), role: "assistant", content: "" };
    const shown = opts.quiet ? [reply] : [userMsg, reply];
    let id = activeId;
    if (!id || !active) {
      id = newId();
      const chat: Chat = { id, title: titleFrom(content), updatedAt: Date.now(), messages: shown };
      setChats((all) => [chat, ...all]);
      setActiveId(id);
      activeRef.current = id;
    } else {
      patchChat(id, (c) => ({ ...c, updatedAt: Date.now(), messages: [...c.messages, ...shown] }));
      setChats((all) => [all.find((c) => c.id === id)!, ...all.filter((c) => c.id !== id)]);
    }

    // Stream the reply from Claude, appending text as it arrives.
    const chatId = id;
    const history = [...(active && id === activeId ? active.messages : []), userMsg]
      // Widgets go back to Claude as text, so it knows what it showed.
      .map(({ role, content, attachments, widgets, notes }) => ({
        role,
        attachments,
        content: [
          content,
          ...(widgets ?? []).map((w) => `[Shown as an interactive ${w.app}]\n${resultToMarkdown(w)}`),
          ...(notes ?? []).map((n) => `[${n}]`),
        ]
          .filter((x) => x.trim())
          .join("\n\n"),
      }))
      .filter((m) => m.content.trim());
    const patchReply = (fn: (m: Message) => Message) =>
      patchChat(chatId, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === reply.id ? fn(m) : m)) }));
    const setReply = (fn: (text: string) => string) => patchReply((m) => ({ ...m, content: fn(m.content) }));

    const controller = new AbortController();
    stream.current = controller;
    setBusy(true);
    let answer = "";
    return (async () => {
      try {
        // Attached files still being read: wait for them (up to two minutes).
        const waits = attachments.map((n) => reading.current.get(n)).filter(Boolean);
        if (waits.length) {
          patchReply((m) => ({ ...m, status: waits.length > 1 ? "Reading your files…" : "Reading your file…" }));
          await Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 120_000))]);
          if (controller.signal.aborted) return answer;
          patchReply((m) => ({ ...m, status: null }));
        }
        const knowledge = studyContext(loadKnowledge());
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            buddy: { name: buddy.name, personality: buddy.personality, description: buddy.description },
            messages: history,
            knowledge,
            focus: focusSnapshot(),
            now: new Date().toLocaleString(undefined, {
              weekday: "long",
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
            }),
          }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const err = (await res.json().catch(() => null)) as { error?: string } | null;
          setReply(() => `⚠️ ${err?.error ?? "Something went wrong. Try again."}`);
          return "";
        }
        // One JSON event per line: text, "building a widget", or a finished widget.
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        const handle = (line: string) => {
          if (!line.trim()) return;
          const e = JSON.parse(line) as ChatEvent;
          if (e.t === "text") {
            answer += e.v;
            setReply((t) => t + e.v);
          }
          else if (e.t === "status") patchReply((m) => ({ ...m, status: e.v }));
          else if (e.t === "sources") patchReply((m) => ({ ...m, sources: e.items }));
          else if (e.t === "building") patchReply((m) => ({ ...m, building: e.app }));
          else if (e.t === "action") {
            runFocusAction(e.action);
            patchReply((m) => ({ ...m, notes: [...(m.notes ?? []), e.note] }));
          } else patchReply((m) => ({ ...m, building: null, widgets: [...(m.widgets ?? []), e.result] }));
        };
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          lines.forEach(handle);
        }
        handle(buffer);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setReply((t) => t || "⚠️ Couldn't reach the server. Is the dev server running?");
        }
      } finally {
        patchReply((m) => (m.building || m.status ? { ...m, building: null, status: null } : m));
        if (stream.current === controller) {
          stream.current = null;
          setBusy(false);
        }
      }
      return answer;
    })();
  };

  // What the voice agent can do in the page. Refreshed every render, so it always sees the latest state.
  const ensureChat = (title: string) => {
    let id = activeRef.current;
    if (!id) {
      id = newId();
      activeRef.current = id;
      setActiveId(id);
      const chatId = id;
      setChats((all) =>
        all.some((c) => c.id === chatId) ? all : [{ id: chatId, title, updatedAt: Date.now(), messages: [] }, ...all],
      );
    }
    return id;
  };
  useEffect(() => {
    hostRef.current = {
      buddy,
      post: (m) => {
        const chatId = ensureChat(titleFrom(m.content || "Voice session"));
        const msg: Message = { ...m, id: newId(), role: "assistant" };
        setChats((all) => {
          const chat = all.find((c) => c.id === chatId);
          if (!chat) return [{ id: chatId, title: titleFrom(m.content || "Voice session"), updatedAt: Date.now(), messages: [msg] }, ...all];
          return [{ ...chat, updatedAt: Date.now(), messages: [...chat.messages, msg] }, ...all.filter((c) => c.id !== chatId)];
        });
        return msg.id;
      },
      patch: (id, fn) =>
        setChats((all) => all.map((c) => (c.messages.some((m) => m.id === id) ? { ...c, messages: c.messages.map((m) => (m.id === id ? fn(m) : m)) } : c))),
      ask: (question) => send(question, [], { quiet: true }),
      open: (panel: Panel) => {
        if (panel === "notes") setNotesOpen(true);
        else if (panel === "calendar") {
          setCalendarFirst(true);
          setBuddyOpen(true);
        } else if (panel === "study_apps") setAppsOpen(true);
        else if (panel === "timer") setFocusOpen(true);
        else setSearchOpen(true);
      },
    };
  });

  const newChat = () => {
    stopStream();
    setActiveId(null);
    setDrawer(false);
  };

  const openChat = (id: string) => {
    stopStream();
    setActiveId(id);
    setDrawer(false);
  };

  const deleteChat = (id: string) => {
    if (id === activeId) newChat();
    setChats((all) => all.filter((c) => c.id !== id));
  };

  const openBuddy = () => {
    setDrawer(false);
    setBuddyOpen(true);
  };
  const updateBuddy = (patch: Partial<Buddy>) => {
    saveBuddy({ ...buddy, ...patch });
    window.dispatchEvent(new Event("studia:buddy"));
  };

  const sidebarProps = {
    buddy,
    chats,
    activeId,
    onNew: newChat,
    onOpen: openChat,
    onDelete: deleteChat,
    onBuddy: openBuddy,
    onNotes: () => {
      setDrawer(false);
      setNotesOpen(true);
    },
    onSearch: () => {
      setDrawer(false);
      setSearchOpen(true);
    },
    onApps: () => {
      setDrawer(false);
      setAppsOpen(true);
    },
    onFocus: () => {
      setDrawer(false);
      setFocusOpen(true);
    },
  };

  return (
    <div className="relative flex h-dvh overflow-hidden">
      <StudiaBackground color={buddy.background} hidden={started} />
      <BuddyModal
        open={buddyOpen}
        onOpenChange={(o) => {
          setBuddyOpen(o);
          if (!o) setCalendarFirst(false);
        }}
        buddy={buddy}
        chatCount={chats.length}
        onUpdate={updateBuddy}
        startOnCalendar={calendarFirst}
      />
      <NotesModal
        // A new key per dropped file so the modal opens fresh on it.
        key={notesFile ? `${notesFile.name}-${notesFile.lastModified}` : (notesNote ?? "notes")}
        open={notesOpen}
        onOpenChange={(o) => {
          setNotesOpen(o);
          if (!o) {
            setNotesFile(null);
            setNotesNote(null);
          }
        }}
        initialFile={notesFile}
        initialNoteId={notesNote}
      />
      <FocusWatcher />
      <FocusModal open={focusOpen} onClose={() => setFocusOpen(false)} color={buddy.background} />
      <StudyApps open={appsOpen} onClose={() => setAppsOpen(false)} buddy={buddy} />
      <SearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        chats={chats}
        onOpenChat={(id) => {
          setSearchOpen(false);
          openChat(id);
        }}
        onOpenNote={(id) => {
          setSearchOpen(false);
          setNotesNote(id);
          setNotesOpen(true);
        }}
      />
      <DropOverlay
        show={dragging && !notesOpen && !buddyOpen && !searchOpen && !appsOpen && !focusOpen}
        buddyName={buddy.name}
        voice={voiceOpen}
        onVoice={voiceDropped}
        onAttach={attachDropped}
        onNote={noteDropped}
      />

      {/* Desktop sidebar */}
      <motion.aside
        initial={{ opacity: 0, x: -16, width: collapsed ? RAIL_W : SIDEBAR_W }}
        animate={{ opacity: 1, x: 0, width: collapsed ? RAIL_W : SIDEBAR_W }}
        transition={{ type: "spring", stiffness: 260, damping: 32 }}
        className="hidden shrink-0 p-3 lg:block"
      >
        <Sidebar {...sidebarProps} collapsed={collapsed} onToggle={toggleSidebar} />
      </motion.aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {drawer && (
          <>
            <motion.div
              className="fixed inset-0 z-30 bg-black/50 backdrop-blur-sm lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawer(false)}
            />
            <motion.aside
              className="fixed inset-y-0 left-0 z-40 w-[85%] max-w-xs p-3 lg:hidden"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 34 }}
            >
              <Sidebar {...sidebarProps} collapsed={false} onToggle={() => setDrawer(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main className="relative flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <div className="flex items-center gap-3 px-4 pt-4 lg:hidden">
          <button
            type="button"
            onClick={() => setDrawer(true)}
            aria-label="Open chats"
            className="flex size-10 items-center justify-center rounded-xl border border-white/10 bg-black/30 backdrop-blur-md"
          >
            <Menu className="size-5" />
          </button>
          <span className="truncate font-semibold">{buddy.name}</span>
          <button
            type="button"
            onClick={newChat}
            aria-label="New chat"
            className="ml-auto flex size-10 items-center justify-center rounded-xl border border-white/10 bg-black/30 backdrop-blur-md"
          >
            <Plus className="size-5" />
          </button>
        </div>

        <LayoutGroup>
          {/* Conversation */}
          <AnimatePresence mode="popLayout">
            {started && (
              <motion.div
                key={active!.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4 }}
                className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]"
              >
                <Conversation buddy={buddy} messages={messages} busy={busy} onOpenFocus={openFocus} />
              </motion.div>
            )}
          </AnimatePresence>

          <motion.div
            layout
            transition={{ type: "spring", stiffness: 200, damping: 30 }}
            className={cn(
              "flex w-full flex-col items-center px-4",
              started ? "pb-4 pt-2" : "flex-1 justify-center pb-10",
            )}
          >
            <AnimatePresence mode="popLayout">
              {!started && <Hero key="hero" buddy={buddy} />}
            </AnimatePresence>

            <motion.div
              layout
              transition={{ type: "spring", stiffness: 200, damping: 30 }}
              className="studia-prompt flex w-full max-w-2xl flex-col items-center"
            >
              <AnimatePresence initial={false}>
                {pending.length > 0 && (
                  <motion.div
                    key="pending"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="w-full overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 pb-2">
                      {pending.map((name) => (
                        <motion.span
                          key={name}
                          layout
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 py-1 pl-2 pr-1 text-xs backdrop-blur-md"
                        >
                          <Paperclip className="size-3" />
                          <span className="max-w-44 truncate">{name}</span>
                          <button
                            type="button"
                            onClick={() => setPending((p) => p.filter((n) => n !== name))}
                            aria-label={`Remove ${name}`}
                            className="rounded p-0.5 text-muted-foreground hover:bg-white/10 hover:text-foreground"
                          >
                            <X className="size-3" />
                          </button>
                        </motion.span>
                      ))}
                      <span className="text-[11px] text-muted-foreground">
                        Write a message to send with them
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              <PromptBar
                placeholder={`Ask ${buddy.name} anything…`}
                sources={SOURCES}
                commands={COMMANDS}
                models={[]}
                efforts={EFFORTS}
                defaultEffort="Max"
                busy={busy}
                onSend={(text, { attachments }) => {
                  send(text, [...pending, ...attachments]);
                  setPending([]);
                }}
                onStop={stopStream}
                onAttach={pickFiles}
                onVoice={() => setVoiceOpen(true)}
                voiceLabel={`Talk to ${buddy.name}`}
                background="rgba(14, 14, 16, 0.72)"
                menuBackground="#141416"
                sparkColor={buddy.background}
                width={672}
                radius={24}
                maxRows={6}
              />
            </motion.div>

            <AnimatePresence mode="popLayout">
              {!started && <Suggestions key="suggestions" onPick={(p) => send(p)} />}
            </AnimatePresence>

            <motion.p layout className="mt-3 text-center text-[11px] text-muted-foreground/70">
              {buddy.name} can make mistakes. Check important facts.
            </motion.p>
          </motion.div>
        </LayoutGroup>
      </main>

      <VoicePanel
        open={voiceOpen}
        onClose={closeVoice}
        buddy={buddy}
        agent={voiceAgent}
        history={voiceHistory}
        onLine={onVoiceLine}
      />
    </div>
  );
}

/* ---------- Drag and drop from the desktop ---------- */

function DropOverlay({
  show,
  buddyName,
  voice,
  onVoice,
  onAttach,
  onNote,
}: {
  show: boolean;
  buddyName: string;
  /** Voice mode is open: one zone, straight to the buddy. */
  voice: boolean;
  onVoice: (files: FileList) => void;
  onAttach: (files: FileList) => void;
  onNote: (files: FileList) => void;
}) {
  const [hover, setHover] = useState<"attach" | "note" | "voice" | null>(null);
  const zones = voice
    ? [
        {
          id: "voice" as const,
          icon: AudioLines,
          title: `Drop files for ${buddyName || "your buddy"}`,
          text: `${buddyName || "Your buddy"} reads them, then you can ask about them out loud: a summary, a quiz, anything.`,
          onDrop: onVoice,
        },
      ]
    : [
    {
      id: "attach" as const,
      icon: Paperclip,
      title: "Attach to message",
      text: `Send it to ${buddyName} with your next message`,
      onDrop: onAttach,
    },
    {
      id: "note" as const,
      icon: NotebookText,
      title: "Save to study notes",
      text: "Convert it to text and keep it in a subject",
      onDrop: onNote,
    },
  ];
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          // Dropping outside both zones attaches, the common case.
          onDrop={(e) => {
            e.preventDefault();
            if ((e.target as HTMLElement).closest("[data-zone]")) return; // a zone handled it
            if (e.dataTransfer.files.length) (voice ? onVoice : onAttach)(e.dataTransfer.files);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.96, y: 8 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.96, y: 8 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className={cn("grid w-full gap-4", voice ? "max-w-md" : "max-w-3xl sm:grid-cols-2")}
          >
            {zones.map((z) => (
              <div
                key={z.id}
                data-zone
                onDragOver={(e) => {
                  e.preventDefault();
                  setHover(z.id);
                }}
                onDragLeave={() => setHover((h) => (h === z.id ? null : h))}
                onDrop={(e) => {
                  e.preventDefault();
                  setHover(null);
                  if (e.dataTransfer.files.length) z.onDrop(e.dataTransfer.files);
                }}
                className={cn(
                  "flex h-64 flex-col items-center justify-center gap-4 rounded-3xl border-2 border-dashed p-6 text-center transition-all duration-200",
                  hover === z.id
                    ? "scale-[1.02] border-white/70 bg-white/[0.1]"
                    : "border-white/20 bg-white/[0.03]",
                )}
              >
                <motion.div
                  animate={hover === z.id ? { y: -6, scale: 1.08 } : { y: 0, scale: 1 }}
                  transition={{ type: "spring", stiffness: 400, damping: 22 }}
                  className="pointer-events-none flex size-14 items-center justify-center rounded-2xl bg-white/10"
                >
                  <z.icon className="size-6" />
                </motion.div>
                <div className="pointer-events-none">
                  <p className="text-lg font-semibold">{z.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{z.text}</p>
                </div>
              </div>
            ))}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------- Empty state ---------- */

function Hero({ buddy }: { buddy: Buddy }) {
  const personality = findPersonality(buddy.personality);
  return (
    <motion.div
      variants={{ show: { transition: { staggerChildren: 0.1 } } }}
      initial="hidden"
      animate="show"
      exit="exit"
      className="mb-8 flex flex-col items-center text-center"
    >
      <motion.div variants={fadeUp} className="mb-5">
        <Avatar
          avatar={buddy.avatar}
          {...avatarColorProps(buddy.avatar, buddy.background)}
          size={64}
          shape="squircle"
          motion="always"
          interactive
        />
      </motion.div>
      <motion.h1 variants={fadeUp} className="text-4xl font-semibold tracking-tight sm:text-5xl">
        Ask {buddy.name}
      </motion.h1>
      <motion.p variants={fadeUp} className="mt-3 max-w-md text-sm text-muted-foreground sm:text-base">
        Your {personality?.label.toLowerCase() ?? "study buddy"}. Quizzes, flashcards, mind maps and study
        plans, from your own notes.
      </motion.p>
    </motion.div>
  );
}

function Suggestions({ onPick }: { onPick: (prompt: string) => void }) {
  // A new random order each time the empty chat screen shows.
  const [items] = useState(() => shuffle(SUGGESTIONS));
  const pill = (sug: (typeof SUGGESTIONS)[number], key: string, hidden = false) => (
    <button
      key={key}
      type="button"
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
      onClick={() => onPick(sug.prompt)}
      className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1.5 text-xs text-muted-foreground backdrop-blur-md transition-colors hover:bg-white/[0.12] hover:text-foreground"
    >
      <sug.icon className="size-3.5" />
      {sug.title}
    </button>
  );
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.6, delay: 0.3, ease: EASE } }}
      exit={{ opacity: 0, y: -6, filter: "blur(6px)", transition: { duration: 0.25 } }}
      className="marquee mt-4 w-full max-w-2xl overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]"
    >
      {/* Two copies side by side; sliding by one copy's width loops seamlessly. */}
      <div className="marquee-track flex w-max gap-2 py-1">
        {items.map((sug) => pill(sug, sug.title))}
        {items.map((sug) => pill(sug, `${sug.title}-copy`, true))}
      </div>
    </motion.div>
  );
}

/** One message. Memoized: while a reply streams, only that message re-renders. */
const MessageRow = memo(function MessageRow({
  m,
  buddy,
  streaming,
  liveNotes,
  onOpenFocus,
}: {
  m: Message;
  buddy: Buddy;
  streaming: boolean;
  /** This message holds the latest timer action: its chip shows the live countdown. */
  liveNotes: boolean;
  onOpenFocus: () => void;
}) {
  return m.role === "user" ? (
    <motion.div
      key={m.id}
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.4, ease: EASE }}
      className="ml-auto flex max-w-[85%] flex-col items-end gap-1.5"
    >
      {m.attachments && m.attachments.length > 0 && (
        <div className="flex flex-wrap justify-end gap-1.5">
          {m.attachments.map((a) => (
            <span
              key={a}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs backdrop-blur-md"
            >
              <Paperclip className="size-3" /> {a}
            </span>
          ))}
        </div>
      )}
      {m.voice && <VoiceTag />}
      <div className="whitespace-pre-wrap text-right text-[15px] leading-relaxed text-foreground">
        {m.content}
        {m.voice === "live" && <span className="studia-caret" />}
      </div>
    </motion.div>
  ) : (
    <motion.div
      key={m.id}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: EASE, delay: 0.1 }}
      className="flex w-full gap-3"
    >
      <div className="mt-0.5 shrink-0">
        <Avatar
          avatar={buddy.avatar}
          {...avatarColorProps(buddy.avatar, buddy.background)}
          size={30}
          shape="squircle"
          motion="off"
        />
      </div>
      <div className="min-w-0 flex-1 space-y-4">
        <p className="-mb-1 flex items-center gap-2 text-xs font-medium text-muted-foreground">
          {buddy.name}
          {m.voice && <VoiceTag />}
        </p>
        {m.content ? (
          <div className="max-w-[92%]">
            <Markdown text={m.content} />
            {(m.voice === "live" || (streaming && !m.voice)) && !m.building && !m.widgets?.length && !m.notes?.length && (
              <span className="studia-caret" />
            )}
          </div>
        ) : (
          !m.building && !m.status && !m.widgets?.length && !m.notes?.length && <Thinking />
        )}
        <AnimatePresence>{m.status && <WebStatus key="status" text={m.status} />}</AnimatePresence>
        {m.sources && m.sources.length > 0 && <Sources items={m.sources} />}
        {m.originals && m.originals.length > 0 && <Originals items={m.originals} />}
        {m.widgets?.map((w, i) => (
          <ChatWidget key={i} result={w} />
        ))}
        <AnimatePresence>
          {m.building && <WidgetBuilding key="building" app={m.building} buddy={buddy} />}
        </AnimatePresence>
        {m.notes?.map((n, i) => (
          <ActionChip key={i} text={n} live={liveNotes && i === m.notes!.length - 1} onOpen={onOpenFocus} />
        ))}
      </div>
    </motion.div>
  );
});

/** The buddy is searching the web or reading a page. */
function WebStatus({ text }: { text: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.3, ease: EASE }}
      className="glass-card flex w-fit max-w-full items-center gap-2 rounded-full px-3.5 py-2 text-xs"
    >
      {/^(Searching|Reading)\b/.test(text) ? (
        <Globe className="size-3.5 shrink-0 animate-[spin_3s_linear_infinite]" />
      ) : (
        <Loader2 className="size-3.5 shrink-0 animate-spin" />
      )}
      <motion.span
        key={text}
        initial={{ opacity: 0, filter: "blur(4px)" }}
        animate={{ opacity: 1, filter: "blur(0px)" }}
        className="studia-shimmer min-w-0 truncate"
      >
        {text}
      </motion.span>
    </motion.div>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** The pages an answer is based on, as links. */
function Sources({ items }: { items: Source[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((s, i) => (
        <motion.a
          key={s.url}
          href={s.url}
          target="_blank"
          rel="noopener noreferrer"
          title={s.title}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: EASE, delay: i * 0.04 }}
          className="glass-card flex max-w-60 items-center gap-1.5 rounded-full py-1 pr-3 pl-1.5 text-xs text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground"
        >
          <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-white/10 text-[9px] font-semibold text-foreground uppercase">
            {hostOf(s.url)[0]}
          </span>
          <span className="truncate">{s.title || hostOf(s.url)}</span>
        </motion.a>
      ))}
    </div>
  );
}

/** A timer action the buddy took. Opens the timer; the latest one shows the time left. */
function ActionChip({ text, live, onOpen }: { text: string; live: boolean; onOpen: () => void }) {
  const s = useFocusState();
  const running = isRunning(s);
  const now = useNow(live && running);
  const started = running || s.remaining < totalOf(s);
  return (
    <motion.button
      type="button"
      onClick={onOpen}
      initial={{ opacity: 0, y: 6, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.97 }}
      transition={{ duration: 0.35, ease: EASE }}
      title="Open the timer"
      className="glass-card group flex w-fit max-w-full cursor-pointer items-center gap-2 rounded-full px-3.5 py-2 text-left text-xs transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
    >
      <Timer className="size-3.5 shrink-0" />
      <span className="min-w-0 truncate">{text}</span>
      {live && started && (
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2 py-0.5 font-medium tabular-nums">
          <span className={cn("size-1.5 rounded-full", running ? "animate-pulse bg-emerald-400" : "bg-muted-foreground")} />
          {formatClock(remainingOf(s, now))}
          {!running && <span className="font-normal text-muted-foreground">paused</span>}
        </span>
      )}
      <ChevronRight className="size-3.5 shrink-0 opacity-40 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" />
    </motion.button>
  );
}

/* ---------- Conversation ---------- */

function Conversation({
  buddy,
  messages,
  busy,
  onOpenFocus,
}: {
  buddy: Buddy;
  messages: Message[];
  busy: boolean;
  onOpenFocus: () => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  const last = messages[messages.length - 1];
  const lastAction = messages.findLast((m) => m.notes?.length)?.id;

  // Smooth scroll for a new message; instant while a reply streams, so it doesn't fight itself.
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);
  useEffect(() => {
    if (busy) end.current?.scrollIntoView({ block: "end" });
  }, [busy, last?.content, last?.widgets?.length, last?.building]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8">
      {messages.map((m) => (
        <MessageRow
          key={m.id}
          m={m}
          buddy={buddy}
          streaming={busy && m.id === last?.id}
          liveNotes={m.id === lastAction}
          onOpenFocus={onOpenFocus}
        />
      ))}
      <div ref={end} />
    </div>
  );
}

function Thinking() {
  return (
    <span className="inline-flex gap-1 py-2" aria-label="Thinking">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-white/60"
          animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </span>
  );
}

/* ---------- Sidebar ---------- */

function Sidebar({
  buddy,
  chats,
  activeId,
  collapsed,
  onToggle,
  onBuddy,
  onNotes,
  onSearch,
  onApps,
  onFocus,
  onNew,
  onOpen,
  onDelete,
}: {
  buddy: Buddy;
  chats: Chat[];
  activeId: string | null;
  collapsed: boolean;
  onToggle: () => void;
  onBuddy: () => void;
  onNotes: () => void;
  onSearch: () => void;
  onApps: () => void;
  onFocus: () => void;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const personality = findPersonality(buddy.personality);
  const groups = useMemo(() => {
    const out: { label: string; items: Chat[] }[] = [];
    for (const c of chats) {
      const label = dayLabel(c.updatedAt);
      const g = out.find((x) => x.label === label);
      if (g) g.items.push(c);
      else out.push({ label, items: [c] });
    }
    return out;
  }, [chats]);

  // The avatar opens the buddy panel (profile, knowledge, course planning).
  const avatar = (size: number) => (
    <motion.button
      type="button"
      onClick={onBuddy}
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.94 }}
      aria-label={`Open ${buddy.name}`}
      title={buddy.name}
      className="shrink-0 rounded-[28%]"
    >
      <Avatar
        avatar={buddy.avatar}
        {...avatarColorProps(buddy.avatar, buddy.background)}
        size={size}
        shape="squircle"
        motion="hover"
      />
    </motion.button>
  );

  return (
    <Glass radius={24} height="100%" frost={0.45} className="glass-sidebar">
      <AnimatePresence mode="wait" initial={false}>
        {collapsed ? (
          /* ---- Rail ---- */
          <motion.div
            key="rail"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex h-full flex-col items-center gap-2 py-3"
          >
            <div className="mb-1">{avatar(40)}</div>
            <RailButton label="Expand sidebar (⌘B)" onClick={onToggle}>
              <PanelLeftOpen className="size-[18px]" />
            </RailButton>
            <RailButton label="New chat" onClick={onNew} strong>
              <Plus className="size-[18px]" />
            </RailButton>
            <RailButton label="Search (⌘K)" onClick={onSearch}>
              <Search className="size-[18px]" />
            </RailButton>
            <RailButton label="My study notes" onClick={onNotes}>
              <NotebookText className="size-[18px]" />
            </RailButton>
            <RailButton label="Study apps" onClick={onApps}>
              <LayoutGrid className="size-[18px]" />
            </RailButton>
            <div className="flex-1" />
            <SidebarFocus collapsed onOpen={onFocus} color={buddy.background} />
          </motion.div>
        ) : (
          /* ---- Full sidebar ---- */
          <motion.div
            key="full"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: 0.12, duration: 0.2 } }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            className="flex h-full min-w-0 flex-col p-3"
          >
            {/* Buddy + collapse */}
            <div className="flex items-center gap-3 rounded-2xl p-2">
              {avatar(44)}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{buddy.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {personality?.label ?? "Study buddy"}
                </p>
              </div>
              <RailButton label="Collapse sidebar (⌘B)" onClick={onToggle} small>
                <PanelLeftClose className="size-4" />
              </RailButton>
            </div>

            <SideButton onClick={onNew} className="mt-3">
              <Plus className="size-4" /> New chat
            </SideButton>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onSearch}
              className="mt-1.5 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
            >
              <Search className="size-4" /> Search
              <kbd className="ml-auto rounded-md bg-white/[0.07] px-1.5 py-0.5 font-sans text-[10px] text-muted-foreground">
                ⌘K
              </kbd>
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onNotes}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
            >
              <NotebookText className="size-4" /> My study notes
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onApps}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
            >
              <LayoutGrid className="size-4" /> Study apps
            </motion.button>

            {/* History */}
            <div className="mt-5 min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]">
              {chats.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 pt-10 text-center text-xs text-muted-foreground">
                  <BookOpenText className="size-5 opacity-60" />
                  Your chats with {buddy.name} will show up here.
                </div>
              ) : (
                <LayoutGroup>
                  {groups.map((g) => (
                    <div key={g.label} className="mb-4">
                      <p className="mb-1.5 whitespace-nowrap px-2 text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground/70">
                        {g.label}
                      </p>
                      <AnimatePresence initial={false}>
                        {g.items.map((c) => (
                          <motion.div
                            key={c.id}
                            layout
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -8, height: 0 }}
                            className="group relative"
                          >
                            {c.id === activeId && (
                              <motion.span
                                layoutId="active-chat"
                                className="absolute inset-0 rounded-xl bg-white/10"
                                transition={{ type: "spring", stiffness: 400, damping: 34 }}
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => onOpen(c.id)}
                              className={cn(
                                "relative w-full truncate rounded-xl py-2 pl-3 pr-9 text-left text-sm transition-colors",
                                c.id === activeId
                                  ? "text-foreground"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {c.title}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDelete(c.id)}
                              aria-label={`Delete "${c.title}"`}
                              className="absolute right-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-white/10 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  ))}
                </LayoutGroup>
              )}
            </div>
            <SidebarFocus collapsed={false} onOpen={onFocus} color={buddy.background} />
          </motion.div>
        )}
      </AnimatePresence>
    </Glass>
  );
}

function RailButton({
  children,
  label,
  onClick,
  strong = false,
  small = false,
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
  strong?: boolean;
  small?: boolean;
}) {
  return (
    <motion.button
      type="button"
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.94 }}
      onClick={onClick}
      title={label}
      aria-label={label}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-xl transition-colors",
        small ? "size-8" : "size-10",
        strong
          ? "bg-white/10 hover:bg-white/15"
          : "text-muted-foreground hover:bg-white/10 hover:text-foreground",
      )}
    >
      {children}
    </motion.button>
  );
}

function SideButton({
  children,
  onClick,
  className,
}: {
  children: ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <motion.button
      type="button"
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className={cn(
        "flex items-center justify-center gap-2 rounded-xl bg-white/10 px-3 py-2.5 text-sm font-medium transition-colors hover:bg-white/15",
        className,
      )}
    >
      {children}
    </motion.button>
  );
}

/** Marks a message that was said out loud in voice mode. */
function VoiceTag() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
      <AudioLines className="size-3" /> Voice
    </span>
  );
}

/** Photos and PDFs of the student's notes, loaded from the browser's file store. */
function Originals({ items }: { items: NonNullable<Message["originals"]> }) {
  return (
    <div className="flex flex-wrap gap-3">
      {items.map((o) => (
        <Original key={o.id} item={o} />
      ))}
    </div>
  );
}

function Original({ item }: { item: NonNullable<Message["originals"]>[number] }) {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let made: string | null = null;
    let live = true;
    void getOriginal(item.id).then((blob) => {
      if (!live) return;
      if (!blob) return setMissing(true);
      made = URL.createObjectURL(blob);
      setUrl(made);
    });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [item.id]);

  if (missing)
    return <p className="text-xs text-muted-foreground">The original of “{item.name}” isn&rsquo;t on this device anymore.</p>;
  if (!url) return <div className="glass-card h-40 w-56 animate-pulse rounded-2xl" />;
  if (item.type.startsWith("image/"))
    return (
      <a href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl ring-1 ring-white/10">
        {/* eslint-disable-next-line @next/next/no-img-element -- a local blob URL, not optimizable */}
        <img src={url} alt={item.name} className="max-h-[420px] w-auto max-w-full object-contain" />
      </a>
    );
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="glass-card inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-white/10"
    >
      <FileText className="size-4" /> Open {item.name} (PDF)
    </a>
  );
}

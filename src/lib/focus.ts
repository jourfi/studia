"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/* A Pomodoro timer shared by the sidebar, the focus modal and the AI.
   State lives in localStorage, so it survives reloads and stays in sync across tabs. */

export type FocusMode = "focus" | "short" | "long";

export type FocusState = {
  mode: FocusMode;
  /** When the running timer hits zero (ms since epoch), or null when paused / idle. */
  endsAt: number | null;
  /** Time left while paused (ms). */
  remaining: number;
  /** Minutes per mode. */
  minutes: Record<FocusMode, number>;
  task: string;
  /** Time left in the modes you switched away from, so switching back picks up where you left off. */
  saved: Partial<Record<FocusMode, number>>;
  /** Focus sessions finished today. */
  done: number;
  day: string;
};

export const MODE_LABEL: Record<FocusMode, string> = {
  focus: "Focus",
  short: "Short break",
  long: "Long break",
};

const KEY = "studia.focus";
const EVENT = "studia:focus";
const today = () => new Date().toDateString();

const DEFAULT: FocusState = {
  mode: "focus",
  endsAt: null,
  remaining: 25 * 60_000,
  minutes: { focus: 25, short: 5, long: 15 },
  task: "",
  saved: {},
  done: 0,
  day: today(),
};

let cacheRaw: string | null | undefined;
let cache: FocusState = DEFAULT;

function read(): FocusState {
  const raw = typeof window === "undefined" ? null : localStorage.getItem(KEY);
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    const s = raw ? { ...DEFAULT, ...(JSON.parse(raw) as Partial<FocusState>) } : DEFAULT;
    cache = s.day === today() ? s : { ...s, done: 0, day: today() };
  } catch {
    cache = DEFAULT;
  }
  return cache;
}

function write(next: FocusState) {
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export const getFocus = read;

export function useFocusState() {
  return useSyncExternalStore(subscribe, read, () => DEFAULT);
}

/** Milliseconds left right now. */
export function remainingOf(s: FocusState, now = Date.now()) {
  return s.endsAt ? Math.max(0, s.endsAt - now) : s.remaining;
}

export const isRunning = (s: FocusState) => s.endsAt !== null;
export const totalOf = (s: FocusState) => s.minutes[s.mode] * 60_000;

/** The current time, re-rendering every second while the timer runs. */
export function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export function formatClock(ms: number) {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/* ---------- actions ---------- */

export const focus = {
  start(opts: { mode?: FocusMode; minutes?: number; task?: string } = {}) {
    const s = read();
    const mode = opts.mode ?? s.mode;
    const minutes = opts.minutes
      ? { ...s.minutes, [mode]: Math.min(180, Math.max(1, opts.minutes)) }
      : s.minutes;
    const fresh = mode !== s.mode || !!opts.minutes || s.remaining <= 0;
    const left = fresh ? minutes[mode] * 60_000 : s.remaining;
    write({ ...s, mode, minutes, task: opts.task ?? s.task, endsAt: Date.now() + left, remaining: left });
  },
  pause() {
    const s = read();
    if (!s.endsAt) return;
    write({ ...s, remaining: remainingOf(s), endsAt: null });
  },
  toggle() {
    if (isRunning(read())) focus.pause();
    else focus.start();
  },
  /** Back to the full time of the current mode; keeps running if it was. */
  reset() {
    const s = read();
    write({
      ...s,
      endsAt: s.endsAt ? Date.now() + totalOf(s) : null,
      remaining: totalOf(s),
      saved: { ...s.saved, [s.mode]: undefined },
    });
  },
  /** Stop everything and line up a fresh focus block. */
  stop() {
    const s = read();
    write({ ...s, mode: "focus", endsAt: null, remaining: s.minutes.focus * 60_000, saved: {} });
  },
  /**
   * Switch tabs without losing time: the current block is paused and kept,
   * and the other mode resumes from where it was left (or starts fresh).
   */
  setMode(mode: FocusMode) {
    const s = read();
    if (mode === s.mode) return;
    const left = remainingOf(s);
    const saved = { ...s.saved, [s.mode]: left < totalOf(s) ? left : undefined, [mode]: undefined };
    const resume = s.saved[mode];
    write({ ...s, mode, saved, endsAt: null, remaining: resume && resume > 0 ? resume : s.minutes[mode] * 60_000 });
  },
  setMinutes(mode: FocusMode, minutes: number) {
    const s = read();
    const m = Math.min(180, Math.max(1, Math.round(minutes)));
    const next = { ...s, minutes: { ...s.minutes, [mode]: m } };
    write(mode === s.mode && !s.endsAt ? { ...next, remaining: m * 60_000 } : next);
  },
  setTask(task: string) {
    write({ ...read(), task });
  },
  /** End the current block: a finished focus counts, then the next block is lined up. */
  complete() {
    const s = read();
    const done = s.mode === "focus" ? s.done + 1 : s.done;
    const next: FocusMode = s.mode === "focus" ? (done % 4 === 0 ? "long" : "short") : "focus";
    write({ ...s, done, mode: next, endsAt: null, remaining: s.minutes[next] * 60_000, saved: {} });
  },
  skip() {
    const s = read();
    const next: FocusMode = s.mode === "focus" ? "short" : "focus";
    write({ ...s, mode: next, endsAt: null, remaining: s.minutes[next] * 60_000, saved: {} });
  },
};

/** Run an action the AI asked for. */
export function runFocusAction(a: import("@/lib/focus-tool").FocusAction) {
  const mode = a.mode ?? undefined;
  const minutes = a.minutes ?? undefined;
  const task = a.task ?? undefined;
  if (a.action === "start")
    focus.start({ mode: mode ?? (isRunning(read()) ? undefined : read().mode), minutes, task });
  else if (a.action === "pause") focus.pause();
  else if (a.action === "resume") focus.start({ task });
  else if (a.action === "restart") {
    if (mode && mode !== read().mode) focus.setMode(mode);
    if (minutes) focus.setMinutes(mode ?? read().mode, minutes);
    focus.reset();
    if (!isRunning(read())) focus.start({ task });
  } else focus.stop();
}

/** What the AI sees about the timer. */
export function focusSnapshot(s = read()) {
  const left = remainingOf(s);
  return {
    mode: s.mode,
    status: isRunning(s) ? "running" : left < totalOf(s) ? "paused" : "idle",
    remaining: formatClock(left),
    length_minutes: s.minutes[s.mode],
    task: s.task || null,
    focus_sessions_today: s.done,
  } as const;
}
export type FocusSnapshot = ReturnType<typeof focusSnapshot>;

/** A soft two-note chime, made on the fly (no audio file). */
export function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.type = "sine";
      const t = ctx.currentTime + i * 0.22;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 1);
    });
    setTimeout(() => ctx.close(), 1600);
  } catch {
    /* no audio: fine */
  }
}

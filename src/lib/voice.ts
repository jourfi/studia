/* Voice mode: talk to your buddy out loud.

   The UI (components/chat/voice-panel.tsx) only knows this contract. Lines the agent
   transcribes are written into the open chat, so voice and text are one conversation. To link a real
   voice agent, implement `VoiceAgent` and pass it to <VoicePanel agent={...} />.
   Until then, `demoVoiceAgent` plays a short scripted conversation so every state
   of the UI can be seen. */

import type { Buddy } from "@/lib/buddy";

export type VoiceStatus =
  | "idle" // panel open, no session
  | "connecting"
  | "listening" // the student can talk
  | "thinking" // the buddy is preparing an answer
  | "speaking" // the buddy is talking
  | "error";

/** One line of the live transcript. Sent again with the same id while it grows. */
export type VoiceLine = { id: string; role: "user" | "buddy"; text: string; final: boolean };

export type VoiceEvents = {
  status: (status: VoiceStatus) => void;
  /** Audio level, 0 to 1: the microphone while listening, the buddy's voice while speaking. Call often. */
  level: (level: number) => void;
  transcript: (line: VoiceLine) => void;
  error: (message: string) => void;
  /** What the buddy is doing right now, e.g. "Making a quiz"; null when it's done. Optional. */
  activity?: (label: string | null) => void;
};

export type VoiceContext = {
  buddy: Pick<Buddy, "name" | "personality" | "description">;
  /** The chat so far (typed and spoken), so the voice agent picks up the same conversation. */
  history: { role: "user" | "assistant"; content: string }[];
};

export interface VoiceAgent {
  /** Open the session. Report everything through `events`. */
  connect(events: VoiceEvents, context: VoiceContext): void | Promise<void>;
  /** End the session and release the microphone. */
  disconnect(): void;
  setMuted(muted: boolean): void;
  /** Stop the buddy mid-sentence (the student taps the avatar). Optional. */
  interrupt?(): void;
  /** Files the student dropped during the call: say they arrived, then use them once read. Optional. */
  filesDropped?(names: string[], read: Promise<{ name: string; text?: string; problem?: string }[]>): void;
  /** Shown in the panel, e.g. "Demo". */
  label?: string;
}

/* ---------- demo ---------- */

const SCRIPT: { user: string; buddy: (name: string) => string }[] = [
  {
    user: "Can you quiz me on the cell before my biology exam?",
    buddy: () => "Sure! First one: which organelle produces most of the cell's energy?",
  },
  { user: "The mitochondria?", buddy: () => "Exactly, through cellular respiration. Want a harder one?" },
  {
    user: "Yes, and start a twenty five minute focus session.",
    buddy: (name) => `Done, the timer is running. ${name} is cheering for you, let's go!`,
  },
];

/** Plays a scripted conversation with fake audio levels. No microphone, no network. */
export function demoVoiceAgent(): VoiceAgent {
  let timers: ReturnType<typeof setTimeout>[] = [];
  let ticker: ReturnType<typeof setInterval> | null = null;
  let muted = false;
  let alive = false;

  const later = (ms: number, fn: () => void) => timers.push(setTimeout(() => alive && fn(), ms));
  const stopTicker = () => {
    if (ticker) clearInterval(ticker);
    ticker = null;
  };

  return {
    label: "Demo",
    connect(events, { buddy }) {
      alive = true;
      events.status("connecting");
      let t = 0;
      const wave = (loud: number) => {
        stopTicker();
        ticker = setInterval(() => {
          t += 0.18;
          const v = loud * (0.35 + 0.35 * Math.abs(Math.sin(t * 2.3)) + 0.3 * Math.random());
          events.level(muted && loud < 0.9 ? 0 : v);
        }, 50);
      };
      const type = (id: string, role: VoiceLine["role"], text: string, start: number, msPerWord: number) => {
        const words = text.split(" ");
        words.forEach((_, i) =>
          later(start + i * msPerWord, () =>
            events.transcript({ id, role, text: words.slice(0, i + 1).join(" "), final: i === words.length - 1 }),
          ),
        );
        return start + words.length * msPerWord;
      };

      let at = 1100;
      later(at, () => {
        events.status("listening");
        wave(0.5);
      });
      SCRIPT.forEach((turn, i) => {
        at = type(`u${i}`, "user", turn.user, at + 700, 230);
        later(at + 200, () => {
          stopTicker();
          events.level(0);
          events.status("thinking");
        });
        at += 1600;
        later(at, () => {
          events.status("speaking");
          wave(0.95);
        });
        at = type(`b${i}`, "buddy", turn.buddy(buddy.name), at + 150, 210);
        later(at + 300, () => {
          events.status("listening");
          wave(0.5);
        });
        at += 600;
      });
      later(at + 2500, () => {
        stopTicker();
        events.level(0);
      });
    },
    disconnect() {
      alive = false;
      timers.forEach(clearTimeout);
      timers = [];
      stopTicker();
    },
    setMuted(m) {
      muted = m;
    },
    interrupt() {
      // The demo doesn't stop mid-sentence; a real agent would cut the audio here.
    },
  };
}

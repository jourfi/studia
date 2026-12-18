/* The real voice agent: an ElevenLabs agent (set up by scripts/voice-agent.mjs),
   connected over WebRTC with a token from /api/voice/session.

   It plugs into the voice panel through the `VoiceAgent` contract (lib/voice.ts):
   states, audio levels and transcripts go to the panel and the chat, and the agent's
   tools run here, in the browser, on the student's data (lib/voice-tools.ts). */

import { Conversation, stripAudioTags, type VoiceConversation } from "@elevenlabs/client";
import { styleOf } from "@/lib/buddy";
import { VOICES, type DynamicVariables, type ToolName } from "@/lib/voice-agent/spec";
import { studySummary, voiceTools, type VoiceHost } from "@/lib/voice-tools";
import type { VoiceAgent, VoiceContext, VoiceEvents } from "@/lib/voice";

/** What the panel shows while a tool runs. */
const ACTIVITY: Record<ToolName, string> = {
  get_study_overview: "Checking your studies",
  search_material: "Searching your notes",
  read_material: "Reading your notes",
  show_in_chat: "Writing on your screen",
  show_material: "Opening your note",
  create_study_material: "Starting it up",
  ask_studia: "Looking into it",
  focus_timer: "Setting the timer",
  add_calendar_event: "Updating your calendar",
  save_note: "Saving your note",
  open_panel: "Opening it for you",
};

/** What the buddy said, without the [laughs] and [sighs] its voice performs. */
const clean = (text: string) =>
  stripAudioTags(text)
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.!?…])/g, "$1")
    .trim();

/** The chat so far, as a short brief for the start of the call. */
function historyBrief(history: VoiceContext["history"]) {
  const lines: string[] = [];
  let size = 0;
  for (const m of [...history].reverse().slice(0, 16)) {
    const line = `${m.role === "user" ? "Student" : "You"}: ${m.content.replace(/\s+/g, " ").slice(0, 500)}`;
    if (size + line.length > 5000) break;
    lines.unshift(line);
    size += line.length;
  }
  return lines.length
    ? `This call continues the open Studia chat. The conversation so far (typed and spoken):\n${lines.join("\n")}`
    : null;
}

export function elevenLabsVoiceAgent(host: () => VoiceHost): VoiceAgent {
  let conv: VoiceConversation | null = null;
  let alive = false;
  let ticker: ReturnType<typeof setInterval> | null = null;
  let current: object | null = null; // the call in progress
  // Notes Studia sends as the student (dropped files): never shown as something they said.
  const hidden = new Set<string>();
  let reader: VoiceEvents | null = null; // the current call's events, for "Reading …"

  const stop = () => {
    alive = false;
    if (ticker) clearInterval(ticker);
    ticker = null;
    const c = conv;
    conv = null;
    void c?.endSession().catch(() => {});
  };

  return {
    async connect(events: VoiceEvents, ctx: VoiceContext) {
      stop();
      alive = true;
      const session = {}; // identifies this call: a late callback from an older one is ignored
      current = session;
      reader = events;
      const live = () => alive && current === session;
      events.status("connecting");

      // 1. A token for this call, from Studia's server (the API key never reaches the browser).
      let token: string;
      try {
        const res = await fetch("/api/voice/session", { method: "POST" });
        const body = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
        if (!res.ok || !body.token) throw new Error(body.error ?? "Couldn't start the call.");
        token = body.token;
      } catch (e) {
        if (live()) events.error(e instanceof Error ? e.message : "Couldn't start the call.");
        return;
      }
      if (!live()) return;

      let mode: "listening" | "speaking" = "listening";
      let waiting = false; // the student finished talking: the buddy is thinking
      let busy = 0; // tools running
      const show = () => {
        if (!live()) return;
        events.status(mode === "speaking" ? "speaking" : waiting || busy > 0 ? "thinking" : "listening");
      };

      // 2. The tools, wrapped so the panel shows what's happening.
      const notify = (text: string) => conv?.sendContextualUpdate(text);
      const tools = voiceTools(host, notify);
      const clientTools = Object.fromEntries(
        (Object.keys(tools) as ToolName[]).map((name) => [
          name,
          async (args: Record<string, unknown>) => {
            busy++;
            events.activity?.(ACTIVITY[name]);
            show();
            try {
              return await tools[name](args ?? {});
            } catch (e) {
              return `The tool failed: ${e instanceof Error ? e.message : "unknown error"}`;
            } finally {
              busy--;
              if (busy === 0) events.activity?.(null);
              show();
            }
          },
        ]),
      );

      const b = ctx.buddy;
      const vars: DynamicVariables = {
        buddy_name: b.name || "your buddy",
        buddy_style: styleOf(b),
        today: new Date().toLocaleString("fr-FR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        student_context: studySummary(),
      };
      const voiceId = VOICES[b.personality as keyof typeof VOICES] ?? VOICES.default;

      // Lines of the transcript, keyed so the chat updates one message as it grows.
      let userLine = 0;
      const buddyText = new Map<string, string>();

      // 3. The call.
      try {
        const c = (await Conversation.startSession({
          conversationToken: token,
          connectionType: "webrtc",
          dynamicVariables: vars,
          overrides: { tts: { voiceId } },
          clientTools,
          onConnect: () => {
            if (!live()) return;
            mode = "listening";
            show();
          },
          onDisconnect: (d) => {
            if (current !== session) return;
            if (ticker) clearInterval(ticker);
            ticker = null;
            conv = null;
            if (!alive) return;
            alive = false;
            events.level(0);
            events.activity?.(null);
            if (d.reason === "error") events.error(d.message || "The call dropped.");
            else events.status("idle");
          },
          onError: (message) => {
            if (live()) console.warn("[voice]", message);
          },
          onModeChange: ({ mode: m }) => {
            mode = m;
            if (m === "speaking") waiting = false;
            show();
          },
          // The student's words, live while they speak.
          onIncomingEvent: (e: { type?: string; tentative_user_transcription_event?: { user_transcript: string } }) => {
            if (!live() || e?.type !== "tentative_user_transcript") return;
            const text = e.tentative_user_transcription_event?.user_transcript?.trim();
            if (text && /[\p{L}\p{N}]/u.test(text)) events.transcript({ id: `u${userLine}`, role: "user", text, final: false });
          },
          // The buddy's words, streamed as they're generated.
          onAgentChatResponsePart: (p) => {
            if (!live()) return;
            const id = `b${p.response_id ?? p.event_id}`;
            const text = p.type === "start" ? p.text : (buddyText.get(id) ?? "") + p.text;
            buddyText.set(id, text);
            const said = clean(text);
            if (said) events.transcript({ id, role: "buddy", text: said, final: p.type === "stop" });
          },
          onMessage: (m) => {
            if (!live() || !m.message.trim()) return;
            if (m.role === "user") {
              // Background noise comes through as "...": only lines with words count.
              if (hidden.has(m.message.trim()) || !/[\p{L}\p{N}]/u.test(m.message)) return;
              events.transcript({ id: `u${userLine}`, role: "user", text: m.message.trim(), final: true });
              userLine++;
              waiting = true;
              show();
            } else {
              const id = `b${m.response_id ?? m.event_id}`;
              buddyText.set(id, m.message);
              if (clean(m.message)) events.transcript({ id, role: "buddy", text: clean(m.message), final: true });
            }
          },
          // Interrupted: keep only what was actually said.
          onAgentResponseCorrection: (c) => {
            if (!live()) return;
            for (const [id, text] of buddyText)
              if (text.trim() === c.original_agent_response.trim())
                events.transcript({ id, role: "buddy", text: clean(c.corrected_agent_response), final: true });
          },
        })) as VoiceConversation;
        if (!live()) {
          void c.endSession().catch(() => {});
          return;
        }
        conv = c;

        // What was said before the call, so the buddy carries on the same conversation.
        const brief = historyBrief(ctx.history);
        if (brief) c.sendContextualUpdate(brief);

        // Audio levels for the avatar: the student's voice, or the buddy's.
        ticker = setInterval(() => {
          if (!conv) return;
          events.level(mode === "speaking" ? conv.getOutputVolume() : conv.getInputVolume());
        }, 50);
      } catch (e) {
        if (current === session && alive) {
          alive = false;
          const msg = e instanceof Error ? e.message : String(e);
          events.error(
            /permission|notallowed|denied/i.test(msg)
              ? "Studia needs your microphone. Allow it in the browser's address bar, then try again."
              : `Couldn't connect: ${msg}`,
          );
        }
      }
    },

    disconnect: stop,

    filesDropped(names, read) {
      const c = conv;
      if (!c || !names.length) return;
      const many = names.length > 1;
      const say = (text: string) => {
        hidden.add(text);
        c.sendUserMessage(text);
      };
      // Reading a photo or a PDF takes a few seconds to a minute: the panel shows it.
      const label = many ? `Reading ${names.length} files` : `Reading ${names[0]}`;
      reader?.activity?.(label);
      // The buddy says right away that the files arrived and that it's reading them...
      say(
        `(Note de Studia, pas une phrase de l'élève : l'élève vient de te déposer ${many ? `${names.length} fichiers` : "un fichier"} : ${names.join(", ")}. ` +
          `Studia est en train de ${many ? "les" : "le"} lire, ça prend de quelques secondes à une minute. ` +
          `Dis-lui tout de suite, en une phrase naturelle et expressive, que tu viens de ${many ? "les" : "le"} recevoir et que tu ${many ? "les" : "le"} lis. ` +
          "Tant que Studia ne t'a pas envoyé le contenu, ne dis jamais que le fichier est illisible ou qu'il y a un problème : dis que tu es encore en train de le lire. Ne lis pas cette note.)",
      );
      // ...then gets their contents, says it's done, and answers what the student asked meanwhile.
      void read.then((files) => {
        if (conv !== c) return;
        reader?.activity?.(null);
        let room = 14000;
        const parts = files.map((f) => {
          if (f.text === undefined) return `[${f.name}] (illisible : ${f.problem ?? "raison inconnue"})`;
          const text = f.text.slice(0, Math.max(0, Math.min(6000, room)));
          room -= text.length;
          return `[${f.name}]\n${text}${text.length < f.text.length ? "\n(...la suite : read_material / search_material)" : ""}`;
        });
        c.sendContextualUpdate(
          `Contenu des fichiers que l'élève vient de te donner (aussi enregistrés dans ses fichiers de cours) :\n\n${parts.join("\n\n")}`,
        );
        const failed = files.filter((f) => f.text === undefined).map((f) => f.name);
        say(
          `(Note de Studia : la lecture est terminée${failed.length ? `, mais ${failed.join(", ")} n'a pas pu être lu` : ""}. Tu as maintenant le contenu. ` +
            "Si l'élève t'avait posé une question sur ces fichiers, réponds-y maintenant. Sinon, dis-lui en une phrase de quoi ça parle et propose un résumé, un quiz ou des fiches. Ne lis pas cette note.)",
        );
      });
    },

    setMuted(muted) {
      conv?.setMicMuted(muted);
    },
  };
}

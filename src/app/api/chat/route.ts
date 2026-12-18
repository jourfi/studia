import Anthropic from "@anthropic-ai/sdk";
import * as z from "zod/v4";
import { client, MODEL, FALLBACK, apiErrorMessage, buddySystem } from "@/lib/ai/claude";
import type { Buddy } from "@/lib/buddy";
import { WIDGETS, type ChatEvent, type WidgetName, type WidgetResult } from "@/lib/study-apps";
import { describeFocusAction, FOCUS_TOOL_DESCRIPTION, FocusToolSchema } from "@/lib/focus-tool";
import type { FocusSnapshot } from "@/lib/focus";

type ChatBody = {
  buddy: Pick<Buddy, "name" | "personality" | "description">;
  /** Assistant turns arrive flattened: text plus any widgets written out as text. */
  messages: { role: "user" | "assistant"; content: string; attachments?: string[] }[];
  /** The student's saved notes (title + text), so the buddy can answer from them. */
  notes?: { title: string; text: string; subject?: string }[];
  /** The Pomodoro timer as the student sees it right now. */
  focus?: FocusSnapshot;
  /** The student's local date and time. */
  now?: string;
};

const MAX_NOTES_CHARS = 60_000;

/** JSON Schema for a strict tool: drop the keywords strict mode doesn't take. */
function toolSchema(schema: z.ZodType): Anthropic.Beta.BetaTool.InputSchema {
  const json = JSON.parse(
    JSON.stringify(z.toJSONSchema(schema), (key, value) =>
      key === "$schema" || key === "minimum" || key === "maximum" ? undefined : value,
    ),
  );
  return json as Anthropic.Beta.BetaTool.InputSchema;
}

// The interactive widgets Claude can show in the chat (quiz, flashcards, ...).
const TOOLS: Anthropic.Beta.BetaTool[] = (Object.keys(WIDGETS) as WidgetName[]).map((name) => ({
  name,
  description: WIDGETS[name].description,
  input_schema: toolSchema(WIDGETS[name].schema),
  strict: true,
  eager_input_streaming: true,
}));
TOOLS.push({
  name: "focus_timer",
  description: FOCUS_TOOL_DESCRIPTION,
  input_schema: toolSchema(FocusToolSchema),
  strict: true,
});

const isWidget = (name: string): name is WidgetName => name in WIDGETS;

function notesBlock(notes: ChatBody["notes"]) {
  if (!notes?.length) return null;
  let used = 0;
  const parts: string[] = [];
  for (const n of notes) {
    const chunk = `<note title="${n.title.replace(/"/g, "'")}"${n.subject ? ` subject="${n.subject}"` : ""}>\n${n.text}\n</note>`;
    if (used + chunk.length > MAX_NOTES_CHARS) break;
    parts.push(chunk);
    used += chunk.length;
  }
  return `The student's study notes (saved in Studia). Use them when relevant:\n${parts.join("\n")}`;
}

/** Streams the buddy's reply as newline-delimited JSON events (see ChatEvent). */
export async function POST(request: Request) {
  const body = (await request.json()) as ChatBody;
  const history = body.messages.filter((m) => m.content.trim());
  if (!history.length || history[0].role !== "user") {
    return Response.json(
      { error: "The conversation must start with a message from the student." },
      { status: 400 },
    );
  }

  const system: Anthropic.Beta.BetaTextBlockParam[] = [{ type: "text", text: buddySystem(body.buddy) }];
  const notes = notesBlock(body.notes);
  if (notes) system.push({ type: "text", text: notes });
  // Cache the persona + notes: they repeat on every turn of a chat.
  system[system.length - 1].cache_control = { type: "ephemeral" };
  // Live state goes after the cached part, since it changes every turn.
  if (body.focus) {
    const f = body.focus;
    system.push({
      type: "text",
      text: `Right now${body.now ? ` (${body.now})` : ""}, the student's Pomodoro timer: ${f.status}, ${f.mode === "focus" ? "focus block" : f.mode === "short" ? "short break" : "long break"} of ${f.length_minutes} min, ${f.remaining} left${f.task ? `, working on "${f.task}"` : ""}. Focus sessions finished today: ${f.focus_sessions_today}. Mention it only when it's relevant (e.g. they ask how long is left, or they seem to drift off task mid-session).`,
    });
  }

  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((m) => ({
    role: m.role,
    content:
      m.role === "user" && m.attachments?.length
        ? `${m.content}\n\n(Attached files, names only: ${m.attachments.join(", ")}. Their contents aren't shared in chat; to work from a file, the student can add it to My study notes.)`
        : m.content,
  }));

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ChatEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        const reply = client.beta.messages.stream(
          {
            model: MODEL,
            max_tokens: 64000,
            output_config: { effort: "low" }, // chat: quick, conversational replies
            system,
            messages,
            tools: TOOLS,
            ...FALLBACK,
          },
          { signal: request.signal },
        );
        for await (const event of reply) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            send({ t: "text", v: event.delta.text });
          } else if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
            const name = event.content_block.name;
            if (isWidget(name)) send({ t: "building", app: WIDGETS[name].app });
          }
        }
        const final = await reply.finalMessage();

        if (final.stop_reason === "refusal") {
          send({ t: "text", v: "\n\nI can't help with that one. Let's get back to your studies." });
          return;
        }
        const calls = final.content.filter(
          (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use",
        );
        if (calls.length && final.stop_reason === "max_tokens") {
          send({ t: "text", v: "\n\nThat got too long to finish. Ask for fewer items and I'll try again." });
          return;
        }
        for (const call of calls) {
          if (call.name === "focus_timer") {
            const parsed = FocusToolSchema.safeParse(call.input);
            if (parsed.success)
              send({ t: "action", action: parsed.data, note: describeFocusAction(parsed.data) });
            continue;
          }
          if (!isWidget(call.name)) continue;
          // Inputs stream without server-side validation, so check them before rendering.
          const parsed = WIDGETS[call.name].schema.safeParse(call.input);
          if (parsed.success) {
            send({ t: "widget", result: { app: WIDGETS[call.name].app, data: parsed.data } as WidgetResult });
          } else {
            send({ t: "text", v: "\n\nI couldn't build that one properly. Ask me again and I'll retry." });
          }
        }
        if (!calls.length && final.stop_reason === "max_tokens") {
          send({ t: "text", v: "\n\n(The reply was cut off because it got too long.)" });
        }
      } catch (error) {
        if (request.signal.aborted) return;
        // Typed API errors (auth, rate limit, ...) get their own message; anything else,
        // such as a tool input that couldn't be parsed, gets a generic retry hint.
        send({
          t: "text",
          v:
            error instanceof Anthropic.APIError || !(error instanceof SyntaxError)
              ? `⚠️ ${apiErrorMessage(error)}`
              : "\n\nI couldn't build that one properly. Ask me again and I'll retry.",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

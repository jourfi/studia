import Anthropic from "@anthropic-ai/sdk";
import * as z from "zod/v4";
import { client, MODEL, FALLBACK, apiErrorMessage, buddySystem } from "@/lib/ai/claude";
import type { Buddy } from "@/lib/buddy";
import { WIDGETS, type ChatEvent, type Source, type WidgetName, type WidgetResult } from "@/lib/study-apps";
import { describeFocusAction, FOCUS_TOOL_DESCRIPTION, FocusToolSchema } from "@/lib/focus-tool";
import type { FocusSnapshot } from "@/lib/focus";
import type { StudyContext } from "@/lib/knowledge";

type ChatBody = {
  buddy: Pick<Buddy, "name" | "personality" | "description">;
  /** Assistant turns arrive flattened: text plus any widgets written out as text. */
  messages: { role: "user" | "assistant"; content: string; attachments?: string[] }[];
  /** Everything the student keeps in Studia: subjects, calendar, files and notes. */
  knowledge?: StudyContext;
  /** The Pomodoro timer as the student sees it right now. */
  focus?: FocusSnapshot;
  /** The student's local date and time. */
  now?: string;
};

/** Files and notes share this budget; the calendar and subjects always fit. */
const MAX_MATERIAL_CHARS = 150_000;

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
const TOOLS: Anthropic.Beta.BetaToolUnion[] = (Object.keys(WIDGETS) as WidgetName[]).map((name) => ({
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

// Tools Anthropic runs: search the web and read pages (with dynamic filtering).
TOOLS.push(
  { type: "web_search_20260318", name: "web_search", max_uses: 5 },
  { type: "web_fetch_20260318", name: "web_fetch", max_uses: 5 },
);

const isWidget = (name: string): name is WidgetName => name in WIDGETS;

/** What the student sees while a server tool runs. */
function statusOf(name: string, input: unknown) {
  const i = (input ?? {}) as { query?: string; url?: string };
  if (name === "web_search") return i.query ? `Searching the web for “${i.query}”` : "Searching the web";
  if (name === "web_fetch") {
    try {
      return i.url ? `Reading ${new URL(i.url).hostname.replace(/^www\./, "")}` : "Reading a page";
    } catch {
      return "Reading a page";
    }
  }
  return null; // code execution behind dynamic filtering: keep the last status
}

/** Pages the answer cites; if it cites none, the pages it found or read. */
function sourcesOf(content: Anthropic.Beta.BetaContentBlock[]): Source[] {
  const cited = new Map<string, Source>();
  const found = new Map<string, Source>();
  for (const b of content) {
    if (b.type === "text")
      for (const c of b.citations ?? [])
        if ("url" in c && c.url) cited.set(c.url, { url: c.url, title: ("title" in c && c.title) || c.url });
    if (b.type === "web_search_tool_result" && Array.isArray(b.content))
      for (const r of b.content) if (r.type === "web_search_result") found.set(r.url, { url: r.url, title: r.title || r.url });
    if (b.type === "web_fetch_tool_result" && b.content.type === "web_fetch_result")
      found.set(b.content.url, { url: b.content.url, title: b.content.content.title || b.content.url });
  }
  return [...(cited.size ? cited : found).values()].slice(0, 8);
}

const MAX_CONTINUATIONS = 4;

const attr = (v: string) => v.replace(/"/g, "'");

function knowledgeBlock(k: StudyContext | undefined) {
  if (!k) return null;
  const parts: string[] = [
    `Everything the student keeps in Studia, as of ${k.today}. You know all of this: use it whenever it's relevant, without waiting to be asked (upcoming exams when they plan or feel behind, their files and notes as course material, their subjects when they ask what to study).`,
  ];

  parts.push(
    k.subjects.length
      ? `<subjects>\n${k.subjects.map((s) => `- ${s.name}: ${s.files} file(s), ${s.notes} note(s)`).join("\n")}\n</subjects>`
      : "<subjects>None yet.</subjects>",
  );

  parts.push(
    k.events.length
      ? `<calendar>\n${k.events
          .map((e) => `- ${e.date}${e.time ? ` ${e.time}` : ""} (${e.when}) · ${e.kind} · ${e.title}${e.subject ? ` · subject: ${e.subject}` : ""}`)
          .join("\n")}\n</calendar>`
      : "<calendar>Nothing planned yet.</calendar>",
  );

  let used = 0;
  let skipped = 0;
  const material: string[] = [];
  const add = (chunk: string) => {
    if (used + chunk.length > MAX_MATERIAL_CHARS) return void skipped++;
    material.push(chunk);
    used += chunk.length;
  };
  for (const n of k.notes)
    add(`<note title="${attr(n.title)}"${n.subject ? ` subject="${attr(n.subject)}"` : ""}>\n${n.text}\n</note>`);
  for (const f of k.files) {
    const head = `<file name="${attr(f.name)}"${f.subject ? ` subject="${attr(f.subject)}"` : ""}`;
    add(f.text !== undefined ? `${head}>\n${f.text}\n</file>` : `${head} contents="unavailable: ${attr(f.problem ?? "not read")}" />`);
  }
  if (material.length) parts.push(`<material>\n${material.join("\n")}\n</material>`);
  else parts.push("<material>No files or notes yet.</material>");
  if (skipped) parts.push(`(${skipped} more file(s) or note(s) didn't fit here; if the student asks about one you can't see, say so.)`);

  return parts.join("\n\n");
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
  const knowledge = knowledgeBlock(body.knowledge);
  if (knowledge) system.push({ type: "text", text: knowledge });
  // Cache the persona + knowledge: they repeat on every turn of a chat.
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
        ? `${m.content}\n\n(Attached files: ${m.attachments.join(", ")}. Studia has read them: their contents are in <material> under these file names. If one is marked unavailable, say you couldn't read it.)`
        : m.content,
  }));

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ChatEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        // A long search can pause the turn: send what we have back and let Claude continue.
        const turn = [...messages];
        const content: Anthropic.Beta.BetaContentBlock[] = [];
        let final!: Anthropic.Beta.BetaMessage;
        for (let round = 0; ; round++) {
          const reply = client.beta.messages.stream(
            {
              model: MODEL,
              max_tokens: 64000,
              output_config: { effort: "low" }, // chat: quick, conversational replies
              system,
              messages: turn,
              tools: TOOLS,
              ...FALLBACK,
            },
            { signal: request.signal },
          );
          const serverCalls = new Map<number, { name: string; json: string }>();
          for await (const event of reply) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
              send({ t: "text", v: event.delta.text });
            } else if (event.type === "content_block_delta" && event.delta.type === "input_json_delta") {
              const call = serverCalls.get(event.index);
              if (call) call.json += event.delta.partial_json;
            } else if (event.type === "content_block_start") {
              const block = event.content_block;
              if (block.type === "tool_use" && isWidget(block.name)) send({ t: "building", app: WIDGETS[block.name].app });
              if (block.type === "server_tool_use") {
                serverCalls.set(event.index, { name: block.name, json: "" });
                const v = statusOf(block.name, block.input);
                if (v) send({ t: "status", v });
              }
              if (block.type === "text") send({ t: "status", v: null });
            } else if (event.type === "content_block_stop") {
              const call = serverCalls.get(event.index);
              if (call?.json) {
                try {
                  const v = statusOf(call.name, JSON.parse(call.json));
                  if (v) send({ t: "status", v });
                } catch {
                  // partial input: keep the generic status
                }
              }
            }
          }
          final = await reply.finalMessage();
          content.push(...final.content);
          if (final.stop_reason !== "pause_turn" || round >= MAX_CONTINUATIONS) break;
          turn.push({ role: "assistant", content: final.content });
        }
        send({ t: "status", v: null });
        const sources = sourcesOf(content);
        if (sources.length) send({ t: "sources", items: sources });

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

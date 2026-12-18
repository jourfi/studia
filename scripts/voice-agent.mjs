#!/usr/bin/env node
/* Creates, or updates, the Studia voice agent and its client tools on ElevenLabs,
   from src/lib/voice-agent/spec.ts. Run it again after changing the spec.

     ELEVENLABS_API_KEY=... node scripts/voice-agent.mjs

   The ids it creates go to src/lib/voice-agent/agent.json (not secret). */

import { readFile, writeFile } from "node:fs/promises";
import {
  AGENT_NAME,
  DYNAMIC_VARIABLES,
  AUDIO_TAGS,
  FIRST_MESSAGE,
  FIRST_MESSAGE_EN,
  PROMPT,
  TOOLS,
  TTS_MODEL,
  VOICES,
} from "../src/lib/voice-agent/spec.ts";

const API = "https://api.elevenlabs.io/v1/convai";
const STATE = new URL("../src/lib/voice-agent/agent.json", import.meta.url);
const key = process.env.ELEVENLABS_API_KEY;
if (!key) {
  console.error("Set ELEVENLABS_API_KEY first.");
  process.exit(1);
}

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 1500)}`);
  return text ? JSON.parse(text) : null;
}

const state = await readFile(STATE, "utf8")
  .then((t) => JSON.parse(t))
  .catch(() => ({ agentId: null, tools: {} }));

/* ---------- tools: the browser runs them (type "client") ---------- */

for (const t of TOOLS) {
  const tool_config = {
    type: "client",
    name: t.name,
    description: t.description,
    expects_response: true,
    response_timeout_secs: t.timeout,
    pre_tool_speech: t.preSpeech ?? "auto",
    parameters: {
      type: "object",
      required: [...t.required],
      properties: Object.fromEntries(
        Object.entries(t.params).map(([name, p]) => [
          name,
          { type: p.type, description: p.description, ...("enum" in p && p.enum ? { enum: [...p.enum] } : {}) },
        ]),
      ),
    },
  };
  const id = state.tools[t.name];
  if (id) {
    try {
      await call("PATCH", `/tools/${id}`, { tool_config });
      console.log(`updated tool ${t.name}`);
      continue;
    } catch (e) {
      if (!String(e).includes("404")) throw e;
    }
  }
  const made = await call("POST", "/tools", { tool_config });
  state.tools[t.name] = made.id;
  console.log(`created tool ${t.name}`);
}
// Tools removed from the spec are dropped from the agent (and deleted).
for (const [name, id] of Object.entries(state.tools)) {
  if (TOOLS.some((t) => t.name === name)) continue;
  await call("DELETE", `/tools/${id}`).catch(() => {});
  delete state.tools[name];
  console.log(`deleted tool ${name}`);
}

/* ---------- the agent ---------- */

const system = (type, description = "") => ({
  type: "system",
  name: type,
  description,
  params: { system_tool_type: type },
});

const agent = {
  name: AGENT_NAME,
  tags: ["studia"],
  conversation_config: {
    agent: {
      first_message: FIRST_MESSAGE,
      language: "fr",
      dynamic_variables: { dynamic_variable_placeholders: { ...DYNAMIC_VARIABLES } },
      prompt: {
        prompt: PROMPT,
        llm: "claude-opus-5-5",
        reasoning_effort: "low",
        tool_ids: TOOLS.map((t) => state.tools[t.name]),
        built_in_tools: {
          end_call: system("end_call", "End the call when the student says goodbye or clearly wants to stop."),
          language_detection: system("language_detection"),
        },
      },
    },
    tts: {
      model_id: TTS_MODEL,
      voice_id: VOICES.default,
      expressive_mode: true,
      suggested_audio_tags: AUDIO_TAGS.map((t) => ({ ...t })),
      // A little livelier than default: more emotional range, natural pace.
      stability: 0.35,
      similarity_boost: 0.8,
      speed: 1.0,
    },
    // The agent speaks French; it switches if the student speaks English.
    language_presets: {
      en: {
        overrides: { agent: { language: "en", first_message: FIRST_MESSAGE_EN } },
      },
    },
    conversation: {
      max_duration_seconds: 1800,
      client_events: [
        "conversation_initiation_metadata",
        "audio",
        "interruption",
        "user_transcript",
        "tentative_user_transcript",
        "agent_response",
        "agent_response_correction",
        "agent_chat_response_part",
        "client_tool_call",
        "agent_tool_request",
        "agent_tool_response",
        "vad_score",
        "ping",
      ],
    },
  },
  platform_settings: {
    // Calls need a token from Studia's server, so the agent can't be used from elsewhere.
    auth: { enable_auth: true },
    overrides: {
      conversation_config_override: {
        tts: { voice_id: true },
        agent: { language: true, first_message: true },
        // Lets a call run on text only (used to test the agent without audio).
        conversation: { text_only: true },
      },
    },
  },
};

if (state.agentId) {
  try {
    await call("PATCH", `/agents/${state.agentId}`, agent);
    console.log(`updated agent ${state.agentId}`);
  } catch (e) {
    if (!String(e).includes("404")) throw e;
    state.agentId = null;
  }
}
if (!state.agentId) {
  const made = await call("POST", "/agents/create", agent);
  state.agentId = made.agent_id;
  console.log(`created agent ${state.agentId}`);
}

await writeFile(STATE, JSON.stringify(state, null, 2) + "\n");
console.log("saved ids to src/lib/voice-agent/agent.json");

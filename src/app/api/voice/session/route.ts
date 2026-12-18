import agent from "@/lib/voice-agent/agent.json";

/**
 * Starts a voice call: asks ElevenLabs for a short-lived token for the Studia agent.
 * The API key stays on the server. POST, so it's never prerendered or cached.
 */
export async function POST() {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) {
    return Response.json(
      { error: "Voice mode isn't set up yet: add ELEVENLABS_API_KEY to .env.local, then restart the dev server." },
      { status: 503 },
    );
  }
  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${encodeURIComponent(agent.agentId)}`,
      { headers: { "xi-api-key": key }, cache: "no-store" },
    );
    if (res.status === 401 || res.status === 403) {
      return Response.json({ error: "ElevenLabs refused the API key. Check ELEVENLABS_API_KEY in .env.local." }, { status: 502 });
    }
    if (!res.ok) {
      return Response.json({ error: `ElevenLabs couldn't start the call (${res.status}). Try again.` }, { status: 502 });
    }
    const { token } = (await res.json()) as { token: string };
    return Response.json({ token });
  } catch {
    return Response.json({ error: "Couldn't reach ElevenLabs. Check your connection." }, { status: 502 });
  }
}

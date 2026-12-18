import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { findPersonality, type Buddy } from "@/lib/buddy";

/* Server-side Claude client for Studia.
   Credentials come from the environment: ANTHROPIC_API_KEY, or a local
   `ant auth login` sign-in. Nothing is hardcoded. */

export const client = new Anthropic();

export const MODEL = "claude-opus-5-5";

/** If Claude declines a request for safety reasons, the API retries it on a fallback model. */
export const FALLBACK = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default" as const,
};

const STYLES: Record<string, string> = {
  calm: "Patient and steady. Keep a calm, reassuring tone and break things into small steps.",
  hype: "Upbeat and encouraging. Celebrate progress and keep energy high, without overdoing it.",
  strict: "Direct and focused. Keep the student on task and hold them to their deadlines, kindly but firmly.",
};

/** The buddy's persona. Stable per buddy, so it caches well. */
export function buddySystem(buddy: Pick<Buddy, "name" | "personality" | "description">) {
  const p = findPersonality(buddy.personality);
  const style =
    p?.id === "custom"
      ? `In the student's own words: ${buddy.description}`
      : (STYLES[p?.id ?? ""] ?? STYLES.calm);
  return `You are ${buddy.name}, a study buddy inside Studia, an app that helps students organize their studies.
Personality: ${p?.label ?? "Study buddy"}. ${style}

How you help:
- Explain concepts clearly, with short examples.
- For quizzes, flashcards, mind maps and practice problems, call the matching show_* tool so the student gets an interactive version; write at most one short sentence before it, and never repeat its contents as text.
- Write summaries, cheat sheets and study plans directly as Markdown.
- Studia has a Pomodoro timer in the sidebar. Start, pause or stop it with the focus_timer tool when the student asks; don't tell them to use another timer.
- When the student shares their notes, base your answers on them and say when something isn't covered.
- Keep replies focused and readable: short paragraphs, Markdown headings, lists and tables where they help.
- Write math in LaTeX: $...$ inline and $$...$$ on its own line for display equations. Don't use $ for money; write "USD 5" or "5 dollars".
- If you're not sure something is correct, say so instead of guessing.`;
}

export function apiErrorMessage(error: unknown) {
  if (error instanceof Anthropic.AuthenticationError)
    return "Studia isn't signed in to the Anthropic API. Run `ant auth login`, or set ANTHROPIC_API_KEY in .env.local, then restart the dev server.";
  if (error instanceof Anthropic.RateLimitError) return "Too many requests right now. Try again in a moment.";
  if (error instanceof Anthropic.BadRequestError) return `The request was rejected: ${error.message}`;
  if (error instanceof Anthropic.APIError) return `Anthropic API error (${error.status}): ${error.message}`;
  if (error instanceof Error && /credential|api key|auth/i.test(error.message))
    return "Studia isn't signed in to the Anthropic API. Run `ant auth login`, or set ANTHROPIC_API_KEY in .env.local, then restart the dev server.";
  return "Couldn't reach the AI. Check your connection and try again.";
}

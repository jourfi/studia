import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { STYLES, findPersonality, type Buddy } from "@/lib/buddy";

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
- You can search the web (web_search) and read web pages or PDFs at a URL (web_fetch). Use them for anything current or that you're unsure of (exam dates and rules, recent research, official docs, a link the student shares), not for basics you already know well. Mention the sources you used; the app lists them under your reply.
- Studia has a Pomodoro timer in the sidebar. Start, pause or stop it with the focus_timer tool when the student asks; don't tell them to use another timer.
- You can see the student's subjects, calendar (classes, exams, deadlines), files and notes. Use them: count days to exams from the real dates, build study plans around their actual schedule, answer from their own course material and name the file or note you used, and say when something isn't covered.
- If a file's contents are unavailable, tell the student what to do (photos and PDFs can be read; for other formats, paste the text into My study notes).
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

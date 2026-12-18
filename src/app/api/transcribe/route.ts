import type Anthropic from "@anthropic-ai/sdk";
import { client, MODEL, FALLBACK, apiErrorMessage } from "@/lib/ai/claude";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];
const MAX_BYTES = 20 * 1024 * 1024; // the API takes up to 32 MB per request, base64 adds ~33%

const PROMPT = `Transcribe these study notes into clean text.
- Keep the student's own wording; fix only obvious OCR-style errors.
- Keep the structure: headings as Markdown headings, lists as lists, formulas in plain text (e.g. a^2 + b^2 = c^2).
- Describe diagrams briefly in [brackets].
- If something is unreadable, write [unreadable].
Return only the transcription, with no introduction.`;

/** Turns a photo or PDF of notes into text with Claude. */
export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No file was sent." }, { status: 400 });
  if (file.size > MAX_BYTES) {
    return Response.json(
      { error: "That file is too large (20 MB max). Try a smaller photo or split the PDF." },
      { status: 413 },
    );
  }

  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  let source: Anthropic.Beta.BetaContentBlockParam;
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    source = { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
  } else if ((IMAGE_TYPES as readonly string[]).includes(file.type)) {
    source = { type: "image", source: { type: "base64", media_type: file.type as ImageType, data } };
  } else {
    return Response.json(
      { error: "Studia can convert photos (JPG, PNG, WebP, GIF) and PDFs. For other files, paste the text." },
      { status: 415 },
    );
  }

  try {
    const message = await client.beta.messages
      .stream(
        {
          model: MODEL,
          max_tokens: 64000,
          output_config: { effort: "low" }, // transcription needs reading, not reasoning
          messages: [{ role: "user", content: [source, { type: "text", text: PROMPT }] }],
          ...FALLBACK,
        },
        { signal: request.signal },
      )
      .finalMessage();

    if (message.stop_reason === "refusal") {
      return Response.json(
        { error: "This file couldn't be converted. Paste the text instead." },
        { status: 422 },
      );
    }
    const text = message.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    return Response.json({ text, truncated: message.stop_reason === "max_tokens" });
  } catch (error) {
    return Response.json({ error: apiErrorMessage(error) }, { status: 502 });
  }
}

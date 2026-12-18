import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { client, MODEL, FALLBACK, apiErrorMessage, buddySystem } from "@/lib/ai/claude";
import {
  DocSchema,
  FlashcardsSchema,
  MindMapSchema,
  PracticeSchema,
  QuizSchema,
  appInstruction,
  type AppRequest,
} from "@/lib/study-apps";

const MAX_SOURCE = 80_000;

/** Generates a quiz, flashcards, mind map, etc. as structured JSON. */
export async function POST(request: Request) {
  const r = (await request.json()) as AppRequest;
  if (!r.topic?.trim() && !r.source?.text.trim()) {
    return Response.json({ error: "Add a topic or pick a study note first." }, { status: 400 });
  }

  const parts = [appInstruction(r)];
  if (r.topic?.trim()) parts.push(`Topic: ${r.topic.trim()}`);
  if (r.source?.text.trim()) {
    parts.push(
      `Base it on this study note. Stay within what the note covers.\n<note title="${r.source.title.replace(/"/g, "'")}">\n${r.source.text.slice(0, MAX_SOURCE)}\n</note>`,
    );
  }
  if (r.app === "plan") {
    const today = new Date().toISOString().slice(0, 10);
    parts.push(
      `Today is ${today}.` +
        (r.events?.length
          ? ` Upcoming in the student's calendar:\n${r.events.map((e) => `- ${e.date}: ${e.kind} - ${e.title}${e.subject ? ` (${e.subject})` : ""}`).join("\n")}`
          : " The student hasn't added any exams or deadlines yet."),
    );
  }
  parts.push("Write it in the same language as the topic or note.");
  parts.push(
    "Math goes in LaTeX in every text field (questions, options, answers, labels, hints, solutions): $...$ inline, $$...$$ for a display equation. Never write formulas as plain text like x^2 or sqrt(x).",
  );

  const schema =
    r.app === "quiz"
      ? QuizSchema
      : r.app === "flashcards"
        ? FlashcardsSchema
        : r.app === "mindmap"
          ? MindMapSchema
          : r.app === "practice"
            ? PracticeSchema
            : DocSchema;

  try {
    const message = await client.beta.messages.parse(
      {
        model: MODEL,
        max_tokens: 16000,
        system: buddySystem(r.buddy),
        messages: [{ role: "user", content: parts.join("\n\n") }],
        output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
        ...FALLBACK,
      },
      { signal: request.signal },
    );
    if (message.stop_reason === "refusal") {
      return Response.json(
        { error: "This one couldn't be generated. Try a different topic." },
        { status: 422 },
      );
    }
    if (!message.parsed_output) {
      return Response.json(
        { error: "The result came back incomplete. Try again, or ask for fewer items." },
        { status: 502 },
      );
    }
    return Response.json({ app: r.app, data: message.parsed_output });
  } catch (error) {
    return Response.json({ error: apiErrorMessage(error) }, { status: 502 });
  }
}

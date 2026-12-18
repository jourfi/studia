import * as z from "zod/v4";

/* Study apps: each one asks Claude for a fixed JSON shape, rendered as an interactive tool. */

export const QuizSchema = z.object({
  title: z.string(),
  questions: z.array(
    z.object({
      question: z.string(),
      options: z.array(z.string()).describe("Exactly 4 answer options"),
      answerIndex: z.number().int().describe("Index (0-3) of the correct option"),
      explanation: z.string().describe("Why the answer is right, in 1-2 sentences"),
    }),
  ),
});

export const FlashcardsSchema = z.object({
  title: z.string(),
  cards: z.array(z.object({ front: z.string(), back: z.string() })),
});

const Leaf = z.object({ label: z.string() });
const Branch = z.object({ label: z.string(), children: z.array(Leaf) });
export const MindMapSchema = z.object({
  title: z.string().describe("The central topic"),
  branches: z.array(z.object({ label: z.string(), children: z.array(Branch) })),
});

export const PracticeSchema = z.object({
  title: z.string(),
  problems: z.array(z.object({ question: z.string(), hint: z.string(), solution: z.string() })),
});

export const DocSchema = z.object({ title: z.string(), markdown: z.string() });

export type Quiz = z.infer<typeof QuizSchema>;
export type Flashcards = z.infer<typeof FlashcardsSchema>;
export type MindMap = z.infer<typeof MindMapSchema>;
export type Practice = z.infer<typeof PracticeSchema>;
export type Doc = z.infer<typeof DocSchema>;

export type AppId =
  "quiz" | "flashcards" | "mindmap" | "practice" | "summary" | "cheatsheet" | "explain" | "plan";

export type AppResult =
  | { app: "quiz"; data: Quiz }
  | { app: "flashcards"; data: Flashcards }
  | { app: "mindmap"; data: MindMap }
  | { app: "practice"; data: Practice }
  | { app: "summary" | "cheatsheet" | "explain" | "plan"; data: Doc };

export type AppRequest = {
  app: AppId;
  topic: string;
  /** Text of a study note to work from, if one was picked. */
  source?: { title: string; text: string };
  count?: number;
  buddy: { name: string; personality: string; description: string };
  /** Upcoming classes/exams/deadlines, for the study planner. */
  events?: { title: string; date: string; kind: string; subject?: string }[];
};

/** What each app asks Claude for. */
export function appInstruction(r: AppRequest) {
  const n = r.count ?? 10;
  switch (r.app) {
    case "quiz":
      return `Write a ${n}-question multiple-choice quiz. Each question has exactly 4 options and one correct answer. Mix easy and harder questions, avoid trick questions, and make wrong options plausible.`;
    case "flashcards":
      return `Write ${n} flashcards. Front: a term, question or prompt (short). Back: a clear, concise answer.`;
    case "mindmap":
      return "Build a mind map: 4-6 main branches, each with 2-4 sub-topics, and each sub-topic with 0-3 short details. Labels are short phrases, not sentences.";
    case "practice":
      return `Write ${n} practice problems that build in difficulty. Each has a hint that nudges without giving it away, and a worked solution.`;
    case "summary":
      return "Summarize into the key points: a short overview paragraph, then the main ideas as Markdown headings and bullet lists, then 3 things to remember.";
    case "cheatsheet":
      return "Make a one-page cheat sheet: definitions, key formulas or rules, and common mistakes, in compact Markdown (headings, bullets, bold key terms).";
    case "explain":
      return "Explain this in plain words for a student seeing it for the first time: the idea in one sentence, a simple analogy, a worked example, then a quick check-yourself question with its answer.";
    case "plan":
      return "Make a realistic study plan in Markdown: one heading per day for the next 7 days, each with 2-4 focused sessions (time, task, goal). Put the most effort before the nearest exams and deadlines, and include short breaks and a review day.";
  }
}

/** A plain-text version of a result, for saving as a study note. */
export function resultToMarkdown(r: AppResult): string {
  switch (r.app) {
    case "quiz":
      return r.data.questions
        .map(
          (q, i) =>
            `${i + 1}. ${q.question}\n${q.options.map((o, j) => `   ${String.fromCharCode(65 + j)}) ${o}`).join("\n")}\n   Answer: ${String.fromCharCode(65 + q.answerIndex)}. ${q.explanation}`,
        )
        .join("\n\n");
    case "flashcards":
      return r.data.cards.map((c) => `- ${c.front} :: ${c.back}`).join("\n");
    case "mindmap":
      return [
        `# ${r.data.title}`,
        ...r.data.branches.map(
          (b) =>
            `- ${b.label}\n${b.children.map((c) => `  - ${c.label}${c.children.map((d) => `\n    - ${d.label}`).join("")}`).join("\n")}`,
        ),
      ].join("\n");
    case "practice":
      return r.data.problems
        .map((p, i) => `${i + 1}. ${p.question}\n   Hint: ${p.hint}\n   Solution: ${p.solution}`)
        .join("\n\n");
    default:
      return r.data.markdown;
  }
}

/* ---------- Widgets the chat can show (Claude calls these as tools) ---------- */

export const WIDGETS = {
  show_quiz: {
    app: "quiz",
    schema: QuizSchema,
    description:
      "Show an interactive multiple-choice quiz in the chat. Use this whenever the student asks to be quizzed or tested, instead of writing questions as text. 5-10 questions unless they ask otherwise, each with exactly 4 options.",
  },
  show_flashcards: {
    app: "flashcards",
    schema: FlashcardsSchema,
    description:
      "Show an interactive deck of flip cards in the chat. Use this whenever the student asks for flashcards, instead of writing them as text. 8-15 cards unless they ask otherwise.",
  },
  show_mindmap: {
    app: "mindmap",
    schema: MindMapSchema,
    description:
      "Show a visual mind map in the chat. Use this whenever the student asks for a mind map or an overview of how a topic's ideas connect. 4-6 branches, each with 2-4 sub-topics, short labels.",
  },
  show_practice: {
    app: "practice",
    schema: PracticeSchema,
    description:
      "Show practice problems with hidden hints and worked solutions in the chat. Use this when the student asks for exercises or problems to practice. 3-6 problems unless they ask otherwise.",
  },
} as const;

export type WidgetName = keyof typeof WIDGETS;
export type WidgetResult = Extract<AppResult, { app: "quiz" | "flashcards" | "mindmap" | "practice" }>;

/** Lines the chat route streams to the browser (one JSON object per line). */
export type ChatEvent =
  | { t: "text"; v: string }
  | { t: "building"; app: WidgetResult["app"] }
  | { t: "widget"; result: WidgetResult }
  | { t: "action"; action: import("@/lib/focus-tool").FocusAction; note: string }
  /** The buddy is using a web tool ("Searching the web for …"); null when it's done. */
  | { t: "status"; v: string | null }
  /** Web pages the answer is based on. */
  | { t: "sources"; items: Source[] };

export type Source = { url: string; title: string };

# Studia

**Your study companion: turn class notes into quizzes, flashcards, a revision plan, and focused study sessions.**

Studia is a chat-first study app. You pick a study buddy, drop in your notes (typed, or a photo of handwritten pages), and your buddy builds what you need to revise them, right inside the conversation.

> *Révise mieux, pas plus.* Study smarter, not more.

## Features

- **Study buddy**: a short setup where you choose an avatar, a name, and a personality (calm, hype friend, strict coach…). The buddy keeps that tone in every reply.
- **Chat with your buddy**: streaming answers from Claude, with math rendered by KaTeX ($E_c = \tfrac{1}{2}mv^2$), tables, and code.
- **Interactive study tools in the chat**: ask for a quiz, flashcards, a mind map, or practice problems and they appear as playable cards, not walls of text. Save any of them to your notes and replay them later.
- **My study notes**: upload files or photos and Studia transcribes them to clean text. Notes are organized in subject folders and used as context for the buddy.
- **Study apps**: eight tools in one place (quiz generator, flashcards, mind map, practice problems, summarizer, cheat sheet, concept explainer, study planner).
- **Pomodoro timer**: in the sidebar, with focus, short break, and long break modes. The buddy can see the remaining time and start, pause, or restart it for you ("start 30 minutes of chemistry").
- **Calendar and exams**: add classes, homework, and exams. The buddy knows how many days are left.
- **Search (⌘K)**: across chats and notes.

## Tech stack

- [Next.js 16](https://nextjs.org) (App Router), React 19, TypeScript
- Tailwind CSS v4, shadcn/ui, Motion for animation, Three.js for the background
- [Claude](https://platform.claude.com) through the Anthropic TypeScript SDK: streaming chat, tool use for the study widgets and the timer, and structured outputs validated with Zod
- KaTeX for math, `@winkfold/avatars` for buddy avatars

## Getting started

```bash
git clone https://github.com/jourfi/studia.git
cd studia
npm install
```

Studia needs access to the Anthropic API. Either:

- sign in once with the Anthropic CLI: `ant auth login` (no key to manage), **or**
- copy `.env.example` to `.env.local` and add your `ANTHROPIC_API_KEY`.

Then run:

```bash
npm run dev
```

and open [http://localhost:3000](http://localhost:3000).

## Project structure

```
src/
├── app/
│   ├── page.tsx              # landing page and buddy setup
│   ├── chat/                 # the main app
│   └── api/
│       ├── chat/             # streaming chat, study widgets, timer tool
│       ├── study-tool/       # study apps (structured outputs)
│       └── transcribe/       # notes and photos → text
├── components/
│   ├── chat/                 # chat, sidebar, widgets, notes, timer, search
│   ├── onboarding/           # buddy wizard
│   └── ui/                   # shadcn components
└── lib/
    ├── ai/                   # Claude client and system prompt
    ├── study-apps.ts         # study tool schemas
    ├── focus.ts              # Pomodoro state
    └── chats.ts, knowledge.ts
```

## Privacy

Chats, notes, and settings are stored locally in your browser (`localStorage`). Messages and uploaded notes are sent to the Anthropic API only when you chat or transcribe.

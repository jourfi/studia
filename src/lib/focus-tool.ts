import * as z from "zod/v4";

/** The Pomodoro tool Claude can call from the chat. Runs in the browser. */
export const FocusToolSchema = z.object({
  action: z.enum(["start", "pause", "resume", "restart", "stop"]),
  mode: z
    .enum(["focus", "short", "long"])
    .nullable()
    .describe("focus = work block, short/long = break. null keeps the current one."),
  minutes: z
    .number()
    .int()
    .nullable()
    .describe("Length of the block in minutes (1-180). null keeps the current length."),
  task: z
    .string()
    .nullable()
    .describe("What the student is working on, a few words. null keeps the current task."),
});
export type FocusAction = z.infer<typeof FocusToolSchema>;

export const FOCUS_TOOL_DESCRIPTION =
  "Control the Pomodoro timer in the Studia sidebar. Call it when the student asks to start, pause, resume, restart or stop a focus session or a break, e.g. 'start a focus session', 'give me 50 minutes on chemistry', 'pause the timer', 'I need a break'. If they want to start but haven't said what they're working on, start anyway with task null. After calling it, the reply ends, so put your short encouragement before the call.";

/** A short line shown under the reply, and fed back to Claude in later turns. */
export function describeFocusAction(a: FocusAction) {
  const what =
    a.mode === "short"
      ? "short break"
      : a.mode === "long"
        ? "long break"
        : a.mode === "focus"
          ? "focus session"
          : "timer";
  switch (a.action) {
    case "start":
      return `Started ${a.minutes ? `a ${a.minutes}-minute ` : "the "}${what}${a.task ? `: ${a.task}` : ""}`;
    case "pause":
      return "Paused the timer";
    case "resume":
      return "Resumed the timer";
    case "restart":
      return `Restarted the ${what}`;
    case "stop":
      return "Stopped the timer";
  }
}

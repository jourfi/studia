import { memo, type ReactNode } from "react";
import katex from "katex";
import { cn } from "@/lib/utils";

/* A small Markdown renderer for AI replies: headings, lists, tables, code,
   bold, italic, inline code, and LaTeX math ($…$, $$…$$, \(…\), \[…\]).
   Text becomes React elements; only KaTeX output is set as HTML, and KaTeX
   escapes its input (trust is off), so model output can't inject markup. */

function tex(src: string, display: boolean) {
  return katex.renderToString(src.trim(), {
    displayMode: display,
    throwOnError: false,
    output: "html",
    strict: false,
  });
}

function MathSpan({ src, display, k }: { src: string; display: boolean; k: string }) {
  return display ? (
    <div key={k} className="overflow-x-auto py-1" dangerouslySetInnerHTML={{ __html: tex(src, true) }} />
  ) : (
    <span key={k} dangerouslySetInnerHTML={{ __html: tex(src, false) }} />
  );
}

/** Bold, italic and inline code within a run of plain text. */
function formatting(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${key}-f${i++}`;
    if (t.startsWith("**"))
      out.push(
        <strong key={k} className="font-semibold text-foreground">
          {inline(t.slice(2, -2), k)}
        </strong>,
      );
    else if (t.startsWith("`"))
      out.push(
        <code key={k} className="rounded bg-white/10 px-1 py-0.5 font-mono text-[0.85em]">
          {t.slice(1, -1)}
        </code>,
      );
    else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * Inline math first, then formatting in the text between.
 * $…$ counts as math only when it doesn't start or end with a space and the
 * closing $ isn't followed by a digit, so prices like "$5 and $10" stay text.
 */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\$\$([^$]+)\$\$|\\\((.+?)\\\)|\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(...formatting(text.slice(last, m.index), `${key}-t${i}`));
    out.push(<MathSpan key={`${key}-m${i}`} k={`${key}-m${i}`} src={m[1] ?? m[2] ?? m[3]} display={false} />);
    i++;
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(...formatting(text.slice(last), `${key}-t${i}`));
  return out;
}

/** One line or short text with math and bold/italic, for labels like quiz options and flashcards. */
export const MathText = memo(function MathText({ text }: { text: string }) {
  return <>{inline(text, "mt")}</>;
});

const LIST = /^\s*([-*•]|\d+[.)])\s+/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const cells = (row: string) =>
  row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

export const Markdown = memo(function Markdown({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let b = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    const key = `b${b++}`;

    // Fenced code
    if (trimmed.startsWith("```")) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
      i++;
      blocks.push(
        <pre
          key={key}
          className="overflow-x-auto rounded-xl bg-black/40 p-3 font-mono text-xs leading-relaxed"
        >
          {code.join("\n")}
        </pre>,
      );
      continue;
    }

    // Display math: $$ … $$ or \[ … \], on one line or several
    const open = trimmed.startsWith("$$") ? "$$" : trimmed.startsWith("\\[") ? "\\[" : null;
    if (open) {
      const close = open === "$$" ? "$$" : "\\]";
      let body = trimmed.slice(2);
      if (body.trimEnd().endsWith(close)) {
        body = body.trimEnd().slice(0, -2);
        i++;
      } else {
        const parts = [body];
        i++;
        while (i < lines.length && !lines[i].trimEnd().endsWith(close)) parts.push(lines[i++]);
        if (i < lines.length) parts.push(lines[i++].trimEnd().slice(0, -2));
        body = parts.join("\n");
      }
      blocks.push(<MathSpan key={key} k={key} src={body} display />);
      continue;
    }

    // Headings
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1].length;
      blocks.push(
        <p
          key={key}
          className={cn(
            "font-semibold text-foreground",
            level === 1 ? "mt-2 text-lg" : level === 2 ? "mt-2 text-base" : "mt-1 text-sm",
          )}
        >
          {inline(h[2], key)}
        </p>,
      );
      i++;
      continue;
    }

    // Tables
    if (trimmed.startsWith("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(cells(lines[i++]));
      blocks.push(
        <div key={key} className="overflow-x-auto rounded-xl bg-white/[0.04]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10">
                {head.map((c, j) => (
                  <th key={j} className="px-3 py-2 font-semibold">
                    {inline(c, `${key}-h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, n) => (
                <tr key={n} className="border-b border-white/5 last:border-0">
                  {r.map((c, j) => (
                    <td key={j} className="px-3 py-2 align-top text-muted-foreground">
                      {inline(c, `${key}-${n}-${j}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Lists
    if (LIST.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items: { text: string; indent: boolean }[] = [];
      while (i < lines.length && LIST.test(lines[i])) {
        items.push({ text: lines[i].replace(LIST, ""), indent: /^\s{2,}/.test(lines[i]) });
        i++;
      }
      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List
          key={key}
          className={cn(
            "space-y-1 pl-5 marker:text-muted-foreground",
            ordered ? "list-decimal" : "list-disc",
          )}
        >
          {items.map((it, j) => (
            <li key={j} className={cn(it.indent && "ml-4")}>
              {inline(it.text, `${key}-${j}`)}
            </li>
          ))}
        </List>,
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">"))
        quote.push(lines[i++].trim().replace(/^>\s?/, ""));
      blocks.push(
        <blockquote key={key} className="border-l-2 border-white/25 pl-3 text-muted-foreground">
          {inline(quote.join(" "), key)}
        </blockquote>,
      );
      continue;
    }

    if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
      blocks.push(<hr key={key} className="border-white/10" />);
      i++;
      continue;
    }

    if (!trimmed) {
      i++;
      continue;
    }

    // Paragraph
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s|^\s*```|^\s*(\$\$|\\\[)|^\s*>/.test(lines[i]) &&
      !LIST.test(lines[i]) &&
      !(lines[i].trim().startsWith("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]))
    )
      para.push(lines[i++]);
    blocks.push(<p key={key}>{inline(para.join(" "), key)}</p>);
  }

  return <div className={cn("space-y-2.5 text-sm leading-relaxed", className)}>{blocks}</div>;
});

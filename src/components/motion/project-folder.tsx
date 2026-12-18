"use client";

import { motion, type Variants } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type FolderPreview = { id: string; content: ReactNode };

const EASE = [0.22, 1, 0.36, 1] as const;

/** Where each page sits, and where it fans out to on hover (up to five). */
const FAN = [
  { x: 0, rotate: 0, lift: 30 },
  { x: -26, rotate: -9, lift: 22 },
  { x: 26, rotate: 9, lift: 22 },
  { x: -46, rotate: -16, lift: 12 },
  { x: 46, rotate: 16, lift: 12 },
];

/**
 * A folder holding a few pages. On hover (or keyboard focus) the front flap tips
 * forward and the pages rise and fan out. The whole folder is one button.
 */
export function ProjectFolder({
  title,
  description,
  count,
  previews,
  onClick,
  color = "#3F3F46",
  className,
}: {
  title: string;
  description?: string;
  count?: number;
  previews: FolderPreview[];
  onClick?: () => void;
  /** Folder color (any CSS color). */
  color?: string;
  className?: string;
}) {
  const pages = previews.slice(0, FAN.length);

  const page = (i: number): Variants => {
    const f = FAN[i];
    const depth = pages.length - i; // the first page sits in front
    return {
      rest: { x: f.x * 0.25, y: 8 + i * 2, rotate: f.rotate * 0.3, zIndex: depth },
      hover: {
        x: f.x,
        y: -f.lift,
        rotate: f.rotate,
        zIndex: depth,
        transition: { type: "spring", stiffness: 320, damping: 22, delay: i * 0.03 },
      },
    };
  };

  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial="rest"
      animate="rest"
      whileHover="hover"
      whileFocus="hover"
      whileTap={{ scale: 0.97 }}
      className={cn(
        "group flex w-full flex-col items-center gap-3 rounded-2xl p-2 text-center outline-none focus-visible:ring-2 focus-visible:ring-white/30",
        className,
      )}
    >
      <div className="relative aspect-[5/4] w-full max-w-56" style={{ perspective: 700 }}>
        {/* back of the folder, with its tab */}
        <div className="absolute inset-x-0 bottom-0 top-[8%]">
          <div className="absolute left-0 top-0 h-[16%] w-[42%] rounded-t-xl" style={{ background: color, filter: "brightness(0.72)" }} />
          <div className="absolute inset-x-0 bottom-0 top-[10%] rounded-xl rounded-tl-none" style={{ background: color, filter: "brightness(0.72)" }} />
        </div>

        {/* pages */}
        <div className="absolute inset-x-[14%] bottom-[14%] top-[16%]">
          {pages.map((p, i) => (
            <motion.div
              key={p.id}
              variants={page(i)}
              transition={{ duration: 0.35, ease: EASE }}
              className="absolute inset-0 origin-bottom overflow-hidden rounded-lg shadow-[0_6px_18px_-6px_rgba(0,0,0,0.6)]"
            >
              {p.content}
            </motion.div>
          ))}
        </div>

        {/* front flap */}
        <motion.div
          variants={{
            rest: { rotateX: 0, y: 0 },
            hover: { rotateX: -24, y: 2, transition: { type: "spring", stiffness: 300, damping: 24 } },
          }}
          className="absolute inset-x-0 bottom-0 h-[62%] origin-bottom overflow-hidden rounded-xl"
          style={{
            background: `linear-gradient(180deg, rgba(255,255,255,0.22), rgba(255,255,255,0) 40%), ${color}`,
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.35), 0 -6px 20px -10px rgba(0,0,0,0.6)",
            zIndex: 10,
          }}
        >
          {count !== undefined && (
            <span className="absolute bottom-2.5 right-3 rounded-full bg-black/25 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums backdrop-blur-sm">
              {count}
            </span>
          )}
        </motion.div>
      </div>

      <div className="min-w-0 max-w-full">
        <p className="truncate text-sm font-medium">{title}</p>
        {description && <p className="truncate text-xs text-muted-foreground">{description}</p>}
      </div>
    </motion.button>
  );
}

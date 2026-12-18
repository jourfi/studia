"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { preloaderFonts } from "@/lib/fonts";
import { cn } from "@/lib/utils";

/** How often the font changes, in ms. */
const FONT_INTERVAL = 280;

export function Preloader({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    // Last font in the list is Montserrat, the app font: stop there, hold briefly, then finish.
    if (index === preloaderFonts.length - 1) {
      const t = setTimeout(onDone, 700);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setIndex((i) => i + 1), FONT_INTERVAL);
    return () => clearTimeout(t);
  }, [index, onDone]);

  const progress = (index + 1) / preloaderFonts.length;

  return (
    <motion.div
      key="preloader"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background"
      exit={{ opacity: 0, filter: "blur(12px)", scale: 1.04 }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
    >
      <motion.h1
        initial={{ opacity: 0, y: 12, filter: "blur(8px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "select-none text-7xl tracking-tight text-foreground sm:text-8xl",
          preloaderFonts[index],
        )}
      >
        Studia
      </motion.h1>

      <div className="mt-10 h-px w-40 overflow-hidden rounded-full bg-white/10">
        <motion.div
          className="h-full bg-white/80"
          initial={{ width: 0 }}
          animate={{ width: `${progress * 100}%` }}
          transition={{ duration: FONT_INTERVAL / 1000, ease: "easeOut" }}
        />
      </div>
      <p className="mt-4 text-xs uppercase tracking-[0.12em] text-muted-foreground">
        your study companion
      </p>
    </motion.div>
  );
}

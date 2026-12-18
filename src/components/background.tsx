"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { AnimatePresence, motion } from "motion/react";
import HeatwaveJS from "@/components/reactbits/Heatwave";

type HeatwaveProps = {
  colors?: string[];
  source?: "bottom" | "top" | "left" | "right" | "center";
  spacing?: number;
  spread?: number;
  heat?: number;
  fill?: number;
  haze?: number;
  shimmer?: number;
  speed?: number;
  grain?: number;
  fade?: number;
  opacity?: number;
  mouseInteraction?: boolean;
  dpr?: number;
  clickWave?: boolean;
  className?: string;
};

const Heatwave = HeatwaveJS as unknown as ComponentType<HeatwaveProps>;

type RGB = [number, number, number];

const toRgb = (hex: string): RGB => {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const toHex = ([r, g, b]: RGB) =>
  "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const BLACK: RGB = [0, 0, 0];
const WHITE: RGB = [255, 255, 255];

/** Five heat stops from one color: near-black edge, the color itself, a light crown. */
function paletteFrom(color: string): RGB[] {
  const c = toRgb(color);
  return [mix(c, BLACK, 0.9), mix(c, BLACK, 0.68), mix(c, BLACK, 0.32), c, mix(c, WHITE, 0.6)];
}

const FADE_MS = 700;

/**
 * Full-screen animated background that follows the chosen buddy color.
 * `hidden` fades it out and then unmounts the WebGL canvas, so it costs nothing.
 */
export function StudiaBackground({ color, hidden = false }: { color: string; hidden?: boolean }) {
  const [palette, setPalette] = useState<RGB[]>(() => paletteFrom(color));
  const current = useRef(palette);

  // Fade smoothly from the current palette to the new color's palette.
  useEffect(() => {
    const from = current.current;
    const to = paletteFrom(color);
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / FADE_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from.map((c, i) => mix(c, to[i], eased));
      current.current = next;
      setPalette(next);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [color]);

  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-20 bg-background" />
      <AnimatePresence>
        {!hidden && (
          <motion.div
            key="heatwave"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.9, ease: "easeInOut" } }}
            transition={{ duration: 1.2, ease: "easeOut" }}
            className="pointer-events-none fixed inset-0 -z-10"
          >
            <Heatwave
              colors={palette.map(toHex)}
              source="bottom"
              speed={0.6}
              heat={0.9}
              haze={0.3}
              grain={0.2}
              fade={0.4}
              opacity={0.6}
              // A soft, grainy glow looks the same at 1x, and renders up to 4x fewer pixels on retina screens.
              dpr={1}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

"use client";

import { useEffect, useState, useSyncExternalStore, type ComponentType, type CSSProperties } from "react";
import { motion } from "motion/react";
import LanyardJS from "@/components/reactbits/Lanyard";
import { makeBuddyCard, type BuddyCardImages } from "@/lib/buddy-card";
import type { Buddy } from "@/lib/buddy";

type LanyardProps = {
  frontImage?: string;
  backImage?: string;
  strapImage?: string;
  imageFit?: "cover" | "contain";
  cardColor?: string;
  finish?: "glossy" | "matte" | "holographic" | "metallic";
  cornerRadius?: number;
  size?: number;
  anchor?: "left" | "center" | "right";
  strapLength?: number;
  strapColor?: string;
  strapWidth?: number;
  metal?: "graphite" | "silver" | "gold";
  gravity?: number;
  damping?: number;
  elasticity?: number;
  breeze?: number;
  interactive?: boolean;
  intro?: boolean;
  className?: string;
  style?: CSSProperties;
};

const Lanyard = LanyardJS as unknown as ComponentType<LanyardProps>;

const DESKTOP = "(min-width: 1024px)";
const useDesktop = () =>
  useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(DESKTOP);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => true,
  );

/** The buddy printed on an ID card hanging from a Studia lanyard. Drag it, click it to flip. */
export function BuddyBadge({ buddy }: { buddy: Buddy }) {
  const [images, setImages] = useState<BuddyCardImages | null>(null);
  const desktop = useDesktop();

  useEffect(() => {
    let alive = true;
    makeBuddyCard(buddy).then((imgs) => alive && setImages(imgs));
    return () => {
      alive = false;
    };
  }, [buddy]);

  return (
    <motion.div
      className="size-full"
      initial={{ opacity: 0 }}
      animate={{ opacity: images ? 1 : 0 }}
      transition={{ duration: 0.4 }}
    >
      {images && (
        <Lanyard
          frontImage={images.front}
          backImage={images.back}
          strapImage={images.strap}
          cardColor="#0a0a0a"
          finish="glossy"
          metal="silver"
          anchor={desktop ? "left" : "center"}
          size={desktop ? 0.52 : 0.42}
          strapLength={desktop ? 0.5 : 0.32}
          breeze={0.35}
        />
      )}
    </motion.div>
  );
}

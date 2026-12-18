"use client";

import type { ComponentType, CSSProperties, ReactNode } from "react";
import { motion } from "motion/react";
import GlassSurfaceJS from "@/components/reactbits/GlassSurface";
import { cn } from "@/lib/utils";

type GlassSurfaceProps = {
  children?: ReactNode;
  width?: number | string;
  height?: number | string;
  borderRadius?: number;
  borderWidth?: number;
  brightness?: number;
  opacity?: number;
  blur?: number;
  displace?: number;
  backgroundOpacity?: number;
  saturation?: number;
  distortionScale?: number;
  redOffset?: number;
  greenOffset?: number;
  blueOffset?: number;
  refraction?: boolean;
  className?: string;
  style?: CSSProperties;
};

// The React Bits component is plain JS; give it real prop types.
export const GlassSurface = GlassSurfaceJS as unknown as ComponentType<GlassSurfaceProps>;

/** A glass panel that sizes to its content. Use for cards, bars, inputs. */
export function Glass({
  children,
  className,
  radius = 24,
  frost = 0.35,
  selected = false,
  height = "auto",
  style,
}: {
  children: ReactNode;
  height?: number | string;
  className?: string;
  radius?: number;
  /** How dark the frosted tint is, 0–1. Higher reads better over the background. */
  frost?: number;
  selected?: boolean;
  style?: CSSProperties;
}) {
  return (
    <GlassSurface
      width="100%"
      height={height}
      borderRadius={radius}
      backgroundOpacity={frost}
      displace={0.4}
      distortionScale={-120}
      className={cn("glass-panel", selected && "glass-panel--selected", className)}
      style={style}
    >
      {children}
    </GlassSurface>
  );
}

/** A pill-shaped glass button. */
export function GlassButton({
  children,
  onClick,
  disabled,
  primary = false,
  className,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  primary?: boolean;
  className?: string;
  type?: "button" | "submit";
}) {
  return (
    <motion.div
      whileHover={disabled ? undefined : { scale: 1.03 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: "spring", stiffness: 400, damping: 25 }}
      className={cn(
        "inline-flex transition-opacity",
        disabled && "pointer-events-none opacity-40",
        className,
      )}
    >
      <GlassSurface
        width="auto"
        height={44}
        borderRadius={22}
        backgroundOpacity={primary ? 0.1 : 0.4}
        brightness={primary ? 70 : 50}
        distortionScale={-140}
        className={cn("glass-panel", primary && "glass-button--primary")}
      >
        <button
          type={type}
          onClick={onClick}
          disabled={disabled}
          className="flex h-full items-center gap-2 whitespace-nowrap px-5 text-sm font-medium outline-none [&_svg]:size-4"
        >
          {children}
        </button>
      </GlassSurface>
    </motion.div>
  );
}

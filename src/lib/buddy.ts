import type { LucideIcon } from "lucide-react";
import { Leaf, PenLine, Target, Zap } from "lucide-react";

export type Buddy = {
  avatar: string;
  background: string;
  name: string;
  personality: string;
  description: string;
};

export const AVATAR_PACKS = {
  doodles: [
    "winking",
    "starry-grin",
    "beaming",
    "sunglasses",
    "heart-eyes",
    "shy",
    "smirking",
    "blissful",
    "sparkling",
    "tongue-out",
    "laughing-tear",
    "squealing",
  ],
  blocks: [
    "bright-eyed",
    "sunny-grin",
    "curious-tilt",
    "thoughtful-hm",
    "zen-bliss",
    "starry-beam",
    "cheeky-bleb",
    "wink-swagger",
    "gentle-calm",
    "cozy-doze",
    "ecstatic-pop",
    "mischievous-plot",
  ],
  profiles: [
    "round-frames",
    "square-frames",
    "tabby-cat",
    "floppy-dog",
    "flower-bob",
    "golden-quiff",
    "silver-bun",
    "first-curl",
    "yellow-bow",
    "crown-tuft",
    "victory-roll",
    "felt-fedora",
  ],
  bloom: ["chuckle", "peeking", "drowsy", "wink", "oops", "pout", "smirk", "giddy"],
  stamps: [
    "wink",
    "smirk",
    "beaming",
    "delighted",
    "shades",
    "processing",
    "under-review",
    "startled",
    "stifled-laugh",
    "side-eye",
    "drowsy",
    "deadpan",
  ],
  pixels: [
    "beret",
    "headphones",
    "beanie",
    "cat-ears",
    "sprout",
    "blossom",
    "crown",
    "goggles",
    "bucket-hat",
    "spark",
    "bow",
    "tilted-nap",
  ],
} as const;

export type AvatarPackName = keyof typeof AVATAR_PACKS;

// Backdrop colors for the avatar. Deliberately no blues.
export const BACKGROUNDS = [
  "#EE774D",
  "#F2B562",
  "#F4D35E",
  "#A3B18A",
  "#00D85A",
  "#FF97B7",
  "#A06CD5",
  "#C9ADA7",
  "#E6CCB2",
  "#F4F4F5",
  "#3F3F46",
];

export const NAME_IDEAS = [
  "Nova",
  "Pip",
  "Sage",
  "Mochi",
  "Atlas",
  "Juno",
  "Biscuit",
  "Orbit",
  "Luna",
  "Milo",
  "Kiwi",
  "Echo",
  "Pixel",
  "Ziggy",
  "Olive",
  "Bento",
  "Comet",
  "Hazel",
  "Noodle",
  "Ember",
  "Basil",
  "Pebble",
  "Rio",
  "Ollie",
  "Fern",
  "Tofu",
  "Iris",
  "Momo",
  "Scout",
  "Waffle",
];

export type Personality = {
  id: string;
  label: string;
  blurb: string;
  icon: LucideIcon;
};

export const PERSONALITIES: Personality[] = [
  { id: "calm", label: "Calm coach", blurb: "Patient and steady", icon: Leaf },
  { id: "hype", label: "Hype friend", blurb: "Cheers every win", icon: Zap },
  { id: "strict", label: "Strict mentor", blurb: "Keeps you on deadline", icon: Target },
];

/** The fourth option: the student writes the personality themselves (kept in `description`). */
export const CUSTOM_PERSONALITY: Personality = {
  id: "custom",
  label: "Custom",
  blurb: "Write your own",
  icon: PenLine,
};

/** How each personality talks (the chat and the voice agent use the same words). */
export const STYLES: Record<string, string> = {
  calm: "Patient and steady. Keep a calm, reassuring tone and break things into small steps.",
  hype: "Upbeat and encouraging. Celebrate progress and keep energy high, without overdoing it.",
  strict: "Direct and focused. Keep the student on task and hold them to their deadlines, kindly but firmly.",
};

/** One line describing how the buddy talks. */
export function styleOf(buddy: Pick<Buddy, "personality" | "description">) {
  const p = findPersonality(buddy.personality);
  if (p?.id === "custom") return `In the student's own words: ${buddy.description}`;
  return `${p?.label ?? "Study buddy"}. ${STYLES[p?.id ?? ""] ?? STYLES.calm}`;
}

export const findPersonality = (id: string) =>
  id === CUSTOM_PERSONALITY.id ? CUSTOM_PERSONALITY : PERSONALITIES.find((p) => p.id === id);

export const DEFAULT_BUDDY: Buddy = {
  avatar: "blocks/bright-eyed",
  background: BACKGROUNDS[0],
  name: "",
  personality: "",
  description: "",
};

const STORAGE_KEY = "studia.buddy";

export function saveBuddy(buddy: Buddy) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(buddy));
}

export function loadBuddy(): Buddy | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Buddy) : null;
  } catch {
    return null;
  }
}

/** Color props for an avatar: tint the character, except Profiles (people), where only the backdrop changes. */
export function avatarColorProps(avatar: string, color: string) {
  return avatar.startsWith("profiles/") ? { background: color } : { background: color, colors: [color] };
}

import { renderAvatarDataUri } from "@winkfold/avatars/core";
import { avatarColorProps, findPersonality, type Buddy } from "@/lib/buddy";

// Same proportions as the Lanyard card (1.6 × 2.25), at print resolution.
const W = 1024;
const H = 1440;

export type BuddyCardImages = { front: string; back: string; strap: string };

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
};

/** The app font (Montserrat via next/font), so the card matches the page. */
const appFont = () =>
  getComputedStyle(document.documentElement).getPropertyValue("--font-montserrat").trim() || "sans-serif";

const fitText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  max: number,
  size: number,
  weight: number,
  font: string,
) => {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${font}`;
    s -= 4;
  } while (ctx.measureText(text).width > max && s > 24);
};

const wrap = (ctx: CanvasRenderingContext2D, text: string, max: number, lines: number) => {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  if (out.length > lines) {
    out.length = lines;
    out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, "") + "…";
  }
  return out;
};

/** Short stable code printed on the card, like an ID number. */
const idCode = (b: Buddy) => {
  let h = 2166136261;
  for (const ch of b.name + b.avatar) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(0, 6);
};

export async function makeBuddyCard(buddy: Buddy): Promise<BuddyCardImages> {
  const font = appFont();
  await Promise.all([
    document.fonts.load(`700 120px ${font}`),
    document.fonts.load(`500 40px ${font}`),
  ]).catch(() => {});

  const color = buddy.background;
  const personality = findPersonality(buddy.personality);
  const avatar = await loadImage(
    renderAvatarDataUri({
      avatar: buddy.avatar,
      ...avatarColorProps(buddy.avatar, color),
      size: 560,
      shape: "squircle",
      motion: "off",
    }),
  );

  /* ---- front ---- */
  const [front, f] = canvas(W, H);
  f.fillStyle = "#0a0a0a";
  f.fillRect(0, 0, W, H);
  const glow = f.createRadialGradient(W / 2, 520, 40, W / 2, 520, 760);
  glow.addColorStop(0, color + "99");
  glow.addColorStop(1, "#0a0a0a00");
  f.fillStyle = glow;
  f.fillRect(0, 0, W, H);

  f.fillStyle = "#ffffff";
  f.font = `700 40px ${font}`;
  f.textBaseline = "alphabetic";
  f.textAlign = "left";
  f.fillText("Studia", 80, 210);
  f.textAlign = "right";
  f.fillStyle = "#ffffff88";
  f.font = `500 30px ${font}`;
  f.fillText("STUDY BUDDY", W - 80, 210);

  f.drawImage(avatar, (W - 560) / 2, 290, 560, 560);

  f.textAlign = "center";
  f.fillStyle = "#ffffff";
  fitText(f, buddy.name, W - 160, 128, 700, font);
  f.fillText(buddy.name, W / 2, 1010);

  if (personality) {
    f.font = `500 42px ${font}`;
    f.fillStyle = color;
    f.fillText(personality.label, W / 2, 1090);
    const sub = personality.id === "custom" ? buddy.description : personality.blurb;
    f.font = `400 34px ${font}`;
    f.fillStyle = "#ffffffaa";
    wrap(f, sub, W - 200, 2).forEach((l, i) => f.fillText(l, W / 2, 1150 + i * 46));
  }

  f.strokeStyle = "#ffffff22";
  f.lineWidth = 2;
  f.beginPath();
  f.moveTo(80, 1290);
  f.lineTo(W - 80, 1290);
  f.stroke();
  f.font = `500 30px ${font}`;
  f.fillStyle = "#ffffff77";
  f.textAlign = "left";
  f.fillText(`ID ${idCode(buddy)}`, 80, 1360);
  f.textAlign = "right";
  f.fillText(new Date().getFullYear().toString(), W - 80, 1360);

  /* ---- back ---- */
  const [back, b] = canvas(W, H);
  const bg = b.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, color);
  bg.addColorStop(1, "#0a0a0a");
  b.fillStyle = bg;
  b.fillRect(0, 0, W, H);
  b.textAlign = "center";
  b.fillStyle = "#ffffff";
  b.font = `700 170px ${font}`;
  b.fillText("Studia", W / 2, H / 2 + 40);
  b.font = `500 38px ${font}`;
  b.fillStyle = "#ffffffcc";
  b.fillText("your study companion", W / 2, H / 2 + 120);

  /* ---- strap: "STUDIA" printed along the band ---- */
  const [strap, s] = canvas(2048, 192);
  s.fillStyle = "#101010";
  s.fillRect(0, 0, 2048, 192);
  s.font = `700 84px ${font}`;
  s.textBaseline = "middle";
  s.textAlign = "left";
  const word = "STUDIA";
  const gap = 90;
  const step = s.measureText(word).width + gap;
  for (let x = 30, i = 0; x < 2048; x += step, i++) {
    s.fillStyle = i % 2 ? "#ffffff" : color;
    s.fillText(word, x, 100);
  }

  return {
    front: front.toDataURL("image/png"),
    back: back.toDataURL("image/png"),
    strap: strap.toDataURL("image/png"),
  };
}

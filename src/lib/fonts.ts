import {
  Bricolage_Grotesque,
  Caveat,
  DM_Serif_Display,
  Fraunces,
  Montserrat,
  Geist_Mono,
  Instrument_Serif,
  JetBrains_Mono,
  Syne,
  Unbounded,
} from "next/font/google";

export const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"] });
export const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

// Fonts the "Studia" preloader cycles through.
const instrument = Instrument_Serif({ weight: "400", subsets: ["latin"] });
const syne = Syne({ weight: "700", subsets: ["latin"] });
const fraunces = Fraunces({ weight: "600", subsets: ["latin"] });
const bricolage = Bricolage_Grotesque({ weight: "700", subsets: ["latin"] });
const jetbrains = JetBrains_Mono({ weight: "500", subsets: ["latin"] });
const unbounded = Unbounded({ weight: "600", subsets: ["latin"] });
const dmSerif = DM_Serif_Display({ weight: "400", subsets: ["latin"] });
const caveat = Caveat({ weight: "700", subsets: ["latin"] });

export const preloaderFonts = [
  instrument.className,
  syne.className,
  fraunces.className,
  jetbrains.className,
  caveat.className,
  unbounded.className,
  dmSerif.className,
  bricolage.className,
  montserrat.className,
];

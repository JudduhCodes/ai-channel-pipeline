// Visual styles for the channel. Pick one with `brand: style:` in config/channel.yaml.
import React, { createContext, useContext } from "react";
import { loadFont as inter } from "@remotion/google-fonts/Inter";
import { loadFont as plexMono } from "@remotion/google-fonts/IBMPlexMono";
import { loadFont as plexSans } from "@remotion/google-fonts/IBMPlexSans";
import { loadFont as specialElite } from "@remotion/google-fonts/SpecialElite";
import { loadFont as playfair } from "@remotion/google-fonts/PlayfairDisplay";
import { loadFont as franklin } from "@remotion/google-fonts/LibreFranklin";
import { loadFont as anton } from "@remotion/google-fonts/Anton";
import { loadFont as grotesk } from "@remotion/google-fonts/SpaceGrotesk";
import { loadFont as barlow } from "@remotion/google-fonts/BarlowCondensed";
import { loadFont as jetbrains } from "@remotion/google-fonts/JetBrainsMono";

const latin = { subsets: ["latin" as const] };
const F = {
  inter: inter("normal", { weights: ["400", "600", "800"], ...latin }).fontFamily,
  plexMono: plexMono("normal", { weights: ["400", "600", "700"], ...latin }).fontFamily,
  plexSans: plexSans("normal", { weights: ["400", "600", "700"], ...latin }).fontFamily,
  typewriter: specialElite("normal", { weights: ["400"], ...latin }).fontFamily,
  playfair: playfair("normal", { weights: ["700", "900"], ...latin }).fontFamily,
  franklin: franklin("normal", { weights: ["400", "600", "800"], ...latin }).fontFamily,
  anton: anton("normal", { weights: ["400"], ...latin }).fontFamily,
  grotesk: grotesk("normal", { weights: ["400", "500", "700"], ...latin }).fontFamily,
  barlow: barlow("normal", { weights: ["500", "600", "700"], ...latin }).fontFamily,
  jetbrains: jetbrains("normal", { weights: ["400", "500", "700"], ...latin }).fontFamily,
};

// Newspaper headlines on clippings.
export const SERIF = F.playfair;

export type Theme = {
  id: string;
  dark: boolean;
  base: string; // page color
  text: string;
  muted: string;
  accent: string; // main highlight
  accent2: string; // second highlight
  ink: string; // bars, rules
  display: string;
  displayWeight: number;
  upper: boolean; // headlines in capitals
  tracking: number; // headline letter spacing
  body: string;
  mono: string;
  texture: "glow" | "paper" | "newsprint" | "grain" | "grid";
  caption: "dim" | "highlighter" | "underline" | "kinetic";
  captionFont: "display" | "body";
  footage: "fullbleed" | "photo" | "mono" | "window";
  chapterLabel: (n: number) => string;
  radius: number;
};

const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const themes: Record<string, Theme> = {
  // JD's direction (Dec 3): the case-file idea on a dark, techy desk. Grid and crosshairs,
  // evidence in windows and on paper, condensed capitals, cyan for data, red for what matters.
  evidence: {
    id: "evidence", dark: true, base: "#0E1012", text: "#E8E5DE", muted: "#7E838A", accent: "#E5484D", accent2: "#6CC4F0",
    ink: "#3C6D8E", display: F.barlow, displayWeight: 700, upper: true, tracking: 1, body: F.plexSans, mono: F.jetbrains,
    texture: "grid", caption: "dim", captionFont: "body", footage: "window",
    chapterLabel: (n) => `Exhibit ${letters[(n - 1) % 26]}`, radius: 6,
  },
  // The first test look. Kept for comparison.
  midnight: {
    id: "midnight", dark: true, base: "#0B1220", text: "#F3F5F9", muted: "#93A0B8", accent: "#4FD1C5", accent2: "#F6AD55",
    ink: "#4FD1C5", display: F.inter, displayWeight: 800, upper: false, tracking: -1, body: F.inter, mono: F.inter,
    texture: "glow", caption: "dim", captionFont: "display", footage: "fullbleed", chapterLabel: (n) => `Chapter ${n}`, radius: 8,
  },
  // Evidence on a desk: paper, typewriter, highlighter, red stamps. Chapters are exhibits.
  casefile: {
    id: "casefile", dark: false, base: "#ECE4D3", text: "#1C1A17", muted: "#6B6357", accent: "#B3261E", accent2: "#F5D547",
    ink: "#1C1A17", display: F.plexMono, displayWeight: 700, upper: true, tracking: 1, body: F.plexSans, mono: F.typewriter,
    texture: "paper", caption: "highlighter", captionFont: "body", footage: "photo",
    chapterLabel: (n) => `Exhibit ${letters[(n - 1) % 26]}`, radius: 0,
  },
  // A front page: big serif headlines, black and white, one hot color.
  newsprint: {
    id: "newsprint", dark: false, base: "#F4F1EA", text: "#0E0E0E", muted: "#5C5C5C", accent: "#FF4A1C", accent2: "#0E0E0E",
    ink: "#0E0E0E", display: F.playfair, displayWeight: 900, upper: false, tracking: -1.5, body: F.franklin, mono: F.franklin,
    texture: "newsprint", caption: "underline", captionFont: "display", footage: "mono",
    chapterLabel: (n) => `Part ${["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"][n - 1] ?? n}`, radius: 0,
  },
  // Loud and modern: black, acid green, huge condensed capitals, film grain.
  signal: {
    id: "signal", dark: true, base: "#0A0A0A", text: "#F2F2EE", muted: "#8A8A85", accent: "#C8F031", accent2: "#FF5FA2",
    ink: "#C8F031", display: F.anton, displayWeight: 400, upper: true, tracking: 1, body: F.grotesk, mono: F.grotesk,
    texture: "grain", caption: "kinetic", captionFont: "display", footage: "fullbleed",
    chapterLabel: (n) => String(n).padStart(2, "0"), radius: 2,
  },
};

export const ThemeContext = createContext<Theme>(themes.evidence);
export const useTheme = () => useContext(ThemeContext);
export const ThemeProvider: React.FC<{ id?: string; children: React.ReactNode }> = ({ id, children }) =>
  React.createElement(ThemeContext.Provider, { value: themes[id ?? ""] ?? themes.evidence }, children);

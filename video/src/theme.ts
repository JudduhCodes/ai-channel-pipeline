import { loadFont } from "@remotion/google-fonts/Inter";

export const { fontFamily } = loadFont("normal", { weights: ["400", "600", "800"], subsets: ["latin"] });

export const theme = {
  bg: "#0B1220",
  bg2: "#13203A",
  panel: "rgba(255,255,255,0.05)",
  text: "#F3F5F9",
  muted: "#93A0B8",
  accent: "#4FD1C5", // teal
  accent2: "#F6AD55", // amber, for the highlighted value
  danger: "#FC8181",
};

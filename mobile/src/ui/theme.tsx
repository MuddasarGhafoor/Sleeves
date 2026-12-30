import { createContext, use, useCallback, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import * as SystemUI from "expo-system-ui";
import type { NoteColor, PlaceColor } from "@/lib/vault/model";
import { getSetting, setSetting } from "~/device/storage";

/** The colors of the website (app/globals.css), worked out for the phone, which doesn't know oklch. */

const LIGHT = {
  brand: "#7268d6",
  brandText: "#5146b5",
  brandSoft: "rgba(114,104,214,0.2)",
  background: "#f9fafb",
  text: "#181b1f",
  card: "#ffffff",
  popover: "#ffffff",
  primary: "#222630",
  onPrimary: "#f9fafb",
  muted: "#eef0f3",
  mutedText: "#5f636a",
  accent: "#e8edf5",
  destructive: "#c9302d",
  border: "#dee0e3",
  input: "#d2d4d8",
  /** Lines and presses on top of any note color */
  line: "rgba(24,27,31,0.1)",
  press: "rgba(24,27,31,0.07)",
  ring: "#6b86b3",
  shade: "rgba(10,12,16,0.4)",
};
export type Colors = typeof LIGHT;
const DARK: Colors = {
  brand: "#7268d6",
  brandText: "#b9b2ff",
  brandSoft: "rgba(114,104,214,0.28)",
  background: "#101214",
  text: "#e9ebee",
  card: "#18191d",
  popover: "#1c1e22",
  primary: "#e5e8ec",
  onPrimary: "#181b1f",
  muted: "#232529",
  mutedText: "#9ea2a8",
  accent: "#272c32",
  destructive: "#f2716c",
  border: "rgba(255,255,255,0.1)",
  input: "rgba(255,255,255,0.15)",
  line: "rgba(255,255,255,0.1)",
  press: "rgba(255,255,255,0.08)",
  ring: "#7391bf",
  shade: "rgba(0,0,0,0.6)",
};
/** While the private notes are open, everything is softly purple. */
const PRIVATE_LIGHT: Partial<Colors> = { background: "#f3f1fd", border: "#ddd8f5", input: "#cfc8f0", muted: "#e8e4fa", accent: "#dfdaf8" };
const PRIVATE_DARK: Partial<Colors> = { background: "#17142a", card: "#201c3b", popover: "#252044", muted: "#2a254c", accent: "#2f2958" };

type Named = Exclude<NoteColor, "none">;
const NOTES: Record<"light" | "dark", Record<Named, string>> = {
  light: { red: "#ffe4e2", orange: "#ffe7d7", yellow: "#f4edd3", green: "#dff4df", teal: "#d3f5f2", blue: "#daf0ff", purple: "#f0e8ff", gray: "#e8e9ec" },
  dark: { red: "#442928", orange: "#412c1e", yellow: "#383119", green: "#253725", teal: "#163836", blue: "#203445", purple: "#352d43", gray: "#2c2e31" },
};
const DOTS: Record<Named, string> = {
  red: "#e94f55",
  orange: "#e87f25",
  yellow: "#e0b52c",
  green: "#47ab4f",
  teal: "#25aea7",
  blue: "#2389e2",
  purple: "#9563dd",
  gray: "#83868c",
};

export type ThemeChoice = "system" | "light" | "dark";
type Theme = {
  colors: Colors;
  dark: boolean;
  choice: ThemeChoice;
  choose: (choice: ThemeChoice) => void;
  /** The background of a note */
  note: (color: NoteColor) => string;
  /** The strong color of a folder or category. null = it has none. */
  dot: (color: PlaceColor | undefined) => string | null;
};

const ThemeContext = createContext<Theme | null>(null);

export function useTheme(): Theme {
  const theme = use(ThemeContext);
  if (!theme) throw new Error("useTheme needs a ThemeProvider.");
  return theme;
}
export const useColors = () => useTheme().colors;

export function ThemeProvider({ isPrivate, children }: { isPrivate: boolean; children: React.ReactNode }) {
  const system = useColorScheme();
  const [choice, setChoice] = useState<ThemeChoice>("system");
  useEffect(() => {
    getSetting("theme").then(
      (saved) => (saved === "light" || saved === "dark") && setChoice(saved),
      () => {},
    );
  }, []);
  const dark = (choice === "system" ? system : choice) === "dark";
  const choose = useCallback((next: ThemeChoice) => {
    setChoice(next);
    void setSetting("theme", next === "system" ? null : next);
  }, []);

  const theme = useMemo<Theme>(() => {
    const colors = { ...(dark ? DARK : LIGHT), ...(isPrivate && (dark ? PRIVATE_DARK : PRIVATE_LIGHT)) };
    return {
      colors,
      dark,
      choice,
      choose,
      note: (color) => (color === "none" ? colors.card : NOTES[dark ? "dark" : "light"][color]),
      dot: (color) => (!color || color === "none" ? null : color.startsWith("#") ? readable(color, dark) : DOTS[color as Named]),
    };
  }, [dark, isPrivate, choice, choose]);

  // Behind everything, seen for a moment when the keyboard opens.
  useEffect(() => void SystemUI.setBackgroundColorAsync(theme.colors.background).catch(() => {}), [theme.colors.background]);
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}

/** A color someone picked, kept readable on a light and on a dark background. */
function readable(color: string, dark: boolean): string {
  const [hue, saturation, lightness] = toHsl(color);
  return `hsl(${hue}, ${saturation}%, ${dark ? Math.max(lightness, 45) : Math.min(lightness, 62)}%)`;
}

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = channels(hex);
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  const [lightness, range] = [(max + min) / 2, max - min];
  if (range === 0) return [0, 0, Math.round(lightness * 100)];
  const hue = max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return [Math.round(hue * 60), Math.round((range / (1 - Math.abs(2 * lightness - 1))) * 100), Math.round(lightness * 100)];
}

/** For the color selector: hue 0-360, saturation and brightness 0-1. */
export function toHsv(hex: string): { h: number; s: number; v: number } {
  const [r, g, b] = channels(hex);
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  const range = max - min;
  const hue = range === 0 ? 0 : max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return { h: hue * 60, s: max === 0 ? 0 : range / max, v: max };
}
export function fromHsv({ h, s, v }: { h: number; s: number; v: number }): `#${string}` {
  const part = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, "0");
  };
  return `#${part(5)}${part(3)}${part(1)}`;
}

/** 0.25 -> a quarter as strong */
export const faded = (color: string, amount: number) =>
  color.startsWith("#") ? color + Math.round(amount * 255).toString(16).padStart(2, "0") : color.replace("hsl(", "hsla(").replace(")", `, ${amount})`);

/** Turns what a browser says about itself into words: "Chrome on Windows". The first match counts. */

import { appName } from "../site.ts";

const BROWSERS: [RegExp, string][] = [
  // The phone app (mobile/src/device/api.ts)
  [/PhoneApp\//, `${appName} app`],
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];
const SYSTEMS: [RegExp, string, "phone" | "computer"][] = [
  [/iPhone/, "iPhone", "phone"],
  [/iPad/, "iPad", "phone"],
  [/Android/, "Android", "phone"],
  [/Windows/, "Windows", "computer"],
  [/CrOS/, "Chromebook", "computer"],
  [/Macintosh|Mac OS X/, "Mac", "computer"],
  [/Linux/, "Linux", "computer"],
];

export function describeDevice(agent: string): { name: string; kind: "phone" | "computer" } {
  const browser = BROWSERS.find(([pattern]) => pattern.test(agent))?.[1];
  const [, system, kind] = SYSTEMS.find(([pattern]) => pattern.test(agent)) ?? [null, null, "computer" as const];
  return { name: browser && system ? `${browser} on ${system}` : (browser ?? system ?? "Unknown device"), kind };
}

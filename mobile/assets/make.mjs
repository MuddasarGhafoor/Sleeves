// Draws the app's pictures from the website's logo: node assets/make.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const website = createRequire(new URL("../../package.json", import.meta.url));
const sharp = createRequire(website.resolve("next/package.json"))("sharp");
const inner = readFileSync(new URL("../../app/icon.svg", import.meta.url), "utf8").replace(/^<svg[^>]*>|<\/svg>\s*$/g, "");

/** `size` = how much of the picture the logo takes. The logo is 28 units wide. */
const picture = (drawing, part, background = "") => {
  const box = 28 / part;
  const start = 16 - box / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${start} ${start} ${box} ${box}" fill="none">${background && `<rect x="${start}" y="${start}" width="${box}" height="${box}" fill="${background}"/>`}${drawing}</svg>`;
};
const PAGE = "M8.5 2.5H20l8 8V25a4.5 4.5 0 0 1-4.5 4.5h-15A4.5 4.5 0 0 1 4 25V7a4.5 4.5 0 0 1 4.5-4.5z";
const keyhole = (color) => `<circle cx="16" cy="15.3" r="4.1" fill="${color}"/><path stroke="${color}" stroke-width="3.6" stroke-linecap="round" d="M16 15.3v7.3"/>`;
/** On the purple of the icon, the page itself is white. */
const onPurple = `<path fill="#fff" d="${PAGE}"/><path fill="#c9c4f2" d="M20 2.5l8 8h-5.5A2.5 2.5 0 0 1 20 8z"/>${keyhole("#7268d6")}`;
/** One color, with the keyhole cut out: Android gives it the color. */
const flat = `<defs><mask id="hole"><rect width="32" height="32" fill="#fff"/>${keyhole("#000")}</mask></defs><path fill="#fff" mask="url(#hole)" d="${PAGE}"/>`;

const draw = (name, size, svg) =>
  sharp(Buffer.from(svg), { density: 2000 }).resize(size, size).png({ compressionLevel: 9 }).toFile(fileURLToPath(new URL(name, import.meta.url)));
await Promise.all([
  draw("icon.png", 1024, picture(onPurple, 0.62, "#7268d6")),
  // Android cuts the icon in a shape: everything stays in the middle.
  draw("icon-foreground.png", 1024, picture(onPurple, 0.46)),
  draw("icon-monochrome.png", 1024, picture(flat, 0.46)),
  draw("notification.png", 96, picture(flat, 0.92)),
  draw("splash.png", 480, picture(inner, 0.98)),
]);

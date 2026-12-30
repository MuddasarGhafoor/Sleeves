// Makes the page for writing notes into one text the app can carry: src/note/editor-page.ts.
// Run `pnpm editor` after a change in this folder.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFile(join(here, name), "utf8");
const require = createRequire(import.meta.url);

const { outputFiles } = await build({
  entryPoints: [join(here, "page.ts")],
  bundle: true,
  minify: true,
  write: false,
  format: "iife",
  // Also phones with an older web part of Android
  target: "chrome91",
  legalComments: "none",
  define: { "process.env.NODE_ENV": '"production"' },
});
// A closing tag inside the code would end the script too early.
const script = outputFiles[0].text.trim().replaceAll("</script", "<\\/script");
const font = await readFile(require.resolve("@fontsource-variable/geist/files/geist-latin-wght-normal.woff2"));
const style = (await read("style.css")).replace("__FONT__", `data:font/woff2;base64,${font.toString("base64")}`);

const hash = createHash("sha256").update(script).digest("base64");
// No internet, no pictures, and only this one script.
const policy = `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src data:`;
const html = (await read("index.html"))
  .replace("__POLICY__", () => policy)
  .replace(/\s*__STYLE__\s*/, () => style)
  .replace(/\s*__SCRIPT__\s*/, () => script);

await writeFile(
  join(here, "../src/note/editor-page.ts"),
  `// Made by editor/build.mjs. Change the files in editor/ and run "pnpm editor".\nexport const EDITOR_PAGE = ${JSON.stringify(html)};\n`,
);
console.log(`The page for notes is ready: ${Math.round(html.length / 1024)} KB`);

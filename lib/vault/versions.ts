import { isEmptyNote, noteText, type Note, type VaultItem } from "./model.ts";

/**
 * Older versions of a note: what it said before a change. The server keeps them, locked, and only
 * gives them when someone asks; nothing of it is stored on the devices.
 */

export const VERSIONS_PER_NOTE = 5;
export const VERSION_DAYS = 30;

export type NoteVersion = { revision: number; note: Note };

/** A text left alone for this long is finished, not half of a sentence. */
const PAUSE = 10 * 60 * 1000;
/** Losing this many letters at once, and more than half of the note, looks like an accident. */
const BIG_LOSS = 40;

const textOf = ({ title, kind, body, rich, items }: Note) => ({ title, kind, body, rich: rich ?? null, items });
export const sameText = (a: Note, b: Note) => JSON.stringify(textOf(a)) === JSON.stringify(textOf(b));

/**
 * Is the old text worth keeping when `after` takes its place? "hour" = unless that was done in the
 * last hour, "now" = in any case.
 */
export function keepBefore(before: VaultItem | null, after: VaultItem | null): "hour" | "now" | undefined {
  if (before?.type !== "note" || after?.type !== "note" || isEmptyNote(before) || sameText(before, after)) return undefined;
  const old = fullText(before);
  const lost = old.length - sharedLength(old, fullText(after));
  if (lost >= BIG_LOSS && lost > old.length / 2) return "now";
  return after.updatedAt - before.updatedAt >= PAUSE ? "hour" : undefined;
}

const fullText = (note: Note) => `${note.title}\n${noteText(note)}`;

/** How much is the same at the start and at the end */
function sharedLength(a: string, b: string): number {
  const most = Math.min(a.length, b.length);
  let start = 0;
  while (start < most && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < most - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  return start + end;
}

/** The note with the text of an older version. Its category, color and so on stay as they are now. */
export const withTextOf = (note: Note, older: Note): Note => ({
  ...note,
  ...textOf(older),
  titles: older.titles || note.titles ? { ...older.titles, ...note.titles } : undefined,
  preview: note.preview ?? older.preview,
  updatedAt: Date.now(),
});

// --- What changed ---------------------------------------------------------------------------

/** "old" = only in the older version, "new" = came later */
export type Part = { text: string; is: "same" | "old" | "new" };

/** Boxes of a checklist, as letters of its text */
export const OPEN_BOX = "\u2610";
export const DONE_BOX = "\u2611";
export const contentOf = (note: Note): string =>
  note.kind === "list" ? note.items.map((item) => `${item.done ? DONE_BOX : OPEN_BOX} ${item.text}`).join("\n") : noteText(note);

/** First by line, then by word inside the lines that changed. */
export function compareText(older: string, now: string): Part[] {
  const parts: Part[] = [];
  const add = (text: string, is: Part["is"]) => {
    const last = parts.at(-1);
    if (!text) return;
    if (last?.is === is) last.text += text;
    else parts.push({ text, is });
  };
  for (const block of compare(splitLines(older), splitLines(now), (line) => line.replace(/\n$/, ""))) {
    if (block.same) add(block.same.join(""), "same");
    else if (block.old.length === 0 || block.new.length === 0) {
      add(block.old.join(""), "old");
      add(block.new.join(""), "new");
    } else {
      const [before, after] = [block.old.join(""), block.new.join("")];
      const words = compare(splitWords(before), splitWords(after), (word) => (word === "\n" ? word : word.trim()));
      const shared = words.reduce((sum, part) => sum + (part.same ? part.same.join("").trim().length : 0), 0);
      // Two different lines: a few words they happen to share would only make a mess.
      if (shared < Math.min(before.length, after.length) * 0.5) {
        add(before.endsWith("\n") ? before : `${before}\n`, "old");
        add(after, "new");
      } else {
        for (const part of words) {
          if (part.same) add(part.same.join(""), "same");
          else {
            add(part.old.join(""), "old");
            add(part.new.join(""), "new");
          }
        }
      }
    }
  }
  return parts;
}

const splitLines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
/** Each word with the spaces after it */
const splitWords = (text: string) => text.match(/\n|[^\S\n]+|\S+[^\S\n]*/g) ?? [];

/** More steps than this would make a phone wait. */
const MAX_STEPS = 2_000_000;

type Block = { same: string[]; old?: never; new?: never } | { same?: never; old: string[]; new: string[] };

/** The longest list of pieces that both have, in order, and what is between them. */
function compare(a: string[], b: string[], keyOf: (piece: string) => string): Block[] {
  const [x, y] = [a.map(keyOf), b.map(keyOf)];
  let start = 0;
  while (start < x.length && start < y.length && x[start] === y[start]) start += 1;
  let end = 0;
  while (end < x.length - start && end < y.length - start && x[x.length - 1 - end] === y[y.length - 1 - end]) end += 1;
  const [rows, columns] = [x.length - start - end, y.length - start - end];

  const blocks: Block[] = [];
  const pushSame = (i: number, j: number) => {
    // The last line has no line break at its end; the other version can have one there.
    const piece = a[i].length > b[j].length ? a[i] : b[j];
    const last = blocks.at(-1);
    if (last?.same) last.same.push(piece);
    else blocks.push({ same: [piece] });
  };
  const pushOther = (side: "old" | "new", piece: string) => {
    let last = blocks.at(-1);
    if (!last?.old) blocks.push((last = { old: [], new: [] }));
    last[side].push(piece);
  };

  for (let i = 0; i < start; i += 1) pushSame(i, i);
  if (rows * columns > MAX_STEPS) {
    for (let i = 0; i < rows; i += 1) pushOther("old", a[start + i]);
    for (let j = 0; j < columns; j += 1) pushOther("new", b[start + j]);
  } else {
    const width = columns + 1;
    const best = new Uint32Array((rows + 1) * width);
    for (let i = rows - 1; i >= 0; i -= 1) {
      for (let j = columns - 1; j >= 0; j -= 1) {
        best[i * width + j] =
          x[start + i] === y[start + j] ? best[(i + 1) * width + j + 1] + 1 : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
      }
    }
    let [i, j] = [0, 0];
    while (i < rows || j < columns) {
      if (i < rows && j < columns && x[start + i] === y[start + j]) pushSame(start + i++, start + j++);
      else if (j >= columns || (i < rows && best[(i + 1) * width + j] >= best[i * width + j + 1])) pushOther("old", a[start + i++]);
      else pushOther("new", b[start + j++]);
    }
  }
  for (let k = end; k > 0; k -= 1) pushSame(a.length - k, b.length - k);
  return blocks;
}

/** "12 words added, 3 removed" since that version */
export function describeChanges(older: Note, now: Note): string {
  const parts = [...compareText(older.title, now.title), ...compareText(contentOf(older), contentOf(now))];
  const count = (is: Part["is"]) =>
    parts.filter((part) => part.is === is).reduce((sum, part) => sum + (part.text.match(/\S+/g) ?? []).filter((word) => word !== OPEN_BOX && word !== DONE_BOX).length, 0);
  const [added, removed] = [count("new"), count("old")];
  const words = (number: number) => `${number} ${number === 1 ? "word" : "words"}`;
  if (added && removed) return `${words(added)} added, ${removed} removed`;
  if (added || removed) return `${words(added || removed)} ${added ? "added" : "removed"}`;
  return older.kind === "list" && now.kind === "list" ? "Other boxes checked" : "Other formatting";
}

/** Without those that say the same as the note now or as the one after them. */
export function differentVersions(now: Note, versions: NoteVersion[]): NoteVersion[] {
  let next = now;
  return versions.filter(({ note }) => {
    if (isEmptyNote(note) || sameText(note, next) || sameText(note, now)) return false;
    next = note;
    return true;
  });
}

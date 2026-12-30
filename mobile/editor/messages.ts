import type { Note } from "../../lib/vault/model";
import type { RichNode } from "../../lib/vault/rich";

/** What the app and the page for writing notes say to each other. */

export type OpenNote = Pick<Note, "id" | "kind" | "title" | "body" | "items"> & { rich: RichNode | null };
export type Look = { text: string; muted: string; brand: string; selected: string; scale: number };
export type Command = "h1" | "h2" | "bold" | "italic" | "underline" | "strike" | "bullets" | "numbers" | "clear";
export type Marks = Record<Exclude<Command, "clear">, boolean>;

export type ToPage =
  | { type: "show"; note: OpenNote; editable: boolean; focus: boolean; look: Look }
  | { type: "look"; look: Look }
  | { type: "run"; command: Command }
  | { type: "clear" };

export type FromPage =
  | { type: "ready" }
  /** The note is on the screen */
  | { type: "shown"; id: string }
  | ({ type: "change" } & Omit<OpenNote, "kind">)
  | { type: "marks"; marks: Marks }
  /** Someone touched it or typed */
  | { type: "used" };

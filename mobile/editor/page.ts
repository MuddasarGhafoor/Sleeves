import { Editor } from "@tiptap/core";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import { Slice } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import type { ChecklistItem } from "../../lib/vault/model";
import { fromEditor, richToText, textToRich, type RichNode } from "../../lib/vault/rich";
import type { Command, FromPage, Look, OpenNote, ToPage } from "./messages";

/**
 * The page in which a note is written: its title, and the text or the checklist. Android has no
 * text field that knows headings and lists, so this is a small web page inside the app. It has no
 * internet (see its Content-Security-Policy) and keeps nothing: the app gives it the open note.
 */

/** Stays under the limit for one locked note (MAX_SEALED), also in Urdu and other scripts. */
const MAX_LENGTH = 90_000;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const page = $("note");
const title = $<HTMLTextAreaElement>("title");
const textBox = $("text");
const listBox = $("list");

type Phone = { ReactNativeWebView?: { postMessage: (message: string) => void } };
function tell(message: FromPage) {
  const words = JSON.stringify(message);
  const phone = (window as Phone).ReactNativeWebView;
  if (phone) phone.postMessage(words);
  else window.parent.postMessage(words, "*");
}

let note: OpenNote | null = null;
let canEdit = true;
/** What the editor shows, to notice changes that come from outside */
let shown = { body: "", rich: null as RichNode | null };

const editor = new Editor({
  element: textBox,
  injectCSS: false,
  extensions: [
    StarterKit.configure({ heading: { levels: [1, 2] }, blockquote: false, code: false, codeBlock: false, horizontalRule: false, link: false, trailingNode: false }),
    Placeholder.configure({ placeholder: "Write a note or paste a link" }),
    CharacterCount.configure({ limit: MAX_LENGTH }),
  ],
  editorProps: {
    attributes: { "aria-label": "Note" },
    // Every line stays its own line, also empty ones, both when pasting and when copying.
    clipboardTextParser: (text, _context, _plain, view) => {
      const doc = view.state.schema.nodeFromJSON(textToRich(text.replace(/\r\n?/g, "\n")));
      return new Slice(doc.content, 1, 1);
    },
    clipboardTextSerializer: (slice) => richToText({ type: "doc", content: slice.content.toJSON() ?? [] }),
  },
  onUpdate: () => {
    if (!note) return;
    shown = fromEditor(editor.getJSON() as RichNode);
    Object.assign(note, shown);
    changed();
  },
  onTransaction: () => tellMarks(),
});

const changed = () => note && tell({ type: "change", id: note.id, title: note.title, body: note.body, rich: note.rich, items: note.items });

let marks = "";
function tellMarks() {
  if (!note) return;
  const next = {
    h1: editor.isActive("heading", { level: 1 }),
    h2: editor.isActive("heading", { level: 2 }),
    bold: editor.isActive("bold"),
    italic: editor.isActive("italic"),
    underline: editor.isActive("underline"),
    strike: editor.isActive("strike"),
    bullets: editor.isActive("bulletList"),
    numbers: editor.isActive("orderedList"),
  };
  const words = JSON.stringify(next);
  if (words === marks) return;
  marks = words;
  tell({ type: "marks", marks: next });
}

const COMMANDS: Record<Command, () => void> = {
  h1: () => chain().toggleHeading({ level: 1 }).run(),
  h2: () => chain().toggleHeading({ level: 2 }).run(),
  bold: () => chain().toggleBold().run(),
  italic: () => chain().toggleItalic().run(),
  underline: () => chain().toggleUnderline().run(),
  strike: () => chain().toggleStrike().run(),
  bullets: () => chain().toggleBulletList().run(),
  numbers: () => chain().toggleOrderedList().run(),
  clear: () => chain().unsetAllMarks().clearNodes().run(),
};
const chain = () => editor.chain().focus();

/** A field as high as its text */
function fit(field: HTMLTextAreaElement) {
  field.style.height = "0";
  field.style.height = `${field.scrollHeight}px`;
}
const oneLine = (field: HTMLTextAreaElement) => {
  if (!field.value.includes("\n")) return;
  const at = field.selectionStart;
  field.value = field.value.replace(/\n/g, " ");
  field.setSelectionRange(at, at);
};

title.addEventListener("input", () => {
  oneLine(title);
  fit(title);
  if (!note) return;
  note.title = title.value;
  changed();
});
title.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  if (note?.kind === "text") editor.commands.focus("start");
  else listBox.querySelector("textarea")?.focus();
});

// --- The checklist ----------------------------------------------------------------------------

const CHECK = `<span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>`;
const CROSS = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
const PLUS = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14M12 5v14"/></svg>`;

const rows = new Map<string, HTMLElement>();
const field = (id: string) => rows.get(id)?.querySelector("textarea");

const setItems = (items: ChecklistItem[]) => {
  if (!note) return;
  note.items = items;
  drawItems();
  changed();
};
const setItem = (id: string, part: Partial<ChecklistItem>) => setItems(note!.items.map((item) => (item.id === id ? { ...item, ...part } : item)));
function addItem(index: number, text = "") {
  const item = { id: newId(), text, done: false };
  setItems(note!.items.toSpliced(index, 0, item));
  field(item.id)?.focus();
  field(item.id)?.setSelectionRange(0, 0);
}
function removeItem(id: string) {
  const index = note!.items.findIndex((item) => item.id === id);
  // Moved first, so the keyboard stays open.
  const next = note!.items[index - 1] ?? note!.items[index + 1];
  if (document.activeElement === field(id) && next) field(next.id)?.focus();
  setItems(note!.items.toSpliced(index, 1));
}
/** randomUUID only works on pages with an address. */
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

const add = document.createElement("button");
add.id = "add";
add.type = "button";
add.innerHTML = `${PLUS}<span>Add item</span>`;
add.addEventListener("click", () => addItem(note!.items.length));

function makeRow(id: string) {
  const row = document.createElement("div");
  row.className = "item";
  row.innerHTML = `<button type="button" class="check" role="checkbox">${CHECK}</button><textarea rows="1" aria-label="List item" enterkeyhint="next"></textarea><button type="button" class="remove" aria-label="Remove item">${CROSS}</button>`;
  const [check, input, remove] = row.children as unknown as [HTMLButtonElement, HTMLTextAreaElement, HTMLButtonElement];
  const isDone = () => row.classList.contains("done");
  check.addEventListener("click", () => canEdit && setItem(id, { done: !isDone() }));
  remove.addEventListener("click", () => removeItem(id));
  input.addEventListener("input", () => {
    // Pasted lines, and Enter on keyboards that don't tell which key it was.
    const [first, ...rest] = input.value.split("\n");
    if (rest.length === 0) return setItem(id, { text: input.value });
    const index = note!.items.findIndex((item) => item.id === id);
    const more = rest.map((text) => ({ id: newId(), text, done: false }));
    setItems(note!.items.toSpliced(index, 1, { ...note!.items[index], text: first }, ...more));
    field(more[more.length - 1].id)?.focus();
  });
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    const index = note!.items.findIndex((item) => item.id === id);
    if (event.key === "Enter") {
      event.preventDefault();
      const at = input.selectionStart;
      const after = input.value.slice(at);
      if (after) note!.items[index] = { ...note!.items[index], text: input.value.slice(0, at) };
      addItem(index + 1, after);
    }
    if (event.key === "Backspace" && input.value === "" && note!.items.length > 1) {
      event.preventDefault();
      removeItem(id);
    }
  });
  rows.set(id, row);
  return row;
}

function drawItems() {
  const { items } = note!;
  const ids = new Set(items.map((item) => item.id));
  for (const [id, row] of rows) {
    if (ids.has(id)) continue;
    row.remove();
    rows.delete(id);
  }
  items.forEach((item, index) => {
    const row = rows.get(item.id) ?? makeRow(item.id);
    // Only moved when needed: moving it would take the cursor away.
    if (listBox.children[index] !== row) listBox.insertBefore(row, listBox.children[index] ?? null);
    const [check, input, remove] = row.children as unknown as [HTMLButtonElement, HTMLTextAreaElement, HTMLButtonElement];
    row.classList.toggle("done", item.done);
    check.setAttribute("aria-checked", String(item.done));
    check.setAttribute("aria-label", `Done: ${item.text || "empty item"}`);
    if (input.value !== item.text) input.value = item.text;
    input.readOnly = !canEdit;
    remove.hidden = !canEdit;
    fit(input);
  });
  if (listBox.lastChild !== add) listBox.append(add);
  add.hidden = !canEdit;
}

// --- What the app asks for --------------------------------------------------------------------

function setLook(look: Look) {
  const { style } = document.documentElement;
  for (const [name, value] of Object.entries(look)) style.setProperty(`--${name}`, String(value));
}

function showNote(next: OpenNote, editable: boolean) {
  const same = note?.id === next.id && note.kind === next.kind;
  const turned = note?.id === next.id && !same;
  note = { ...next };
  canEdit = editable;
  page.hidden = false;
  title.readOnly = !editable;
  title.placeholder = editable ? "Title" : "";
  if (title.value !== next.title) title.value = next.title;
  fit(title);
  textBox.hidden = next.kind !== "text";
  listBox.hidden = next.kind !== "list";
  if (editor.isEditable !== editable) editor.setEditable(editable, false);

  if (next.kind === "list") drawItems();
  else {
    rows.clear();
    listBox.replaceChildren();
    if (!same || shown.body !== next.body || JSON.stringify(shown.rich) !== JSON.stringify(next.rich)) {
      shown = { body: next.body, rich: next.rich };
      const { from, to } = editor.state.selection;
      // Undo must not bring back the note that was open before.
      editor.chain().setMeta("addToHistory", same).setContent(next.rich ?? textToRich(next.body), { emitUpdate: false }).run();
      if (!same) resetHistory();
      const end = editor.state.doc.content.size;
      if (same) editor.commands.setTextSelection({ from: Math.min(from, end), to: Math.min(to, end) });
    }
  }
  if (!same) window.scrollTo(0, 0);
  marks = "";
  tellMarks();
  if (turned && editable) focus();
}

/** The same text with a new memory for Undo */
function resetHistory() {
  const { state, view } = editor;
  const fresh = state.plugins;
  view.updateState(state.reconfigure({ plugins: [] }).reconfigure({ plugins: fresh }));
}

function clear() {
  note = null;
  page.hidden = true;
  title.value = "";
  rows.clear();
  listBox.replaceChildren();
  shown = { body: "", rich: null };
  editor.commands.setContent(textToRich(""), { emitUpdate: false });
  resetHistory();
  (document.activeElement as HTMLElement | null)?.blur();
}

function receive(message: ToPage) {
  switch (message.type) {
    case "show":
      setLook(message.look);
      showNote(message.note, message.editable);
      if (message.focus) focus();
      return tell({ type: "shown", id: message.note.id });
    case "look":
      return setLook(message.look);
    case "run":
      return COMMANDS[message.command]?.();
    case "clear":
      return clear();
  }
}
/** The end of the text, or the last line of the list */
function focus() {
  if (note?.kind === "text") editor.commands.focus("end");
  else field(note?.items.at(-1)?.id ?? "")?.focus();
}
(window as unknown as { receive: typeof receive }).receive = receive;
// Only while building the app, in a browser: there the page is in a frame.
if (window.parent !== window) window.addEventListener("message", (event) => event.source === window.parent && receive(JSON.parse(event.data)));

// The keyboard came up: the line someone writes in stays in sight.
window.addEventListener("resize", () => {
  const active = document.activeElement;
  if (active instanceof HTMLTextAreaElement) active.scrollIntoView({ block: "nearest" });
  else if (editor.isFocused) editor.commands.scrollIntoView();
});
// Below the text, a tap also puts the cursor in it.
page.addEventListener("click", (event) => {
  if (event.target === page && canEdit && note?.kind === "text") editor.commands.focus("end");
});
for (const name of ["touchstart", "keydown"]) document.addEventListener(name, () => tell({ type: "used" }), { passive: true });

document.fonts.ready.then(() => {
  if (note) showNote(note, canEdit);
});
tell({ type: "ready" });

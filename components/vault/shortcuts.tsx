"use client";

import { useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Single keys, like in Google Keep. They only work while nobody types and no window or menu is open. */

export const isTyping = (event: KeyboardEvent) =>
  event.isComposing || Boolean((event.target as Element | null)?.closest?.("input, textarea, select, [contenteditable=true]"));

export const isBusy = () => document.querySelector(':is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"])[data-open]') !== null;

/** `keys` has small letters. Returning false lets the browser do its own thing. */
export function useShortcuts(keys: Record<string, () => void | false>) {
  const latest = useRef(keys);
  useEffect(() => {
    latest.current = keys;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || isTyping(event) || isBusy()) return;
      const key = event.key.toLowerCase();
      const name = event.ctrlKey || event.metaKey ? `ctrl+${key}` : key;
      // Holding a key down may only walk through the notes.
      if (event.repeat && name !== "j" && name !== "k") return;
      const run = Object.hasOwn(latest.current, name) ? latest.current[name] : undefined;
      if (run && run() !== false) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

const focusCard = (card?: HTMLElement) => {
  card?.querySelector<HTMLElement>("article > button")?.focus({ preventScroll: true });
  card?.scrollIntoView({ block: "nearest" });
};
const cards = () => [...document.querySelectorAll<HTMLElement>("[data-note-id]")];
/** The card the keyboard is on */
export const focusedNote = () => document.activeElement?.closest<HTMLElement>("[data-note-id]")?.dataset.noteId ?? null;

/** To the next (1) or previous (-1) note, or the first one. */
export function walkNotes(step: 1 | -1) {
  const list = cards();
  const now = list.findIndex((card) => card.contains(document.activeElement));
  const next = list[now === -1 ? 0 : Math.min(Math.max(now + step, 0), list.length - 1)];
  focusCard(next);
}

/** The keyboard stays on the note, or on the one after it when it left the page. Call before the change. */
export function stayOnNote() {
  const id = focusedNote();
  if (!id) return;
  const index = cards().findIndex((card) => card.dataset.noteId === id);
  setTimeout(() => {
    const list = cards();
    if (focusedNote() || isBusy()) return;
    focusCard(list.find((card) => card.dataset.noteId === id) ?? list[Math.min(index, list.length - 1)]);
  }, 50);
}

const GROUPS: [string, [string[], string][]][] = [
  [
    "Anywhere",
    [
      [["/"], "Search"],
      [["C"], "New note"],
      [["L"], "New checklist"],
      [["T"], "New task"],
      [["P"], "Open or lock the private notes"],
      [["?"], "This list"],
    ],
  ],
  [
    "Go to",
    [
      [["1"], "Notes"],
      [["2"], "Tasks"],
      [["3"], "Folders"],
      [["4"], "Categories"],
      [["5"], "Archive"],
      [["6"], "Trash"],
    ],
  ],
  [
    "A note, or all selected ones",
    [
      [["J"], "Next note"],
      [["K"], "Previous note"],
      [["Enter"], "Open"],
      [["X"], "Select"],
      [["Ctrl", "A"], "Select all"],
      [["F"], "Pin"],
      [["E"], "Archive"],
      [["Delete"], "Move to trash"],
    ],
  ],
  [
    "While writing",
    [
      [["Ctrl", "B"], "Bold"],
      [["Ctrl", "I"], "Italic"],
      [["Ctrl", "U"], "Underline"],
      [["Ctrl", "Z"], "Undo"],
      [["Esc"], "Save and close"],
    ],
  ],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85dvh] gap-5 overflow-y-auto p-5 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
        <div className="gap-8 sm:columns-2">
          {GROUPS.map(([title, rows]) => (
            <section key={title} className="mb-5 break-inside-avoid">
              <h3 className="mb-1 text-xs text-muted-foreground">{title}</h3>
              <dl className="divide-y">
                {rows.map(([keys, text]) => (
                  <div key={text} className="flex h-9 items-center justify-between gap-3">
                    <dt>{text}</dt>
                    <dd className="flex gap-1">
                      {keys.map((key) => (
                        <kbd key={key} className="min-w-6 rounded border bg-muted/60 px-1.5 py-0.5 text-center font-sans text-xs">
                          {key}
                        </kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

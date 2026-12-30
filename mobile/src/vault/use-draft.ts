import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { mergeVersions, type Note } from "@/lib/vault/model";
import type { Task } from "@/lib/vault/tasks";
import { useVault } from "~/vault/vault-provider";

const SAVE_DELAY = 400;

/**
 * A note or task while it is open: changes save by themselves, and changes from another device
 * come in. Like components/vault/use-draft.ts on the website, but it can also go from one item to
 * the next, because the editor of notes always stays (note-editor.tsx). `isOpen` = false saves
 * what is left.
 */
export function useDraft<T extends Note | Task>(item: T, isOpen = true) {
  const { commit, watch } = useVault();
  const [state, setDraft] = useState(item);
  const draft = state.id === item.id ? state : item;
  /** The version still to be saved, if any */
  const unsaved = useRef<T | null>(null);
  /** The version we started from: last saved here, or last heard from another device */
  const known = useRef(item);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = useRef(commit);
  useEffect(() => {
    save.current = commit;
  }, [commit]);

  /** `keepOld` = the text before becomes an older version. */
  const flush = useCallback((keepOld = false) => {
    clearTimeout(timer.current);
    if (unsaved.current) {
      known.current = unsaved.current;
      save.current({ save: [unsaved.current] }, keepOld);
    }
    unsaved.current = null;
  }, []);

  const start = useRef(item);
  useEffect(() => {
    start.current = item;
  });
  // Saves what's left when it closes, also with Back. This comes before the effect above gets a
  // new `commit`, so private notes that just locked are still saved as private.
  useEffect(() => {
    if (!isOpen) return;
    known.current = start.current;
    setDraft(start.current);
    return () => flush();
  }, [item.id, isOpen, flush]);

  useEffect(
    () =>
      watch(item.id, (theirs) => {
        if (theirs.type !== item.type) return;
        const ours = unsaved.current;
        const { item: merged, copy } = ours ? mergeVersions(known.current, ours, theirs) : { item: theirs };
        known.current = theirs as T;
        if (ours) unsaved.current = merged as T;
        if (copy) save.current({ save: [copy] });
        setDraft(merged as T);
      }),
    [item.id, item.type, watch],
  );

  // Also when the app is put away.
  useEffect(() => {
    const app = AppState.addEventListener("change", (now) => now !== "active" && flush());
    return () => app.remove();
  }, [flush]);

  const change = useCallback(
    (next: T) => {
      setDraft(next);
      unsaved.current = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => flush(), SAVE_DELAY);
    },
    [flush],
  );
  /** For actions that save it themselves */
  const forget = useCallback(() => {
    clearTimeout(timer.current);
    unsaved.current = null;
  }, []);

  return { draft, change, flush, forget };
}

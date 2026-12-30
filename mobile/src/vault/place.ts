import { useSyncExternalStore } from "react";
import type { View } from "@/lib/vault/model";

/**
 * Where you are in the app: a list of steps, so Back goes through them. Each step remembers how
 * far it was scrolled; a new one starts at the top.
 */
type Step = { id: number; view: View; noteId: string | null; taskId: string | null; scroll: number; private: boolean };

let count = 0;
const step = (part: Partial<Step> = {}): Step => ({ id: ++count, view: { name: "all" }, noteId: null, taskId: null, scroll: 0, private: false, ...part });

let steps: Step[] = [step()];
/** What Back does to the private notes: it locks them (private-door.tsx). */
let onLeavePrivate = () => {};
const listeners = new Set<() => void>();

const here = () => steps[steps.length - 1];
function set(next: Step[]) {
  steps = next;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const viewKey = (view: View) => ("id" in view ? `${view.name}:${view.id}` : view.name);

export const usePlace = () => useSyncExternalStore(subscribe, here, here);

export function goTo(view: View) {
  const now = here();
  if (viewKey(now.view) === viewKey(view) && !now.noteId && !now.taskId) return;
  // The first page is always at the bottom, so Back from anywhere ends there.
  const first = steps.findIndex((item) => item.private === now.private);
  if (view.name === "all") return set([...steps.slice(0, first), step({ private: now.private })]);
  set([...steps, step({ view, private: now.private })]);
}

/** The back arrow: one level up. */
export function goUp(parent: View) {
  const before = steps[steps.length - 2];
  if (before && viewKey(before.view) === viewKey(parent) && before.private === here().private) set(steps.slice(0, -1));
  else set([...steps.slice(0, -1), step({ view: parent, private: here().private })]);
}

/** The phone's Back. False when there is nowhere to go back to. */
export function goBack(): boolean {
  if (steps.length === 1) return false;
  const from = here();
  set(steps.slice(0, -1));
  if (from.private && !here().private) onLeavePrivate();
  return true;
}

export const listOf = (type: "folder" | "category"): View => ({ name: type === "folder" ? "folders" : "categories" });

const open = (part: Pick<Step, "noteId"> | Pick<Step, "taskId">) =>
  // The same step object for the page below, so it stays where it is.
  set([...steps, { ...here(), noteId: null, taskId: null, ...part }]);
export const openNote = (id: string) => open({ noteId: id });
export const openTask = (id: string) => open({ taskId: id });
export const closeNote = () => void (here().noteId && goBack());
export const closeTask = () => void (here().taskId && goBack());

/** How far the page is scrolled, for when someone comes back to it. */
export const noteScroll = (id: number, scroll: number) => {
  for (const item of steps) if (item.id === id) item.scroll = scroll;
};

/** The private notes start on their first page. */
export const enterPrivate = () => set([...steps.filter((item) => !item.private && !item.noteId && !item.taskId), step({ private: true })]);
/** Back to the normal notes, where they were. */
export function leavePrivate() {
  const normal = steps.filter((item) => !item.private);
  if (normal.length < steps.length) set(normal.length > 0 ? normal : [step()]);
}
export const whenLeavingPrivate = (lock: () => void) => void (onLeavePrivate = lock);
/** Another account, or signed out. */
export const resetPlace = () => set([step()]);

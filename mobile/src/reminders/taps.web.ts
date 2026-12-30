import type { About } from "~/reminders/schedule";
export type Tapped = About & { done: boolean; until: number };
export const tapped = (): Tapped | null => null;
export const tapSeen = () => {};
export const listenToTaps = (_run: () => void) => () => {};

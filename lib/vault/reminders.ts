import { lockRecord } from "./crypto.ts";
import { noteText, type Note, type VaultItem } from "./model.ts";
import { addDays, dateOf, taskTitle, type Task } from "./tasks.ts";

/**
 * Reminders of tasks and notes. The server has to wake the phone at the right moment, so it knows
 * when, but not what about: the words go along locked, and public/share-worker.js opens them on
 * the device. From private items it doesn't even get those.
 */

/** Minutes before the time. Without a time there are only 0 and a day, both at 9 in the morning. */
export const BEFORE = [0, 10, 60, 24 * 60] as const;
export const MORNING = "09:00";

/** What the notification shows, locked with the vault key. share-worker.js reads this too. */
export type ReminderText = { kind: "task" | "note"; title: string; date: string; time: string | null; endTime: string | null };
/** Goes to the server together with the locked item. */
export type SealedReminder = { at: number; text: string | null };

/** The moment on this device's clock, in milliseconds */
export function taskReminder({ date, time, remind }: Pick<Task, "date" | "time" | "remind">): number | null {
  if (!date || remind === null || remind === undefined) return null;
  // A day before is the same time of day, also in the night the clock changes.
  if (remind === 24 * 60) return dateOf(addDays(date, -1), time ?? MORNING).getTime();
  return dateOf(date, time ?? MORNING).getTime() - (time ? remind : 0) * 60_000;
}
export const noteReminder = ({ reminder }: Pick<Note, "reminder">): number | null =>
  reminder ? dateOf(reminder.date, reminder.time).getTime() : null;

const MAX_TITLE = 120;
const shorten = (title: string) => (title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1).trimEnd()}…` : title);

/** When it comes and what it says, or null when it shouldn't come (anymore). */
export function reminderOf(item: VaultItem): { at: number; text: ReminderText } | null {
  if (item.type === "task") {
    const at = item.doneAt === null ? taskReminder(item) : null;
    if (at === null) return null;
    return { at, text: { kind: "task", title: shorten(taskTitle(item)), date: item.date!, time: item.time, endTime: item.endTime ?? null } };
  }
  if (item.type !== "note" || item.trashedAt !== null || !item.reminder) return null;
  const words = item.title.trim() || firstWords(item) || "A note";
  return { at: noteReminder(item)!, text: { kind: "note", title: shorten(words), ...item.reminder, endTime: null } };
}

/** `undefined` = it never had one, so the server has nothing to change. */
const hadReminder = (item: VaultItem) =>
  (item.type === "task" && item.remind !== undefined) || (item.type === "note" && item.reminder !== undefined);

/** The item, locked, with its reminder. */
export async function sealItem(key: CryptoKey, item: VaultItem, secret: boolean) {
  const reminder = reminderOf(item);
  const [sealed, text] = await Promise.all([
    lockRecord(key, item.id, item, secret),
    reminder && !secret ? lockRecord(key, `${item.id}/reminder`, reminder.text) : null,
  ]);
  const remind: SealedReminder | null | undefined = reminder ? { at: reminder.at, text } : hadReminder(item) ? null : undefined;
  return { id: item.id, sealed, remind };
}

function firstWords(note: Note): string {
  return noteText(note).split("\n").find((line) => line.trim())?.trim() ?? "";
}

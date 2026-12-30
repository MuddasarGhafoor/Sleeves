import * as Notifications from "expo-notifications";
import type { Note, VaultData, VaultItem } from "@/lib/vault/model";
import { reminderOf, type ReminderText } from "@/lib/vault/reminders";
import { dayOf, type Task } from "@/lib/vault/tasks";
import { getSetting, setSetting } from "~/device/storage";
import { dayLabel, timesLabel } from "~/vault/when";

/**
 * Reminders on this phone. The phone itself shows them, so they also come without internet and
 * while the app is closed. Nothing about them goes to anyone else.
 */

const CHANNEL = "reminders";
const PREFIX = "remind:";
const SNOOZE = "snooze:";
/** Phones keep a limited number of alarms. The rest follows as the first ones have been. */
const MOST = 60;
const HOUR = 60 * 60_000;

/** What a notification carries, to know what it was about when it's tapped */
export type About = { id: string; private: boolean; date: string | null };
type Wanted = { at: number; about: About; title: string; body: string; kind: "task" | "note" | "private" };
type Private = { id: string; at: number };

/** "Today, 6:00 – 6:30 PM", as it is at the moment it comes */
const whenText = ({ date, time, endTime }: ReminderText, at: number) =>
  [dayLabel(date, dayOf(new Date(at))), time && timesLabel(time, endTime)].filter(Boolean).join(", ");

const contentOf = ({ at, about, title, body, kind }: Wanted): Notifications.NotificationContentInput => ({
  title,
  body,
  sound: true,
  color: "#7268d6",
  data: { ...about, mark: `${at}|${title}|${body}` },
  ...(kind !== "private" && { categoryIdentifier: kind }),
});

export async function prepareReminders() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: "Reminders",
    importance: Notifications.AndroidImportance.HIGH,
    // On a locked screen, phones that hide private things hide the words.
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    vibrationPattern: [0, 200, 150, 200],
    enableVibrate: true,
  });
  const later = { identifier: "later", buttonTitle: "In 1 hour", options: { opensAppToForeground: false } };
  await Notifications.setNotificationCategoryAsync("task", [{ identifier: "done", buttonTitle: "Done", options: { opensAppToForeground: false } }, later]);
  await Notifications.setNotificationCategoryAsync("note", [later]);
}

export async function allowed(): Promise<"on" | "ask" | "blocked"> {
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  return granted ? "on" : canAskAgain ? "ask" : "blocked";
}
export const askToRemind = async () => (await Notifications.requestPermissionsAsync()).granted;

const withReminder = (data: VaultData): VaultItem[] => [...data.tasks, ...data.notes];

/** Only the moment: what a private reminder is about stays locked. */
const privateOnes = (items: VaultItem[]): Private[] => items.flatMap((item) => ({ id: item.id, at: reminderOf(item)?.at ?? 0 })).filter(({ at }) => at > Date.now());
const readPrivate = async (): Promise<Private[]> => JSON.parse((await getSetting("private-reminders")) ?? "[]");

/** Notes or tasks that were just moved to the private ones, which are closed. */
export const keepPrivateReminders = (items: (Note | Task)[]) =>
  oneByOne(async () => setSetting("private-reminders", JSON.stringify([...(await readPrivate()), ...privateOnes(items)])));

let line: Promise<unknown> = Promise.resolve();
/** Two at once would both add the same alarm. */
function oneByOne<T>(work: () => Promise<T>): Promise<T> {
  const next = line.then(work);
  line = next.catch(() => {});
  return next;
}

/** Makes the phone's alarms the same as the reminders. `secret` = the private notes, while they are open. */
export const updateReminders = (data: VaultData, secret: VaultData | null) =>
  oneByOne(async () => {
    if (secret) await setSetting("private-reminders", JSON.stringify(privateOnes(withReminder(secret))));
    if ((await allowed()) !== "on") return;
    const now = Date.now();
    const items = new Map(withReminder(data).map((item) => [item.id, item]));

    const wanted = new Map<string, Wanted>();
    for (const item of items.values()) {
      const reminder = reminderOf(item);
      if (!reminder || reminder.at <= now) continue;
      const { at, text } = reminder;
      wanted.set(PREFIX + item.id, { at, about: { id: item.id, private: false, date: text.date }, title: text.title, body: whenText(text, at), kind: text.kind });
    }
    for (const { id, at } of await readPrivate()) {
      if (at <= now || items.has(id)) continue;
      wanted.set(PREFIX + id, { at, about: { id, private: true, date: null }, title: "Private reminder", body: "Open the app to see it.", kind: "private" });
    }
    const next = new Map([...wanted].sort(([, a], [, b]) => a.at - b.at).slice(0, MOST));

    /** Done or deleted since */
    const isOver = (about: Partial<About>) => {
      if (about.private || !about.id) return false;
      const item = items.get(about.id);
      return !item || (item.type === "task" && item.doneAt !== null) || (item.type === "note" && item.trashedAt !== null);
    };
    for (const { identifier, content } of await Notifications.getAllScheduledNotificationsAsync()) {
      const { mark, ...about } = (content.data ?? {}) as Partial<About> & { mark?: string };
      if (identifier.startsWith(SNOOZE) && isOver(about)) await Notifications.cancelScheduledNotificationAsync(identifier);
      if (!identifier.startsWith(PREFIX)) continue;
      const same = next.get(identifier);
      if (same && mark === contentOf(same).data!.mark) next.delete(identifier);
      else await Notifications.cancelScheduledNotificationAsync(identifier);
    }
    for (const [identifier, reminder] of next) {
      await Notifications.scheduleNotificationAsync({
        identifier,
        content: contentOf(reminder),
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.at, channelId: CHANNEL },
      });
    }
    // Still on the screen, but done here or on another device.
    for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
      if (/^(remind|snooze):/.test(request.identifier) && isOver((request.content.data ?? {}) as Partial<About>)) await Notifications.dismissNotificationAsync(request.identifier);
    }
  });

/** The same notification again in an hour */
export async function remindLater({ content }: Notifications.NotificationRequest) {
  const { id } = content.data as About;
  await Notifications.scheduleNotificationAsync({
    identifier: SNOOZE + id,
    content: { title: content.title, body: content.body, sound: true, color: "#7268d6", data: content.data, ...(content.categoryIdentifier && { categoryIdentifier: content.categoryIdentifier }) },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: Date.now() + HOUR, channelId: CHANNEL },
  });
}

/** Another account, or signed out: nothing of this one may still come. */
export const dropReminders = () =>
  oneByOne(async () => {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    for (const { identifier } of all) if (/^(remind|snooze):/.test(identifier)) await Notifications.cancelScheduledNotificationAsync(identifier);
    await Notifications.dismissAllNotificationsAsync();
  });

import * as Notifications from "expo-notifications";
import { finishInBackground } from "~/background";
import { remindLater, type About } from "~/reminders/schedule";

/** A tapped reminder, until the app can show what it's about */
export type Tapped = About & { done: boolean; until: number };
let waiting: Tapped | null = null;
let listener: (() => void) | null = null;

export const tapped = () => (waiting && Date.now() < waiting.until ? waiting : (waiting = null));
export const tapSeen = () => void (waiting = null);

const handled = new Set<string>();

/** The buttons and taps of a notification. They can come in twice: to the open app and to the one in the background. */
export async function onResponse({ notification, actionIdentifier }: Notifications.NotificationResponse) {
  const { request, date } = notification;
  if (!/^(remind|snooze):/.test(request.identifier)) return;
  const key = `${request.identifier}|${date}|${actionIdentifier}`;
  if (handled.has(key)) return;
  handled.add(key);
  await Notifications.dismissNotificationAsync(request.identifier).catch(() => {});

  if (actionIdentifier === "later") return remindLater(request);
  const about = request.content.data as About;
  const done = actionIdentifier === "done";
  if (done && !listener) return finishInBackground(about.id, about.date);
  waiting = { ...about, done, until: Date.now() + 3 * 60_000 };
  listener?.();
}

/** The app is open and shows the notes: it takes care of taps itself. */
export function listenToTaps(run: () => void) {
  listener = run;
  const responses = Notifications.addNotificationResponseReceivedListener((response) => void onResponse(response));
  // The tap that opened the app.
  const last = Notifications.getLastNotificationResponse();
  if (last) {
    Notifications.clearLastNotificationResponse();
    void onResponse(last);
  }
  return () => {
    responses.remove();
    listener = null;
  };
}

import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { applyChange } from "@/lib/vault/model";
import { sealItem } from "@/lib/vault/reminders";
import { saveLocally, syncVault } from "@/lib/vault/sync";
import { dayOf, finishTask } from "@/lib/vault/tasks";
import { call } from "~/device/api";
import { exclusive, readAccount, recordStore } from "~/device/storage";
import { updateReminders } from "~/reminders/schedule";
import { onResponse } from "~/reminders/taps";
import { oneSync, open, readSpace } from "~/vault/vault-provider";

/**
 * What the phone does while the app is closed: now and then it gets what changed on other
 * devices, so a reminder made on the laptop also comes here. And "Done" on a notification.
 */

const SYNC = "sleeves-sync";
const TAPS = "sleeves-reminder-buttons";

async function syncInBackground() {
  // Still open behind other apps: it does this itself.
  if (open.sync) return open.sync();
  const account = await readAccount();
  if (!account?.key) return;
  const keys = { normal: account.key, private: null };
  const store = recordStore(account.userId);
  await oneSync(() => syncVault({ store, keys: () => keys, send: (body) => call("sync", body), exclusive, onChange: () => {} }));
  await updateReminders(await exclusive(() => readSpace(keys, false)), null);
}

/** Marks a task as done, unless that already happened on another device. */
export async function finishInBackground(id: string, date: string | null) {
  const account = await readAccount();
  if (!account?.key) return;
  const { key, userId } = account;
  const data = await exclusive(async () => {
    const now = await readSpace({ normal: key, private: null }, false);
    const task = now.tasks.find((item) => item.id === id);
    if (!task || task.doneAt !== null || task.date !== date) return now;
    const save = finishTask(task, dayOf(new Date()));
    const sealed = await Promise.all(save.map((item) => sealItem(key, item, false)));
    await saveLocally(recordStore(userId), sealed);
    return applyChange(now, { save, remove: [] });
  });
  // The next time of a repeating task gets its alarm. Going online can fail, and is tried again later.
  await updateReminders(data, null);
  await syncInBackground().catch(() => {});
}

TaskManager.defineTask(SYNC, async () => {
  try {
    await syncInBackground();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});
TaskManager.defineTask<Notifications.NotificationTaskPayload>(TAPS, async ({ data }) => {
  if (data && "actionIdentifier" in data) await onResponse(data);
});

/** Android decides when, at least 15 minutes apart. */
export async function startBackground() {
  await Notifications.registerTaskAsync(TAPS);
  await BackgroundTask.registerTaskAsync(SYNC, { minimumInterval: 30 });
}

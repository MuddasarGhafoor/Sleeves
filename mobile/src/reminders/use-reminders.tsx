import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Linking } from "react-native";
import { reminderOf } from "@/lib/vault/reminders";
import { getSetting, setSetting } from "~/device/storage";
import { allowed, askToRemind, updateReminders } from "~/reminders/schedule";
import { listenToTaps, tapped, tapSeen } from "~/reminders/taps";
import { Banner } from "~/screens/sync";
import { useTaskActions } from "~/tasks/parts";
import { Button } from "~/ui/button";
import { toast } from "~/ui/toast";
import { usePrivateLock } from "~/vault/door";
import { openNote, openTask } from "~/vault/place";
import { useVault, useVaultState } from "~/vault/vault-provider";
import { useClock } from "~/vault/when";

type Status = "on" | "ask" | "blocked";
let status: Status | null = null;
const listeners = new Set<() => void>();
const check = () =>
  allowed().then(
    (now) => {
      if (now === status) return;
      status = now;
      for (const listener of listeners) listener();
    },
    () => {},
  );
function subscribe(listener: () => void) {
  listeners.add(listener);
  // It can be changed in the phone's settings.
  const app = AppState.addEventListener("change", (state) => state === "active" && void check());
  void check();
  return () => {
    listeners.delete(listener);
    app.remove();
  };
}

/** Asks once; if Android doesn't ask anymore, its settings open. */
export async function turnOnReminders() {
  if (status === "blocked") return void Linking.openSettings();
  const yes = await askToRemind().catch(() => false);
  if (yes) toast.success("Reminders are on for this phone");
  await check();
}
/** null = not known yet */
export const useReminderStatus = () => useSyncExternalStore(subscribe, () => status, () => status);

/** Keeps the phone's alarms up to date and opens tapped reminders. */
export function useReminders() {
  const { data, isPrivate } = useVault();
  const state = useVaultState();
  const lock = usePrivateLock();
  const { finish } = useTaskActions();
  const { today } = useClock();
  const allowedNow = useReminderStatus();
  const [taps, setTaps] = useState(0);

  const normal = state.status === "open" ? state.data : null;
  const secret = state.status === "open" ? (state.private?.data ?? null) : null;
  useEffect(() => {
    if (!normal) return;
    // After the typing, not at every letter.
    const timer = setTimeout(() => updateReminders(normal, secret).catch((error) => console.error("[reminders]", error)), 1200);
    return () => clearTimeout(timer);
  }, [normal, secret, allowedNow, today]);

  useEffect(() => listenToTaps(() => setTaps((count) => count + 1)), []);

  const asked = useRef<string | null>(null);
  const show = () => {
    const tap = tapped();
    if (!tap) return;
    if (tap.private && !isPrivate) {
      // Asks for the PIN, once.
      if (asked.current !== tap.id) lock.run();
      asked.current = tap.id;
      return;
    }
    asked.current = null;
    const task = data.tasks.find((item) => item.id === tap.id);
    // Something new from another device may still be on its way.
    if (!task && !data.notes.some((note) => note.id === tap.id)) return;
    tapSeen();
    if (!task) return openNote(tap.id);
    // Already done on another device, it can be about the next time by now.
    if (!tap.done) openTask(tap.id);
    else if (task.doneAt === null && task.date === tap.date) finish(task);
  };
  const latest = useRef(show);
  useEffect(() => {
    latest.current = show;
  });
  useEffect(() => latest.current(), [taps, data]);
}

/** There are reminders, but this phone may not show them yet: they were made on another device. */
export function ReminderBanner() {
  const { data } = useVault();
  const now = useReminderStatus();
  const [start] = useState(() => Date.now());
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    getSetting("reminders-asked").then(
      (asked) => setHidden(asked !== null),
      () => {},
    );
  }, []);
  const coming = useMemo(() => [...data.tasks, ...data.notes].some((item) => (reminderOf(item)?.at ?? 0) > start), [data, start]);
  if (hidden || !coming || now === null || now === "on") return null;
  return (
    <Banner text="Your reminders don't come on this phone yet.">
      <Button
        look="quiet"
        height="small"
        onPress={() => {
          setHidden(true);
          void setSetting("reminders-asked", "1");
        }}
      >
        Not here
      </Button>
      <Button look="outline" height="small" onPress={turnOnReminders}>
        Turn on
      </Button>
    </Banner>
  );
}

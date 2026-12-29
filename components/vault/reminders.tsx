"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/vault/backup";
import { usePrivateLock } from "@/components/vault/private-door";
import { useTaskActions } from "@/components/vault/task-parts";
import { openNote, openTask } from "@/components/vault/use-place";
import { useSyncState, useVault } from "@/components/vault/vault-provider";
import { dayLabel, timeLabel, useClock } from "@/components/vault/when";
import { cn } from "@/lib/utils";
import { call } from "@/lib/vault/api";
import type { Note } from "@/lib/vault/model";
import { reminderOf } from "@/lib/vault/reminders";

/**
 * Notifications on this device. public/share-worker.js shows them; this turns them on and opens
 * what was tapped.
 */

/** "install" = an iPhone that only shows them for apps on the home screen */
type Status = "on" | "ask" | "blocked" | "install" | "none";

function statusNow(): Status {
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) {
    return Notification.permission === "granted" ? "on" : Notification.permission === "denied" ? "blocked" : "ask";
  }
  return /iPhone|iPad/.test(navigator.userAgent) ? "install" : "none";
}
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
function subscribe(listener: () => void) {
  listeners.add(listener);
  // Changed in the browser's settings, in another tab.
  document.addEventListener("visibilitychange", listener);
  return () => {
    listeners.delete(listener);
    document.removeEventListener("visibilitychange", listener);
  };
}

/** Tells the server where to reach this device. */
async function register() {
  const { key } = await call("push-key", {});
  const { pushManager } = await navigator.serviceWorker.ready;
  let address = await pushManager.getSubscription();
  if (address && toBase64Url(address.options.applicationServerKey) !== key) {
    await address.unsubscribe();
    address = null;
  }
  address ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = address.toJSON();
  await call("add-device", { endpoint: endpoint!, p256dh: keys!.p256dh, auth: keys!.auth });
}
const toBase64Url = (bytes: ArrayBuffer | null) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes ?? new ArrayBuffer(0))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

async function turnOn() {
  try {
    if ((await Notification.requestPermission()) !== "granted") return;
    await register();
    toast.success("Reminders are on for this device");
  } catch (error) {
    console.error("[reminders]", error);
    toast.error("Reminders couldn't be turned on. Check your internet and reload the page.");
  } finally {
    changed();
  }
}

/** Can this device show reminders, and turning it on (right after a click). */
export function useReminderDevice() {
  const status = useSyncExternalStore(subscribe, statusNow, () => "none" as const);
  return { status, turnOn };
}

/** A tapped notification, until the app can show what it's about */
type Tapped = { id: string; done: boolean; date: string | null; isPrivate: boolean; until: number };
let tapped: Tapped | null = null;
/** After /app#, when the notification opened the app. Also in public/share-worker.js. */
const MARK = "#remind?";

function readTapped(words: string) {
  const params = new URLSearchParams(words);
  tapped = {
    id: params.get("id") ?? "",
    done: params.has("done"),
    date: params.get("date"),
    isPrivate: params.has("private"),
    until: Date.now() + 3 * 60_000,
  };
}

/** Registers the device, opens tapped reminders, and follows the clock to another time zone. */
export function useReminders() {
  const { data, isPrivate, commit } = useVault();
  const sync = useSyncState();
  const lock = usePrivateLock();
  const { finish } = useTaskActions();
  const [taps, setTaps] = useState(0);
  const { status } = useReminderDevice();

  // Every time the app opens: the browser can have changed the address.
  useEffect(() => {
    if (status !== "on" || isPrivate) return;
    register().catch((error) => console.error("[reminders]", error));
  }, [status, isPrivate]);

  useEffect(() => {
    const onMessage = ({ data }: MessageEvent) => {
      if (typeof data?.remind !== "string") return;
      readTapped(data.remind);
      setTaps((count) => count + 1);
    };
    const onHash = () => {
      const { hash, pathname, search } = window.location;
      if (!hash.startsWith(MARK)) return;
      window.history.replaceState(null, "", pathname + search);
      onMessage({ data: { remind: hash.slice(MARK.length) } } as MessageEvent);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("hashchange", onHash);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, []);

  const show = () => {
    if (!tapped) return;
    const { id, done, date, until } = tapped;
    if (Date.now() > until) return void (tapped = null);
    if (tapped.isPrivate && !isPrivate) {
      // Asks for the PIN, once.
      tapped.isPrivate = false;
      return lock.run();
    }
    const task = data.tasks.find((item) => item.id === id);
    // Something new from another device may still be on its way.
    if (!task && !data.notes.some((note) => note.id === id)) return;
    tapped = null;
    if (!task) return openNote(id);
    // Already done on another device, it can be about the next time by now.
    if (!done) openTask(id);
    else if (task.doneAt === null && task.date === date) finish(task);
  };
  const latest = useRef(show);
  useEffect(() => {
    latest.current = show;
  });
  useEffect(() => latest.current(), [taps, data]);

  // "9 in the morning" is another moment in another country: the server gets the new ones.
  const upToDate = sync.status === "synced";
  useEffect(() => {
    if (!upToDate || isPrivate) return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const before = localStorage.getItem("vault-zone");
    localStorage.setItem("vault-zone", zone);
    if (!before || before === zone) return;
    commit({ save: [...data.tasks, ...data.notes].filter((item) => (reminderOf(item)?.at ?? 0) > Date.now()) });
  }, [upToDate, isPrivate, data, commit]);
}

const LATER = "vault-reminders-later";

/** There are reminders, but this device doesn't show them yet: they were made on another one. */
export function ReminderBanner() {
  const { data } = useVault();
  const { status, turnOn } = useReminderDevice();
  const [now] = useState(() => Date.now());
  const [hidden, setHidden] = useState(() => localStorage.getItem(LATER) !== null);
  const coming = useMemo(() => [...data.tasks, ...data.notes].some((item) => (reminderOf(item)?.at ?? 0) > now), [data, now]);
  if (hidden || !coming || (status !== "ask" && status !== "install")) return null;
  const hide = () => {
    localStorage.setItem(LATER, "1");
    setHidden(true);
  };

  if (status === "install") {
    return (
      <Banner text="To get your reminders on this iPhone, add the app to your home screen and open it from there.">
        <Button variant="outline" onClick={hide}>
          OK
        </Button>
      </Banner>
    );
  }
  return (
    <Banner text="Your reminders don't come on this device yet.">
      <Button variant="ghost" onClick={hide}>
        Not here
      </Button>
      <Button variant="outline" onClick={turnOn}>
        Turn on
      </Button>
    </Banner>
  );
}

/** Day and time of a note's reminder. Gray once it has been. */
export function ReminderLabel({ reminder, className }: { reminder: NonNullable<Note["reminder"]>; className?: string }) {
  const { today, time } = useClock();
  const isOver = reminder.date < today || (reminder.date === today && reminder.time <= time);
  return (
    <span
      className={cn(
        "inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-[14px] bg-foreground/[0.07] px-2.5 py-1 text-left text-xs font-medium",
        isOver ? "text-muted-foreground" : "text-[#5146b5] dark:text-[#b9b2ff]",
        className,
      )}
    >
      <Bell className="size-3.5 shrink-0" />
      <span className="sr-only">{isOver ? "Reminded: " : "Reminder: "}</span>
      {/* On a narrow card the time goes to the next line, never cut off. */}
      <span className="flex min-w-0 flex-wrap gap-x-1 *:whitespace-nowrap">
        <span>{dayLabel(reminder.date, today)},</span> <span>{timeLabel(reminder.time)}</span>
      </span>
    </span>
  );
}

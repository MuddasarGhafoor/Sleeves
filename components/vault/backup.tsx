"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSyncState, useVaultActions, useVaultState } from "@/components/vault/vault-provider";
import { useClock } from "@/components/vault/when";
import { appName } from "@/lib/site";
import { autoBackupName, backupName, needsBackup, oldBackups, REMIND_LATER } from "@/lib/vault/backup";
import { allItems } from "@/lib/vault/model";
import { exclusive, readBackupFolder, saveBackupFolder } from "@/lib/vault/storage";
import { dayOf } from "@/lib/vault/tasks";

/** Only Chrome and Edge can save files in a folder by themselves. TypeScript doesn't know this part. */
type Folder = FileSystemDirectoryHandle & {
  keys: () => AsyncIterable<string>;
  queryPermission: (options: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission: (options: { mode: "readwrite" }) => Promise<PermissionState>;
};
type Picker = (options: { id: string; mode: "readwrite"; startIn: "documents" }) => Promise<Folder>;
const picker = () => (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;
const WRITE = { mode: "readwrite" } as const;

/**
 * `asking` = the browser wants a new permission, which it only gives after a click.
 * `problem` = the folder is gone, or nothing can be saved in it.
 */
type Auto = { status: "off" | "on" | "asking" | "problem"; folder: string | null };

type Backups = {
  /** False when the browser can't do it */
  canBeAutomatic: boolean;
  auto: Auto;
  chooseFolder: () => Promise<void>;
  allowFolder: () => Promise<void>;
  stopAuto: () => Promise<void>;
  /** Downloads the file. */
  save: () => Promise<void>;
};

const BackupContext = createContext<Backups | null>(null);

export function useBackups() {
  const backups = use(BackupContext);
  if (!backups) throw new Error("useBackups needs a BackupProvider.");
  return backups;
}

/** Saves one backup a day in the chosen folder and removes the ones that are too old. */
async function saveInFolder(folder: Folder, tag: string, makeBackup: () => Promise<string>, onSaved: () => void) {
  // One tab at a time.
  await navigator.locks.request("vault-backup", async () => {
    const names: string[] = [];
    for await (const name of folder.keys()) names.push(name);
    const name = autoBackupName(appName, dayOf(new Date()), tag);
    // Another tab, or another laptop that has the same folder. An empty file is one that went wrong.
    if (names.includes(name) && (await (await folder.getFileHandle(name)).getFile()).size > 0) return;

    const text = await makeBackup();
    const file = await (await folder.getFileHandle(name, { create: true })).createWritable();
    await file.write(text);
    await file.close();
    onSaved();
    for (const old of oldBackups([...names, name], tag)) await folder.removeEntry(old);
  });
}

export function BackupProvider({ children }: { children: React.ReactNode }) {
  const state = useVaultState();
  const sync = useSyncState();
  const { today } = useClock();
  const { makeBackup, noteBackup, untilSynced } = useVaultActions();
  const [auto, setAuto] = useState<Auto>({ status: "off", folder: null });
  const folder = useRef<Folder | null>(null);
  const savedDay = useRef<string | null>(null);
  const userId = state.status === "open" ? state.account.userId : null;

  const tools = useRef({ makeBackup, noteBackup });
  useEffect(() => {
    tools.current = { makeBackup, noteBackup };
  });

  const run = useCallback(async () => {
    if (!folder.current || !userId) return;
    const { name } = folder.current;
    const day = dayOf(new Date());
    try {
      await saveInFolder(
        folder.current,
        userId.slice(-6),
        () => tools.current.makeBackup(),
        () => tools.current.noteBackup({ savedAt: Date.now() }),
      );
      savedDay.current = day;
      setAuto({ status: "on", folder: name });
    } catch (error) {
      console.error("[backup]", error);
      setAuto({ status: "problem", folder: name });
    }
  }, [userId]);

  useEffect(() => {
    if (!userId || !picker()) return;
    let current = true;
    void readBackupFolder().then(async (saved) => {
      if (!saved || !current) return;
      folder.current = saved as Folder;
      const permission = await folder.current.queryPermission(WRITE);
      if (current) setAuto({ status: permission === "granted" ? "on" : "asking", folder: saved.name });
    });
    return () => {
      current = false;
    };
  }, [userId]);

  // Only when this device has everything, so a new device never saves half of it.
  const ready = auto.status === "on" && sync.status === "synced";
  useEffect(() => {
    // Not in the same moment: `run` changes the state.
    if (ready && savedDay.current !== today) queueMicrotask(() => void run());
  }, [ready, today, run]);

  const backups = useMemo<Backups>(
    () => ({
      canBeAutomatic: typeof window !== "undefined" && picker() !== undefined,
      auto,
      async chooseFolder() {
        const picked = await picker()!({ id: "backups", mode: "readwrite", startIn: "documents" }).catch((error) => {
          // Closed without choosing
          if (error instanceof DOMException && error.name === "AbortError") return null;
          throw error;
        });
        if (!picked) return;
        folder.current = picked;
        savedDay.current = null;
        await exclusive(() => saveBackupFolder(picked));
        setAuto({ status: "on", folder: picked.name });
      },
      async allowFolder() {
        if ((await folder.current?.requestPermission(WRITE)) !== "granted" || !folder.current) return;
        savedDay.current = null;
        setAuto({ status: "on", folder: folder.current.name });
      },
      async stopAuto() {
        folder.current = null;
        await exclusive(() => saveBackupFolder(null));
        setAuto({ status: "off", folder: null });
      },
      async save() {
        const complete = await untilSynced();
        const url = URL.createObjectURL(new Blob([await makeBackup()], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = backupName(appName, dayOf(new Date()));
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        noteBackup({ savedAt: Date.now() });
        if (complete) toast.success("Backup saved in your downloads");
        else toast("Backup saved, but without internet: it only has what is on this device.", { duration: 10_000 });
      },
    }),
    [auto, makeBackup, noteBackup, untilSynced],
  );

  return <BackupContext value={backups}>{children}</BackupContext>;
}

/** Above the notes, only when a backup needs attention. */
export function BackupBanner() {
  const state = useVaultState();
  const { noteBackup } = useVaultActions();
  const { auto, chooseFolder, allowFolder, save } = useBackups();
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const data = state.status === "open" ? state.data : null;
  const oldest = useMemo(
    () => (data ? allItems(data).reduce<number | null>((first, item) => ("createdAt" in item ? Math.min(first ?? Infinity, item.createdAt) : first), null) : null),
    [data],
  );
  if (!data) return null;

  const work = async (action: () => Promise<void>) => {
    setBusy(true);
    await action().catch((error) => {
      console.error("[backup]", error);
      toast.error("The backup couldn't be saved. Try again.");
    });
    setBusy(false);
  };

  if (auto.status === "asking") {
    return (
      <Banner text={`Your browser needs your permission to keep saving backups in “${auto.folder}”.`}>
        <Button variant="outline" disabled={busy} onClick={() => work(allowFolder)}>
          Allow
        </Button>
      </Banner>
    );
  }
  if (auto.status === "problem") {
    return (
      <Banner text={`Backups can't be saved in “${auto.folder}” anymore. Was it moved or deleted?`}>
        <Button variant="outline" disabled={busy} onClick={() => work(chooseFolder)}>
          Choose a folder
        </Button>
      </Banner>
    );
  }
  if (auto.status === "on" || !needsBackup(data.backup, oldest, now)) return null;
  return (
    <Banner text={data.backup?.savedAt ? "Your last backup is more than a month old." : "You don't have a backup yet."}>
      <Button variant="ghost" onClick={() => noteBackup({ quietUntil: Date.now() + REMIND_LATER })}>
        Later
      </Button>
      <Button variant="outline" disabled={busy} onClick={() => work(save)}>
        Save a backup
      </Button>
    </Banner>
  );
}

export const Banner = ({ text, children }: { text: string; children: React.ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-muted px-4 py-2 text-sm sm:px-6">
    <p className="min-w-0 flex-1 basis-52">{text}</p>
    <div className="ml-auto flex gap-2">{children}</div>
  </div>
);

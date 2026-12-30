import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { appName } from "@/lib/site";
import { autoBackupName, backupName, needsBackup, oldBackups, REMIND_LATER } from "@/lib/vault/backup";
import { allItems } from "@/lib/vault/model";
import { dayOf } from "@/lib/vault/tasks";
import { openFolder, pickFolder, type BackupFolder } from "~/device/backup-folder";
import { shareText } from "~/device/files";
import { getSetting, setSetting } from "~/device/storage";
import { Banner } from "~/screens/sync";
import { Button } from "~/ui/button";
import { toast } from "~/ui/toast";
import { useSyncState, useVaultActions, useVaultState } from "~/vault/vault-provider";
import { useClock } from "~/vault/when";

/** `problem` = the folder is gone, or nothing can be saved in it. */
type Auto = { status: "off" | "on" | "problem"; folder: string | null };
type Backups = {
  auto: Auto;
  chooseFolder: () => Promise<void>;
  stopAuto: () => Promise<void>;
  /** Asks where the file goes. */
  save: () => Promise<void>;
};

const BackupContext = createContext<Backups | null>(null);
export function useBackups() {
  const backups = use(BackupContext);
  if (!backups) throw new Error("useBackups needs a BackupProvider.");
  return backups;
}

/** Saves one backup a day in the chosen folder and removes the ones that are too old. Like components/vault/backup.tsx on the website. */
export function BackupProvider({ children }: { children: React.ReactNode }) {
  const state = useVaultState();
  const sync = useSyncState();
  const { today } = useClock();
  const { makeBackup, noteBackup, untilSynced } = useVaultActions();
  const [auto, setAuto] = useState<Auto>({ status: "off", folder: null });
  const folder = useRef<BackupFolder | null>(null);
  const savedDay = useRef<string | null>(null);
  const userId = state.status === "open" ? state.account.userId : null;

  const tools = useRef({ makeBackup, noteBackup });
  useEffect(() => {
    tools.current = { makeBackup, noteBackup };
  });

  useEffect(() => {
    if (!userId) return;
    let current = true;
    void Promise.all([getSetting("backup-folder"), getSetting("backup-day")]).then(([uri, day]) => {
      if (!current) return;
      folder.current = uri ? openFolder(uri) : null;
      savedDay.current = day;
      setAuto({ status: uri ? "on" : "off", folder: folder.current?.name ?? null });
    });
    return () => {
      current = false;
    };
  }, [userId]);

  const running = useRef(false);
  const run = useCallback(async () => {
    const into = folder.current;
    if (!into || !userId || running.current) return;
    running.current = true;
    const day = dayOf(new Date());
    const tag = userId.slice(-6);
    try {
      const name = autoBackupName(appName, day, tag);
      const there = into.names();
      const same = there.find((file) => file.name === name);
      // An empty file is one that went wrong.
      if (same?.empty) into.remove(name);
      if (!same || same.empty) {
        into.write(name, await tools.current.makeBackup());
        tools.current.noteBackup({ savedAt: Date.now() });
      }
      for (const old of oldBackups([...new Set([...there.map((file) => file.name), name])], tag)) into.remove(old);
      savedDay.current = day;
      await setSetting("backup-day", day);
      setAuto({ status: "on", folder: into.name });
    } catch (error) {
      console.error("[backup]", error);
      setAuto({ status: "problem", folder: into.name });
    } finally {
      running.current = false;
    }
  }, [userId]);

  // Only when this phone has everything, so a new one never saves half of it.
  const ready = auto.status === "on" && sync.status === "synced";
  useEffect(() => {
    // Not while someone just opened the app: it can wait a moment.
    if (!ready || savedDay.current === today) return;
    const timer = setTimeout(() => void run(), 3000);
    return () => clearTimeout(timer);
  }, [ready, today, auto.folder, run]);

  const backups = useMemo<Backups>(
    () => ({
      auto,
      async chooseFolder() {
        const picked = await pickFolder();
        if (!picked) return;
        folder.current = picked;
        savedDay.current = null;
        await setSetting("backup-folder", picked.uri);
        await setSetting("backup-day", null);
        setAuto({ status: "on", folder: picked.name });
        await run();
      },
      async stopAuto() {
        folder.current = null;
        await setSetting("backup-folder", null);
        setAuto({ status: "off", folder: null });
      },
      async save() {
        const complete = await untilSynced();
        await shareText(backupName(appName, dayOf(new Date())), await makeBackup(), "application/json");
        noteBackup({ savedAt: Date.now() });
        if (!complete) toast("Without internet, this backup only has what is on this phone.", { duration: 10_000 });
      },
    }),
    [auto, makeBackup, noteBackup, untilSynced, run],
  );
  return <BackupContext value={backups}>{children}</BackupContext>;
}

/** Above the notes, only when a backup needs attention. */
export function BackupBanner() {
  const state = useVaultState();
  const { noteBackup } = useVaultActions();
  const { auto, chooseFolder, save } = useBackups();
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const data = state.status === "open" ? state.data : null;
  const oldest = useMemo(
    () => (data ? allItems(data).reduce<number | null>((first, item) => ("createdAt" in item ? Math.min(first ?? Infinity, item.createdAt) : first), null) : null),
    [data],
  );
  if (!data) return null;

  const work = (action: () => Promise<void>) => async () => {
    setBusy(true);
    await action().catch((error) => {
      console.error("[backup]", error);
      toast.error("The backup couldn't be saved. Try again.");
    });
    setBusy(false);
  };
  if (auto.status === "problem") {
    return (
      <Banner text={`Backups can't be saved in “${auto.folder}” anymore. Was it moved or deleted?`}>
        <Button look="outline" height="small" busy={busy} onPress={work(chooseFolder)}>
          Choose a folder
        </Button>
      </Banner>
    );
  }
  if (auto.status === "on" || !needsBackup(data.backup, oldest, now)) return null;
  return (
    <Banner text={data.backup?.savedAt ? "Your last backup is more than a month old." : "You don't have a backup yet."}>
      <Button look="quiet" height="small" onPress={() => noteBackup({ quietUntil: Date.now() + REMIND_LATER })}>
        Later
      </Button>
      <Button look="outline" height="small" busy={busy} onPress={work(save)}>
        Save a backup
      </Button>
    </Banner>
  );
}

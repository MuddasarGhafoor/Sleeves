import { z } from "zod";
import { isPrivate, unlockPrivate, unlockRecord, unlockVault, passwordKeys, WrongSecretError, type Secret, type VaultLock } from "./crypto.ts";
import type { VaultItem } from "./model.ts";
import { lockSchema, sealedRecord } from "./protocol.ts";

/**
 * A backup is one file with everything in the vault, private notes too, still locked: the same
 * locked records as on the device, and the lock that the password or recovery key opens. So it is
 * safe to keep anywhere, and it needs neither the account nor the server to be opened.
 */

// Not the app's name: renaming the app must not make old backups unreadable.
const FORMAT = "vault-backup";

const schema = z.object({
  format: z.literal(FORMAT),
  version: z.literal(1),
  savedAt: z.int().min(0).max(8.64e15),
  lock: lockSchema,
  records: z.array(z.object({ id: z.uuid(), sealed: sealedRecord })),
});
export type Backup = z.infer<typeof schema>;

export class NotABackupError extends Error {}

export function writeBackup(lock: VaultLock, records: { id: string; sealed: string | null }[], savedAt = Date.now()): string {
  const backup: Backup = {
    format: FORMAT,
    version: 1,
    savedAt,
    lock,
    records: records.flatMap(({ id, sealed }) => (sealed ? [{ id, sealed }] : [])),
  };
  return JSON.stringify(backup);
}

export function readBackup(text: string): Backup {
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    throw new NotABackupError();
  }
}

/** A recovery key has 32 letters and digits; what looks like one can still be a password. */
const looksLikeRecoveryKey = (secret: string) => /^[0-9a-z]{32}$/i.test(secret.replace(/[\s-]/g, ""));

/** Opens one of the two locks with a password or a recovery key, whichever was typed. */
async function openLock(lock: VaultLock, typed: string) {
  const open = async (secret: Secret) => ({
    normal: await unlockVault(lock, secret),
    private: lock.private ? await unlockPrivate(lock, secret) : null,
  });
  if (looksLikeRecoveryKey(typed)) {
    try {
      return await open({ recoveryKey: typed });
    } catch (error) {
      if (!(error instanceof WrongSecretError)) throw error;
    }
  }
  return open({ wrappingKey: (await passwordKeys(typed, lock)).wrappingKey });
}

/** The private key of an account, if this opens it. */
export async function privateKeyWith(lock: VaultLock, typed: string): Promise<CryptoKey | null> {
  try {
    return (await openLock(lock, typed)).private?.key ?? null;
  } catch (error) {
    if (error instanceof WrongSecretError) return null;
    throw error;
  }
}

const TYPES: VaultItem["type"][] = ["note", "folder", "category", "task", "task-category"];

export type OpenedBackup = { normal: VaultItem[]; private: VaultItem[]; unreadable: number };

/**
 * Everything in the file that isn't in `known`, the ids that are already in the account: those can
 * be newer, so they stay as they are. Throws WrongSecretError.
 */
export async function openBackup(backup: Backup, typed: string, known: Set<string>, now = Date.now()): Promise<OpenedBackup> {
  const keys = await openLock(backup.lock, typed);
  const result: OpenedBackup = { normal: [], private: [], unreadable: 0 };
  await Promise.all(
    backup.records.map(async ({ id, sealed }) => {
      if (known.has(id)) return;
      const secret = isPrivate(sealed);
      try {
        const key = secret ? keys.private : keys.normal;
        if (!key) throw new Error("No key.");
        const item = await unlockRecord<VaultItem>(key.key, id, sealed);
        if (item.id !== id || !TYPES.includes(item.type)) return;
        // Its days in the trash start again, or it would be gone right after coming back.
        const back = item.type === "note" && item.trashedAt !== null ? { ...item, trashedAt: now } : item;
        result[secret ? "private" : "normal"].push(back);
      } catch {
        result.unreadable += 1;
      }
    }),
  );
  return result;
}

// --- Automatic backups in a folder ----------------------------------------------------------

/** How many days of backups stay, and after that one for each of the last months. */
const KEEP_DAYS = 7;
const KEEP_MONTHS = 6;

export const backupName = (app: string, day: string) => `${app} backup ${day}.json`;
/** `tag` belongs to the account: two people can use the same folder. */
export const autoBackupName = (app: string, day: string, tag: string) => `${app} auto backup ${day} ${tag}.json`;

/** Which automatic backups of this account can go. Never names anything else in the folder. */
export function oldBackups(names: string[], tag: string): string[] {
  const days = names
    .flatMap((name) => {
      const match = / auto backup (\d{4}-\d{2}-\d{2}) (\w+)\.json$/.exec(name);
      return match?.[2] === tag ? [{ name, day: match[1] }] : [];
    })
    .sort((a, b) => (a.day < b.day ? 1 : -1));
  const months = new Set<string>();
  return days.slice(KEEP_DAYS).flatMap(({ name, day }) => {
    const month = day.slice(0, 7);
    if (months.has(month) || months.size === KEEP_MONTHS) return [name];
    months.add(month);
    return [];
  });
}

// --- When to remind -------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
const REMIND_AFTER = 30 * DAY;
export const REMIND_LATER = 7 * DAY;

/** Kept in the account like a note, so a backup on the laptop also counts on the phone. */
export type BackupInfo = {
  type: "backup";
  id: string;
  savedAt: number | null;
  /** "Later" was pressed: no reminder until then */
  quietUntil: number;
};
/** Always the same, so all devices change the same one. */
export const BACKUP_INFO: BackupInfo = { type: "backup", id: "00000000-0000-4000-8000-000000000001", savedAt: null, quietUntil: 0 };

/** True when the last backup is more than a month ago. `oldest` = when the first item was made. */
export const needsBackup = (info: BackupInfo | null, oldest: number | null, now = Date.now()) =>
  oldest !== null && now - (info?.savedAt ?? oldest) > REMIND_AFTER && now >= (info?.quietUntil ?? 0);

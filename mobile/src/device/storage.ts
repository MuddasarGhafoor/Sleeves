import type { SealedPin, VaultLock } from "@/lib/vault/crypto";
import type { LocalRecord, RecordStore } from "@/lib/vault/sync";
import * as db from "~/device/db";

/**
 * The copy of the locked notes on this phone. The app opens from it and works without internet.
 * Only locked text comes in here. The same job as lib/vault/storage.ts on the website.
 */

/**
 * The account that is signed in on this phone. `key` opens the normal notes. It is kept in the
 * Android Keystore, apart from the notes, and goes away when the phone is signed out. The private
 * key is only kept if someone turned on their fingerprint, and Android gives it back only after one.
 */
export type Account = { userId: string; email: string; lock: VaultLock; pin: SealedPin | null; key?: CryptoKey };
type Raw = Uint8Array<ArrayBuffer>;

let last: Promise<unknown> = Promise.resolve();
/** One at a time, in the order asked for. */
export function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const next = last.then(work);
  last = next.catch(() => {});
  return next;
}

const toHex = (raw: Raw) => Array.from(raw, (byte) => byte.toString(16).padStart(2, "0")).join("");
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16));
export const importKey = (raw: Raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

const ACCOUNT = "account";
/** Kept, so the key is asked from the Keystore once. */
let known: Account | null | undefined;

export async function readAccount(): Promise<Account | null> {
  if (known !== undefined) return known;
  const saved = await db.getInfo(ACCOUNT);
  if (!saved) return (known = null);
  // Android can lose its keys, for example after a reset of the screen lock: then the password is needed.
  const hex = await db.getSecret("vault-key").catch(() => null);
  return (known = { ...(JSON.parse(saved) as Account), key: hex ? await importKey(fromHex(hex)) : undefined });
}

const written = ({ key: _, ...account }: Account) => JSON.stringify(account);

/** `raw` is the vault key, when there is a new one. */
export async function updateAccount(account: Account, raw?: Raw): Promise<void> {
  if (raw) await db.setSecret("vault-key", toHex(raw));
  else if (!account.key) await forgetKeys();
  await db.change({ info: { [ACCOUNT]: written(account) } });
  known = account;
}

/** Signing in: starts with an empty copy. */
export async function startAccount(account: Account, raw: Raw): Promise<void> {
  await forgetKeys();
  await db.change({ clear: true });
  await updateAccount(account, raw);
}

/** Signing out: nothing stays on the phone. */
export async function clearAccount(): Promise<void> {
  await forgetKeys();
  await db.change({ clear: true });
  known = null;
}

async function forgetKeys() {
  await db.dropSecret("vault-key").catch(() => {});
  await dropFinger();
}

const parse = (rows: string[]) => rows.map((row) => JSON.parse(row) as LocalRecord);
export const readRecords = async (): Promise<LocalRecord[]> => parse(await db.allRecords());

/** The records of one account. Refuses to save once that account was signed out. */
export function recordStore(userId: string): RecordStore {
  return {
    read: async (ids) => new Map(parse(await db.recordsById(ids)).map((record) => [record.id, record])),
    dirty: async () => parse(await db.dirtyRecords()),
    cursor: async () => Number((await db.getInfo("cursor")) ?? 0),
    async write({ put, drop, cursor }) {
      if ((await readAccount())?.userId !== userId) throw new Error("Another account is signed in.");
      await db.change({
        put: put.map((record) => ({ id: record.id, dirty: record.dirty, data: JSON.stringify(record) })),
        drop,
        info: cursor === undefined ? undefined : { cursor: String(cursor) },
      });
    },
  };
}

// --- Fingerprint ----------------------------------------------------------------------------

const FINGER = "finger";
export const canUseFinger = db.canUseFinger;
/** Is the private key kept behind the fingerprint? "no" = asked and refused, null = never asked. */
export const fingerState = async () => (await db.getInfo(FINGER)) as "yes" | "no" | null;

export async function saveFinger(raw: Raw | null): Promise<void> {
  if (raw) await db.setSecret("private-key", toHex(raw), "Turn on your fingerprint");
  else await dropFinger();
  await db.change({ info: { [FINGER]: raw ? "yes" : "no" } });
}

/** The private key, or null when it's gone (a new fingerprint was added to the phone). Throws when cancelled. */
export async function openFinger(): Promise<CryptoKey | null> {
  const hex = await db.getSecret("private-key", "Open your private notes");
  if (hex) return importKey(fromHex(hex));
  await db.change({ info: { [FINGER]: null } });
  return null;
}

const dropFinger = () => db.dropSecret("private-key", "Private notes").catch(() => {});

// --- Small things this phone remembers --------------------------------------------------------

/** "theme" is about the phone, not the account, but going back to the default when signing out is fine. */
type Setting = "theme" | "backup-folder" | "backup-day" | "private-reminders" | "reminders-asked" | "tasks-view";
export const getSetting = (name: Setting) => db.getInfo(`setting:${name}`);
export const setSetting = (name: Setting, value: string | null) => db.change({ info: { [`setting:${name}`]: value } });

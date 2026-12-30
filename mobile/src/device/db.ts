import * as SecureStore from "expo-secure-store";
import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";

/** The phone's database, and its safe for keys (the Android Keystore). */

export type Row = { id: string; dirty: 0 | 1; data: string };
type Change = { info?: Record<string, string | null>; put?: Row[]; drop?: string[]; clear?: boolean };

let connection: Promise<SQLiteDatabase> | null = null;

const connect = () =>
  (connection ??= openDatabaseAsync("vault.db")
    .then(async (database) => {
      await database.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS info (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, dirty INTEGER NOT NULL, data TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS records_dirty ON records (dirty) WHERE dirty = 1;
      `);
      return database;
    })
    .catch((error) => {
      connection = null;
      throw error;
    }));

export async function getInfo(key: string): Promise<string | null> {
  const row = await (await connect()).getFirstAsync<{ value: string }>("SELECT value FROM info WHERE key = ?", key);
  return row?.value ?? null;
}

const dataOf = (rows: { data: string }[]) => rows.map((row) => row.data);
export const allRecords = async () => dataOf(await (await connect()).getAllAsync("SELECT data FROM records"));
export const dirtyRecords = async () => dataOf(await (await connect()).getAllAsync("SELECT data FROM records WHERE dirty = 1"));

/** SQLite takes a limited number of values in one question. */
const AT_ONCE = 500;
export async function recordsById(ids: string[]): Promise<string[]> {
  const database = await connect();
  const found: string[] = [];
  for (let start = 0; start < ids.length; start += AT_ONCE) {
    const part = ids.slice(start, start + AT_ONCE);
    found.push(...dataOf(await database.getAllAsync(`SELECT data FROM records WHERE id IN (${part.map(() => "?").join()})`, part)));
  }
  return found;
}

/** Everything is saved, or nothing. */
export async function change({ info = {}, put = [], drop = [], clear = false }: Change): Promise<void> {
  const database = await connect();
  await database.withTransactionAsync(async () => {
    if (clear) await database.execAsync("DELETE FROM records; DELETE FROM info;");
    for (const [key, value] of Object.entries(info)) {
      if (value === null) await database.runAsync("DELETE FROM info WHERE key = ?", key);
      else await database.runAsync("INSERT OR REPLACE INTO info (key, value) VALUES (?, ?)", key, value);
    }
    if (put.length > 0) {
      const statement = await database.prepareAsync("INSERT OR REPLACE INTO records (id, dirty, data) VALUES (?, ?, ?)");
      try {
        for (const { id, dirty, data } of put) await statement.executeAsync(id, dirty, data);
      } finally {
        await statement.finalizeAsync();
      }
    }
    for (const id of drop) await database.runAsync("DELETE FROM records WHERE id = ?", id);
  });
}

// --- Keys -----------------------------------------------------------------------------------

export type SecretName = "vault-key" | "private-key";
const nameOf = (name: SecretName) => `sleeves.${name}`;

/** With `finger`, Android itself only gives it back after a fingerprint or face. */
const settings = (finger?: string): SecureStore.SecureStoreOptions =>
  finger ? { keychainService: "sleeves.finger", requireAuthentication: true, authenticationPrompt: finger } : { keychainService: "sleeves" };

export const canUseFinger = () => SecureStore.canUseBiometricAuthentication();
export const getSecret = (name: SecretName, finger?: string) => SecureStore.getItemAsync(nameOf(name), settings(finger));
export const setSecret = (name: SecretName, value: string, finger?: string) => SecureStore.setItemAsync(nameOf(name), value, settings(finger));
export const dropSecret = (name: SecretName, finger?: string) => SecureStore.deleteItemAsync(nameOf(name), settings(finger));

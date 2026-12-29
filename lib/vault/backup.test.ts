import assert from "node:assert/strict";
import { before, test } from "node:test";
import { autoBackupName, needsBackup, NotABackupError, oldBackups, openBackup, privateKeyWith, readBackup, writeBackup } from "./backup.ts";
import { changePassword, createVault, lockRecord, WrongSecretError } from "./crypto.ts";
import { newNote, trashNote, type Note } from "./model.ts";
import { newTask } from "./tasks.ts";

const PASSWORD = "correct horse battery";
let vault: Awaited<ReturnType<typeof createVault>>;
let privateKey: CryptoKey;
before(async () => {
  vault = await createVault(PASSWORD);
  privateKey = (await privateKeyWith(vault.lock, PASSWORD))!;
});

const note = (title: string): Note => ({ ...newNote(null, 1), title });
const seal = async (item: { id: string }, secret = false) => ({
  id: item.id,
  sealed: await lockRecord(secret ? privateKey : vault.key, item.id, item, secret),
});

test("a backup opens without the account, with the password or the recovery key", async () => {
  const [hello, hidden, task] = [note("Hello"), note("Hidden"), newTask({ title: "Pay" })];
  const text = writeBackup(vault.lock, [await seal(hello), await seal(hidden, true), await seal(task), { id: note("").id, sealed: null }]);
  assert.ok(!/Hello|Hidden|Pay/.test(text));

  const backup = readBackup(text);
  assert.equal(backup.records.length, 3);
  for (const secret of [PASSWORD, vault.recoveryKey, vault.recoveryKey.toLowerCase().replaceAll("-", " ")]) {
    const opened = await openBackup(backup, secret, new Set());
    assert.deepEqual(new Set(opened.normal.map((item) => item.id)), new Set([hello.id, task.id]));
    assert.deepEqual(opened.private, [hidden]);
  }
  await assert.rejects(openBackup(backup, "wrong password", new Set()), WrongSecretError);
  await assert.rejects(openBackup(backup, "0".repeat(32), new Set()), WrongSecretError);
});

test("a password that looks like a recovery key works too", async () => {
  const password = "abcdefgh".repeat(4);
  const { lock } = await changePassword(vault.lock, { password: PASSWORD }, password);
  const hello = note("Hello");
  assert.deepEqual((await openBackup(readBackup(writeBackup(lock, [await seal(hello)])), password, new Set())).normal, [hello]);
});

test("an old backup opens with the old password, not the new one", async () => {
  const text = writeBackup(vault.lock, [await seal(note("Hello"))]);
  await changePassword(vault.lock, { password: PASSWORD }, "another horse battery");
  assert.equal((await openBackup(readBackup(text), PASSWORD, new Set())).normal.length, 1);
  await assert.rejects(openBackup(readBackup(text), "another horse battery", new Set()), WrongSecretError);
});

test("what is already in the account is left alone, and one broken record doesn't stop the rest", async () => {
  const [here, gone, broken] = [note("Here"), note("Gone"), note("Broken")];
  const records = [await seal(here), await seal(gone), { ...(await seal(broken)), id: note("").id }];
  const opened = await openBackup(readBackup(writeBackup(vault.lock, records)), PASSWORD, new Set([here.id]));
  assert.deepEqual(opened, { normal: [gone], private: [], unreadable: 1 });
});

test("notes from the trash get their 30 days again", async () => {
  const old = trashNote(note("Old"), 1000);
  const opened = await openBackup(readBackup(writeBackup(vault.lock, [await seal(old)])), PASSWORD, new Set(), 5000);
  assert.deepEqual(opened.normal, [{ ...old, trashedAt: 5000 }]);
});

test("other files are refused", () => {
  for (const text of ["", "hello", "{}", "[]", JSON.stringify({ format: "vault-backup", version: 2 })]) {
    assert.throws(() => readBackup(text), NotABackupError);
  }
});

test("keeps a week of days, then one a month, and touches nothing else", () => {
  const name = (day: string, tag = "abc123") => autoBackupName("Sleeves", day, tag);
  const december = Array.from({ length: 29 }, (_, index) => name(`2026-12-${String(index + 1).padStart(2, "0")}`));
  const months = ["2026-11-30", "2026-11-02", "2026-10-15", "2026-09-15", "2026-08-15", "2026-07-15", "2026-06-15"].map((day) => name(day));
  const others = [name("2020-01-01", "zzz999"), "Sleeves backup 2020-01-01.json", "photo.jpg"];
  const gone = new Set(oldBackups([...others, ...months, ...december], "abc123"));
  const left = [...others, ...months, ...december].filter((file) => !gone.has(file));
  const days = left.filter((file) => file.includes("abc123")).map((file) => /\d{4}-\d{2}-\d{2}/.exec(file)![0]).sort().reverse();
  assert.deepEqual(days, [
    ...["29", "28", "27", "26", "25", "24", "23", "22"].map((day) => `2026-12-${day}`),
    "2026-11-30", "2026-10-15", "2026-09-15", "2026-08-15", "2026-07-15",
  ]);
  assert.deepEqual(left.filter((file) => !file.includes("abc123")), others);
});

test("reminds after a month, not for an empty or new account, and not after Later", () => {
  const day = 24 * 60 * 60 * 1000;
  const now = 100 * day;
  const info = (savedAt: number | null, quietUntil = 0) => ({ type: "backup" as const, id: "", savedAt, quietUntil });
  assert.equal(needsBackup(null, null, now), false);
  assert.equal(needsBackup(null, now - 5 * day, now), false);
  assert.equal(needsBackup(null, now - 40 * day, now), true);
  assert.equal(needsBackup(info(now - 5 * day), 0, now), false);
  assert.equal(needsBackup(info(now - 31 * day), 0, now), true);
  assert.equal(needsBackup(info(now - 31 * day, now + day), 0, now), false);
});

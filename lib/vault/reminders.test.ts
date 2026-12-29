import assert from "node:assert/strict";
import { test } from "node:test";
import { createVault, unlockRecord } from "./crypto.ts";
import { newNote, trashNote, type Note } from "./model.ts";
import { reminderOf, sealItem, taskReminder } from "./reminders.ts";
import { finishTask, newTask, setTime, setWhen, type Task, type When } from "./tasks.ts";

const when = (part: Partial<When>): When => ({ date: "2026-12-31", time: "18:00", repeat: null, ...part });
const task = (part: Partial<When>, more: Partial<Task> = {}) => setWhen(newTask({ title: "Pay the internet bill", ...more }, 0), when(part));
const at = (text: string) => new Date(text).getTime();

test("a reminder comes at the time, or some time before", () => {
  assert.equal(taskReminder(task({ remind: 0 })), at("2026-12-31T18:00"));
  assert.equal(taskReminder(task({ remind: 10 })), at("2026-12-31T17:50"));
  assert.equal(taskReminder(task({ remind: 60, time: "00:30" })), at("2026-12-30T23:30"));
  assert.equal(taskReminder(task({ remind: 1440 })), at("2026-12-30T18:00"));
  assert.equal(taskReminder(task({ remind: null })), null);
  assert.equal(taskReminder(task({})), null, "tasks from before reminders");
});

test("without a time it comes at 9 in the morning", () => {
  assert.equal(taskReminder(task({ remind: 0, time: null })), at("2026-12-31T09:00"));
  assert.equal(taskReminder(task({ remind: 1440, time: null })), at("2026-12-30T09:00"));
  // An hour before makes no sense anymore when the time goes away.
  assert.equal(setTime(when({ remind: 60 }), null).remind, 0);
  assert.equal(setTime(when({ remind: 1440 }), null).remind, 1440);
  assert.equal(setTime(when({ remind: null }), null).remind, null);
});

test("done tasks and notes in the trash don't remind; a repeating task does again", () => {
  assert.equal(reminderOf({ ...task({ remind: 0 }), doneAt: 5 }), null);
  const [next, done] = finishTask(task({ remind: 60, repeat: "month" }), "2026-12-31");
  assert.equal(reminderOf(next)!.at, at("2027-01-31T17:00"));
  assert.equal(reminderOf(done), null);

  const note: Note = { ...newNote(null, 0), body: "\nCall the doctor\nand ask", reminder: { date: "2026-12-30", time: "14:00" } };
  assert.deepEqual(reminderOf(note), {
    at: at("2026-12-30T14:00"),
    text: { kind: "note", title: "Call the doctor", date: "2026-12-30", time: "14:00", endTime: null },
  });
  assert.equal(reminderOf(trashNote(note)), null);
  assert.equal(reminderOf({ ...note, reminder: null }), null);
});

test("the words go along locked, and private ones not at all", async () => {
  const { key } = await createVault("correct horse battery");
  const bill = task({ remind: 60, endTime: "18:30" });
  const { remind } = await sealItem(key, bill, false);
  assert.equal(remind!.at, at("2026-12-31T17:00"));
  assert.ok(!remind!.text!.includes("bill"));
  assert.deepEqual(await unlockRecord(key, `${bill.id}/reminder`, remind!.text!), {
    kind: "task", title: "Pay the internet bill", date: "2026-12-31", time: "18:00", endTime: "18:30",
  });
  assert.equal((await sealItem(key, bill, true)).remind!.text, null);
  // Taken away, and never had one
  assert.equal((await sealItem(key, { ...bill, doneAt: 1 }, false)).remind, null);
  assert.equal((await sealItem(key, newNote(null), false)).remind, undefined);
  // The longest title still fits in a notification (about 4,000 letters).
  const long = await sealItem(key, { ...bill, title: "😀".repeat(100) }, false);
  assert.ok(long.remind!.text!.length < 1500);
});

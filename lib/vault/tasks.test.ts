import assert from "node:assert/strict";
import { test } from "node:test";
import { applyChange, groupItems, mergeVersions, NO_FILTERS } from "./model.ts";
import {
  addDays,
  addMonths,
  deleteTaskCategory,
  finishTask,
  isLate,
  newTask,
  nextDay,
  searchTasks,
  setTime,
  setWhen,
  taskGroups,
  tasksOn,
  type Task,
  type TaskCategory,
} from "./tasks.ts";

const TODAY = "2026-12-25";
const task = (id: string, part: Partial<Task> = {}): Task => newTask({ id, title: id, ...part }, 0);
const ids = (list: { id: string }[]) => list.map((item) => item.id);
const home: TaskCategory = { type: "task-category", id: "home", name: "Home", createdAt: 0 };

test("days and months move over the end of a year and short months", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  // The clock changes in these nights in Europe and the US.
  assert.equal(addDays("2026-03-28", 1), "2026-03-29");
  assert.equal(addDays("2026-10-31", 1), "2026-11-01");
  assert.equal(addMonths("2026-12-15", 1), "2027-01-15");
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonths("2026-01-15", -1), "2025-12-15");
});

test("tasks are grouped by day, important ones first, then by time", () => {
  const data = groupItems([
    task("yesterday", { date: "2026-12-24" }),
    task("whenever today", { date: TODAY }),
    task("evening", { date: TODAY, time: "18:00" }),
    task("morning", { date: TODAY, time: "09:00" }),
    task("important", { date: TODAY, important: true }),
    task("next year", { date: "2027-01-02" }),
    task("tomorrow", { date: "2026-12-26" }),
    task("old idea"),
    task("new idea", { createdAt: 5 }),
    task("finished", { date: "2026-12-24", doneAt: 1 }),
    task("just finished", { doneAt: 2 }),
  ]);
  const groups = taskGroups(data, TODAY);
  assert.deepEqual(ids(groups.late), ["yesterday"]);
  assert.deepEqual(ids(groups.today), ["important", "morning", "evening", "whenever today"]);
  assert.deepEqual(ids(groups.next), ["tomorrow", "next year"]);
  assert.deepEqual(ids(groups.none), ["new idea", "old idea"]);
  assert.deepEqual(ids(groups.done), ["just finished", "finished"]);
});

test("late means the day is over, or the time today", () => {
  assert.equal(isLate(task("a", { date: "2026-12-24" }), TODAY, "10:00"), true);
  assert.equal(isLate(task("a", { date: TODAY }), TODAY, "10:00"), false);
  assert.equal(isLate(task("a", { date: TODAY, time: "09:59" }), TODAY, "10:00"), true);
  assert.equal(isLate(task("a", { date: TODAY, time: "10:00" }), TODAY, "10:00"), false);
  assert.equal(isLate(task("a", { date: "2026-12-24", doneAt: 1 }), TODAY, "10:00"), false);
});

test("without a day there is no time and no repeating", () => {
  const every = setWhen(task("a"), { date: TODAY, time: "09:00", repeat: "week" });
  assert.deepEqual([every.date, every.time, every.repeat, every.repeatFrom], [TODAY, "09:00", "week", TODAY]);
  const none = setWhen(every, { ...every, date: null });
  assert.deepEqual([none.date, none.time, none.repeat, none.repeatFrom], [null, null, null, null]);
});

test("a repeating task comes back after its own day, never in the past", () => {
  const every = (repeat: Task["repeat"], date: string) => setWhen(task("a"), { date, time: null, repeat });
  assert.equal(nextDay(every("day", TODAY), TODAY), "2026-12-26");
  assert.equal(nextDay(every("day", "2026-12-20"), TODAY), "2026-12-26", "five days late");
  assert.equal(nextDay(every("day", "2026-12-27"), TODAY), "2026-12-28", "done early");
  assert.equal(nextDay(every("week", "2026-12-14"), TODAY), "2026-12-28", "still on Mondays");
  assert.equal(nextDay(every("month", "2026-12-25"), TODAY), "2027-01-25");
  assert.equal(nextDay(task("a", { date: TODAY }), TODAY), null);
});

test("every month on the 31st goes back to the 31st after a short month", () => {
  let current = setWhen(task("rent"), { date: "2027-01-31", time: null, repeat: "month" });
  const days: string[] = [];
  for (let month = 0; month < 3; month++) {
    [current] = finishTask(current, current.date!);
    days.push(current.date!);
  }
  assert.deepEqual(days, ["2027-02-28", "2027-03-31", "2027-04-30"]);
  // Another time of day doesn't start it over, another day does.
  assert.equal(setWhen(current, { ...current, time: "08:00" }).repeatFrom, "2027-01-31");
  assert.equal(setWhen(current, { ...current, date: "2027-05-05" }).repeatFrom, "2027-05-05");
});

test("a finished repeating task leaves a done one behind", () => {
  const bill = setWhen(task("bill"), { date: TODAY, time: "17:00", repeat: "month" });
  const [next, done] = finishTask(bill, TODAY, 7);
  assert.deepEqual([next.id, next.date, next.time, next.doneAt], ["bill", "2027-01-25", "17:00", null]);
  assert.notEqual(done.id, "bill");
  assert.deepEqual([done.date, done.repeat, done.doneAt], [TODAY, null, 7]);
  assert.deepEqual(finishTask(task("once"), TODAY, 7), [task("once", { doneAt: 7 })]);
});

test("deleting a category keeps its tasks; search also finds by category", () => {
  const data = groupItems([home, task("Pay the bill", { categoryId: "home" }), task("Read", { details: "the bill of rights", doneAt: 1 })]);
  assert.deepEqual(ids(searchTasks(data, "bill")), ["Pay the bill", "Read"]);
  assert.deepEqual(ids(searchTasks(data, "home pay")), ["Pay the bill"]);
  assert.deepEqual(searchTasks(data, " "), []);
  const after = applyChange(data, deleteTaskCategory(data, "home"));
  assert.deepEqual([after.taskCategories.length, after.tasks.length, after.tasks.some((item) => item.categoryId)], [0, 2, false]);
});

test("one task changed on two devices", () => {
  const base = setWhen(task("a", { title: "Pay" }), { date: TODAY, time: null, repeat: "week" });
  // Different things: all kept.
  const both = mergeVersions(base, { ...base, important: true }, { ...base, title: "Pay the bill" });
  assert.deepEqual([both.item, both.copy], [{ ...base, important: true, title: "Pay the bill" }, undefined]);
  // Day, time and repeating belong together.
  const cleared = setWhen(base, { date: null, time: null, repeat: null });
  assert.deepEqual(mergeVersions(base, cleared, setWhen(base, { ...base, time: "09:00" })).item, cleared);
  // Two different texts: both kept.
  const { item, copy } = mergeVersions(base, { ...base, title: "Ours" }, { ...base, title: "Theirs" });
  assert.equal((item as Task).title, "Theirs");
  assert.equal(copy!.title, "Ours (other version)");
  assert.notEqual(copy!.id, base.id);
});

test("another start keeps the length, but never goes past midnight", () => {
  const interview = { date: TODAY, time: "15:00", endTime: "16:30", repeat: null };
  assert.equal(setTime(interview, "10:15").endTime, "11:45");
  assert.equal(setTime(interview, "23:00").endTime, null);
  assert.equal(setTime(interview, null).endTime, null);
  assert.equal(setWhen(task("a"), { ...interview, date: null }).endTime, null);
  // Late after it ended, not after it started.
  const meeting = setWhen(task("a"), interview);
  assert.equal(isLate(meeting, TODAY, "16:00"), false);
  assert.equal(isLate(meeting, TODAY, "16:31"), true);
});

test("the schedule shows repeating tasks on every day they come", () => {
  const every = (id: string, repeat: Task["repeat"], date: string, time: string | null = null) => setWhen(task(id), { date, time, repeat });
  const data = groupItems([
    every("daily", "day", "2026-12-28", "20:00"),
    every("weekly", "week", "2026-12-21", "08:00"),
    every("rent", "month", "2026-10-31"),
    task("once", { date: "2026-12-28" }),
    task("finished", { date: "2026-12-28", time: "07:00", doneAt: 1 }),
  ]);
  const on = (day: string) => tasksOn(data, day).map(({ task, again }) => (again ? `${task.id}+` : task.id));
  assert.deepEqual(on("2026-12-27"), []);
  assert.deepEqual(on("2026-12-28"), ["once", "finished", "weekly+", "daily"]);
  assert.deepEqual(on("2026-12-31"), ["rent+", "daily+"]);
  assert.deepEqual(on("2027-02-28"), ["rent+", "daily+"], "the last day of a short month");
  assert.deepEqual(on("2027-03-28"), ["daily+"]);
});

test("search filters for tasks", () => {
  const bank = { ...newTask({ title: "Call the bank", date: "2027-01-01" }), remind: 10 };
  const read = newTask({ title: "Read", details: "https://example.com" });
  const data = groupItems([bank, read]);
  const find = (part: object, words = "") => searchTasks(data, words, { ...NO_FILTERS, ...part }).map((task) => task.title);
  assert.deepEqual(find({ kind: "task" }).sort(), ["Call the bank", "Read"]);
  assert.deepEqual(find({ reminder: true }), ["Call the bank"]);
  assert.deepEqual(find({ link: true }), ["Read"]);
  assert.deepEqual(find({ kind: "text" }), []);
  assert.deepEqual(find({ color: "blue" }), []);
  assert.deepEqual(find({ reminder: true }, "read"), []);
});

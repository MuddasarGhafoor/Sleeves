import assert from "node:assert/strict";
import { test } from "node:test";
import { newNote, type Note } from "./model.ts";
import { compareText, contentOf, describeChanges, differentVersions, keepBefore, withTextOf } from "./versions.ts";

const MINUTE = 60_000;
const note = (body: string, updatedAt = 0, part: Partial<Note> = {}): Note => ({ ...newNote(null, 0), id: "n", body, updatedAt, ...part });
const LINKS = "GitHub: github.com\nLinkedIn: linkedin.com\nCall the electrician on Friday";

test("a text is kept when it was finished, or when a lot is lost at once", () => {
  assert.equal(keepBefore(note("Cal"), note("Call the", 1 * MINUTE)), undefined);
  assert.equal(keepBefore(note(LINKS), note(`${LINKS}!`, 20 * MINUTE)), "hour");
  assert.equal(keepBefore(note(LINKS), note("", MINUTE)), "now");
  assert.equal(keepBefore(note(LINKS), note("Something else that was pasted over all of the text", MINUTE)), "now");
  // Only the color or pin
  assert.equal(keepBefore(note(LINKS), note(LINKS, 0, { pinned: true, color: "blue" })), undefined);
  assert.equal(keepBefore(note(""), note(LINKS, 60 * MINUTE)), undefined);
  assert.equal(keepBefore(null, note(LINKS)), undefined);
});

test("differences are marked by word, whole lines by line", () => {
  assert.deepEqual(compareText(LINKS, "GitHub: github.com\nCall the electrician on Monday"), [
    { text: "GitHub: github.com\n", is: "same" },
    { text: "LinkedIn: linkedin.com\n", is: "old" },
    { text: "Call the electrician on ", is: "same" },
    { text: "Friday", is: "old" },
    { text: "Monday", is: "new" },
  ]);
  assert.deepEqual(compareText("one", "one\ntwo"), [
    { text: "one\n", is: "same" },
    { text: "two", is: "new" },
  ]);
  assert.deepEqual(compareText("milk and bread", "Portfolio: example.com"), [
    { text: "milk and bread\n", is: "old" },
    { text: "Portfolio: example.com", is: "new" },
  ]);
  assert.deepEqual(compareText("same", "same"), [{ text: "same", is: "same" }]);
  assert.deepEqual(compareText("", ""), []);
});

test("nothing gets lost in a comparison, also not in long texts", () => {
  const words = "links from funny instagram reels to work github linkedin\nportfolio".split(" ");
  const pick = (seed: number, length: number) => Array.from({ length }, (_, i) => words[(i * seed + ((i * i) % 7)) % words.length]).join(" ");
  const plain = (text: string) => text.replace(/\s+/g, "");
  for (const [a, b] of [[pick(3, 40), pick(5, 60)], [pick(2, 9000), pick(7, 9000)], ["", pick(3, 10)]]) {
    const parts = compareText(a, b);
    const side = (other: string) => plain(parts.filter((part) => part.is !== other).map((part) => part.text).join(""));
    assert.equal(side("new"), plain(a));
    assert.equal(side("old"), plain(b));
  }
});

test("changes in words", () => {
  assert.equal(describeChanges(note("milk"), note("milk and bread")), "2 words added");
  assert.equal(describeChanges(note("milk and bread"), note("milk")), "2 words removed");
  assert.equal(describeChanges(note("call on Friday"), note("call on Monday")), "1 word added, 1 removed");
  const list = (done: boolean) => note("", 0, { kind: "list", items: [{ id: "1", text: "milk", done }] });
  assert.equal(describeChanges(list(false), list(true)), "Other boxes checked");
  assert.equal(contentOf(list(true)), "\u2611 milk");
});

test("the same text is shown once, and restoring keeps everything but the text", () => {
  const versions = ["b", "b", "a", "now", ""].map((body, index) => ({ revision: 9 - index, note: note(body) }));
  assert.deepEqual(differentVersions(note("now"), versions).map((version) => version.revision), [9, 7]);
  const back = withTextOf(note("now", 5, { pinned: true, color: "blue", categoryId: "work" }), note("old", 1, { title: "Links" }));
  assert.deepEqual([back.body, back.title, back.pinned, back.color, back.categoryId], ["old", "Links", true, "blue", "work"]);
  assert.ok(back.updatedAt > 5);
});

import assert from "node:assert/strict"
import test from "node:test"
import { parseDiffFromFile } from "@pierre/diffs"

import { narrowDiffToLines } from "./diff-lines"

const before = Array.from({ length: 60 }, (_, i) => `line ${i + 1}`)
const after = [...before]
after[4] = "changed 5"
after[29] = "changed 30"
after.splice(50, 0, "inserted")
const diff = parseDiffFromFile(
  { name: "x.ts", contents: `${before.join("\n")}\n` },
  { name: "x.ts", contents: `${after.join("\n")}\n` },
)

test("keeps only the hunk the range touches, and folds the lines before it", () => {
  const narrowed = narrowDiffToLines(diff, { start: 28, end: 31 }, "new")
  assert.equal(narrowed.hunks.length, 1)
  assert.equal(narrowed.hunks[0]!.additionStart, 26)
  assert.equal(narrowed.hunks[0]!.collapsedBefore, 25)
  assert.equal(narrowed.hunks[0]!.unifiedLineStart, diff.hunks[1]!.unifiedLineStart)
})

test("the gap between two kept hunks spans the dropped one", () => {
  const narrowed = narrowDiffToLines(diff, { start: 50, end: 51 }, "new")
  assert.equal(narrowed.hunks.length, 1)
  const ends = narrowDiffToLines(diff, { start: 5, end: 5 }, "new")
  assert.equal(ends.hunks[0]!.collapsedBefore, 0)
  const firstAndLast = narrowDiffToLines(
    { ...diff, hunks: [diff.hunks[0]!, { ...diff.hunks[1]!, additionStart: 900, deletionStart: 900 }, diff.hunks[2]!] },
    { start: 1, end: 60 },
    "new",
  )
  assert.equal(firstAndLast.hunks.length, 2)
  assert.equal(firstAndLast.hunks[1]!.collapsedBefore, diff.hunks[2]!.additionLineIndex - 9)
})

test("a range covering every hunk keeps the diff as it is", () => {
  assert.equal(narrowDiffToLines(diff, { start: 1, end: 61 }, "new"), diff)
})

test("a range that touches no hunk keeps the whole diff", () => {
  assert.equal(narrowDiffToLines(diff, { start: 15, end: 18 }, "new"), diff)
})

test("a deleted file's range reads the old side", () => {
  const gone = parseDiffFromFile({ name: "x.ts", contents: `${before.join("\n")}\n` }, { name: "x.ts", contents: "" })
  assert.equal(narrowDiffToLines(gone, { start: 3, end: 4 }, "old"), gone)
})

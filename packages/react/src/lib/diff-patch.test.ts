import assert from "node:assert/strict"
import test from "node:test"

import { processFile } from "@pierre/diffs"

import { wholePatch } from "./diff-patch"

test("hunks alone get file headers and keep what follows the counts", () => {
  assert.equal(
    wholePatch("a.ts", "@@ -4,2 +4,3 @@ class A {\n one\n-two\n+2\n+3"),
    "--- a/a.ts\n+++ b/a.ts\n@@ -4,2 +4,3 @@ class A {\n one\n-two\n+2\n+3\n",
  )
})

test("a hunk cut after a whole line counts only the lines it still holds", () => {
  const patch = wholePatch("a.ts", "@@ -1,2 +1,2 @@\n-a\n+b\n same\n@@ -90,40 +90,41 @@\n left\n+right")
  assert.match(patch, /@@ -90,1 \+90,2 @@\n left\n\+right\n$/)
  assert.equal(processFile(patch)?.hunks.length, 2)
})

test("a blank line stripped of its space is an unchanged line", () => {
  assert.match(wholePatch("a.ts", "@@ -1,3 +1,3 @@\n a\n\n-b\n+c\n"), /@@ -1,3 \+1,3 @@\n a\n \n-b\n\+c\n$/)
})

test("the note about a missing last newline is not counted", () => {
  assert.match(
    wholePatch("a.ts", "@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b"),
    /@@ -1,1 \+1,1 @@/,
  )
})

test("a changed line that starts with @@ after its sign stays a line", () => {
  assert.match(wholePatch("a.diff", "@@ -1 +1 @@\n-@@ -9 +9 @@\n+x"), /@@ -1,1 \+1,1 @@\n-@@ -9 \+9 @@\n\+x\n$/)
})

test("a hunk of very many lines is read", () => {
  const added = Array.from({ length: 200_000 }, () => "+x").join("\n")
  const patch = wholePatch("a.txt", `@@ -0,0 +1,200000 @@\n${added}`)
  assert.match(patch.slice(0, 80), /@@ -0,0 \+1,200000 @@\n/)
})

test("a side that lost its lines to a cut is placed at the line before it", () => {
  const cut = processFile(wholePatch("x.ts", "@@ -10 +10 @@\n-a"))!
  assert.equal(cut.hunks[0]!.collapsedBefore, 9)
  assert.match(wholePatch("x.ts", "@@ -10,0 +11 @@\n+a"), /@@ -10,0 \+11,1 @@/)
  assert.match(wholePatch("x.ts", "@@ -10,2 +10,2 @@\n-a"), /@@ -10,1 \+9,0 @@/)
})

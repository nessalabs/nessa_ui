import assert from "node:assert/strict"
import test from "node:test"

import type { ChangedFile, ChangeGuide } from "@/lib/change-types"
import { notInGuideLabel, shownGuide } from "./guide-model"

const file = (path: string): ChangedFile => ({
  path, oldPath: null, status: "modified", additions: 1, deletions: 0, binary: false, newBlob: "n", oldBlob: "o",
})
const files = ["a.ts", "b.ts", "c.ts", "d.md"].map(file)
const guide: ChangeGuide = {
  overview: { title: "T", summary: "S", points: ["p"], flow: { unchanged: "same" } },
  parts: [
    { title: "One", body: "x", files: [{ path: "a.ts", lines: { start: 1, end: 3 } }, { path: "gone.ts" }, { path: "a.ts" }] },
    { title: "Two", body: "y", files: [{ path: "b.ts" }] },
  ],
  smaller: { summary: "rest", groups: [{ label: "Docs", files: [{ path: "d.md" }] }, { label: "Old", files: [{ path: "gone.md" }] }] },
}

test("current guide keeps ranges, drops unknown and repeated files, lists the rest", () => {
  const shown = shownGuide(guide, files, false)
  assert.deepEqual(shown.parts[0]!.files.map((f) => [f.file.path, f.lines]), [["a.ts", { start: 1, end: 3 }]])
  const smaller = shown.parts[2]!
  assert.equal(smaller.kind, "smaller")
  assert.deepEqual(smaller.groups!.map((g) => [g.label, g.files.map((f) => f.file.path)]), [
    ["Docs", ["d.md"]],
    [notInGuideLabel, ["c.ts"]],
  ])
  assert.deepEqual(smaller.files.map((f) => f.file.path), ["d.md", "c.ts"])
})

test("a stale guide ignores line ranges", () => {
  assert.equal(shownGuide(guide, files, true).parts[0]!.files[0]!.lines, undefined)
})

test("every changed file shows exactly once in the whole guide, however the guide repeats it", () => {
  const repeating: ChangeGuide = {
    overview: guide.overview,
    parts: [
      { title: "One", body: "", files: [{ path: "a.ts" }, { path: "b.ts" }] },
      { title: "Two", body: "", files: [{ path: "b.ts", lines: { start: 1, end: 2 } }, { path: "a.ts" }] },
    ],
    smaller: {
      summary: "",
      groups: [
        { label: "Docs", files: [{ path: "d.md" }, { path: "a.ts" }] },
        { label: "Docs", files: [{ path: "d.md" }, { path: "c.ts" }] },
      ],
    },
  }
  for (const given of [guide, repeating, { overview: guide.overview, parts: guide.parts }]) {
    const shown = shownGuide(given, files, false)
    const paths = shown.parts.flatMap((p) => p.files.map((f) => f.file.path))
    assert.deepEqual([...paths].sort(), files.map((f) => f.path).sort())
    for (const part of shown.parts) {
      const labels = (part.groups ?? []).map((g) => g.label)
      assert.equal(new Set(labels).size, labels.length)
    }
  }
  const smaller = shownGuide(repeating, files, false).parts.at(-1)!
  assert.deepEqual(smaller.groups!.map((g) => [g.label, g.files.map((f) => f.file.path)]), [["Docs", ["d.md", "c.ts"]]])
})

test("no smaller part when the guide names every file and has none", () => {
  const all: ChangeGuide = { overview: guide.overview, parts: [{ title: "All", body: "", files: files.map((f) => ({ path: f.path })) }] }
  assert.equal(shownGuide(all, files, false).parts.length, 1)
})

test("a guide's rest label holds every unnamed file last, in path order", () => {
  const withRest: ChangeGuide = {
    overview: guide.overview,
    parts: [{ title: "One", body: "", files: [{ path: "b.ts" }] }],
    smaller: { summary: "", groups: [{ label: "Docs", files: [{ path: "d.md" }] }], rest: { label: "Other files" } },
  }
  const shuffled = [file("c.ts"), file("b.ts"), file("d.md"), file("a.ts")]
  const groups = shownGuide(withRest, shuffled, false).parts.at(-1)!.groups!
  assert.deepEqual(groups.map((g) => [g.label, g.rest, g.files.map((f) => f.file.path)]), [
    ["Docs", false, ["d.md"]],
    ["Other files", true, ["a.ts", "c.ts"]],
  ])
  const stale = shownGuide(withRest, shuffled, true).parts.at(-1)!.groups!.at(-1)!
  assert.deepEqual([stale.label, stale.rest], [notInGuideLabel, true])
})

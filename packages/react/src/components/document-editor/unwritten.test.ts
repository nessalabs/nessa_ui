import assert from "node:assert/strict"
import test from "node:test"
import { unwrittenSections, type OutlineBlock } from "./unwritten"

const h = (heading: number): OutlineBlock => ({ heading })
const shown = (...blocks: OutlineBlock[]) => Object.fromEntries(unwrittenSections(blocks))

test("an outline waits from its first section on, and its title does not", () => {
  assert.deepEqual(shown(h(1), h(2), h(2), h(2)), { 1: "next", 2: "later", 3: "later" })
  assert.deepEqual(shown("empty", h(1), "empty", h(2), "empty"), { 3: "next" })
})

test("a section filled in out of order leaves the first empty one next", () => {
  assert.deepEqual(shown(h(1), h(2), h(2), "content", h(2)), { 1: "next", 4: "later" })
})

test("text in a subsection counts for the sections around it only", () => {
  assert.deepEqual(shown(h(1), h(2), h(3), "content", h(3), h(2)), { 4: "next", 5: "later" })
})

/** Says the rule without the walk: a section runs to the next heading as high as its own. */
function plainly(blocks: readonly OutlineBlock[]) {
  const first = blocks.findIndex(block => block !== "empty")
  const waiting = blocks.flatMap((block, at) => {
    if (typeof block === "string" || (at === first && block.heading === 1)) return []
    const rest = blocks.slice(at + 1)
    const end = rest.findIndex(next => typeof next !== "string" && next.heading <= block.heading)
    return (end < 0 ? rest : rest.slice(0, end)).includes("content") ? [] : [at]
  })
  return Object.fromEntries(waiting.map((at, index) => [at, index ? "later" : "next"]))
}

test("every document of up to six blocks follows the rule, and writing never makes a section wait", () => {
  const kinds: OutlineBlock[] = [h(1), h(2), h(3), "content", "empty"]
  let documents: OutlineBlock[][] = [[]]
  for (let size = 0; size <= 6; size++) {
    for (const blocks of documents) {
      const now = shown(...blocks)
      assert.deepEqual(now, plainly(blocks))
      assert.ok(Object.values(now).filter(state => state === "next").length === (Object.keys(now).length ? 1 : 0))
      blocks.forEach((block, at) => {
        if (block !== "empty" || at < blocks.findIndex(other => other !== "empty")) return
        const after = shown(...blocks.slice(0, at), "content", ...blocks.slice(at + 1))
        for (const heading of Object.keys(after)) assert.ok(heading in now)
      })
    }
    documents = documents.flatMap(blocks => kinds.map(kind => [...blocks, kind]))
  }
})

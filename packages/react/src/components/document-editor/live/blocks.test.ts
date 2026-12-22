import assert from "node:assert/strict"
import { test } from "node:test"
import { reread } from "./blocks"
import { habitsOf, readDocument, writeMarkdown } from "./markdown"
import { ontoSource, spliced, splicesBetween, type Splice } from "./splices"
import { chance, headlessEditor, sampleDocuments, seeds } from "./testing-editor"

const editor = headlessEditor()
const pieces = ["a", " ", "\n", "\n\n", "# ", "- ", "  - ", "1. ", "> ", "```\n", "~~~\n", "    ", "**", "*", "_", "`", "[x](u)", "[ref]", "[ref]: https://z.z\n", "|", "| - |\n", "---\n", "===\n", "<div>\n", "</div>", "<!--", "-->", "😀", "日本", "\t", "\\", "&amp;", "\r\n"]

test("LIVE-EDIT-002 reading only what a change touched gives the blocks of the whole document", () => {
  for (let seed = 1; seed <= seeds; seed++) {
    const random = chance(seed)
    let text = random.pick(sampleDocuments)
    const blocks = readDocument(editor, text)
    for (let step = 0; step < 12; step++) {
      const at = random.below(text.length + 1)
      const splice: Splice = { at, remove: random.next() < 0.4 ? Math.min(random.below(12), text.length - at) : 0, insert: random.next() < 0.8 ? random.pick(pieces) : "" }
      const before = text
      text = spliced(text, [splice])
      reread(editor, blocks, text, splice)
      assert.deepEqual(blocks, readDocument(editor, text), `seed ${seed} step ${step}: ${JSON.stringify(before)} ${JSON.stringify(splice)}`)
    }
  }
})

test("LIVE-EDIT-003 the smallest changes turn one text into the other and keep characters whole", () => {
  for (let seed = 1; seed <= seeds * 10; seed++) {
    const random = chance(seed)
    const some = () => Array.from({ length: random.below(14) }, () => random.pick(["a", "b", "😀", "😁", "é", " "])).join("")
    const [before, after] = [some(), some()]
    const splices = splicesBetween(before, after)
    assert.equal(spliced(before, splices), after)
    for (const { at, remove, insert } of splices) {
      for (const part of [before.slice(at, at + remove), insert]) assert.doesNotThrow(() => encodeURIComponent(part), `${before} to ${after}`)
    }
  }
})

test("LIVE-EDIT-003 a change to rewritten text lands beside the same words in the source", () => {
  const source = "* one __two__ three\n* four"
  const rewritten = "- one **two** three\n- four"
  const changed = "- one **two!** three\n- five"
  assert.equal(spliced(source, ontoSource(source, rewritten, splicesBetween(rewritten, changed))), "* one __two!__ three\n* five")
})

test("LIVE-EDIT-004 every block that is read keeps its letters when it is written", () => {
  const letters = (text: string) => text.match(/[\p{L}\p{N}]/gu)?.join("") ?? ""
  for (const text of sampleDocuments) for (const block of readDocument(editor, text)) {
    const source = text.slice(block.start, block.end)
    if (source.includes("[ref]") && !source.includes("]:")) continue
    assert.equal(letters(writeMarkdown(editor, block.nodes, habitsOf(source))), letters(source))
  }
})

import assert from "node:assert/strict"
import { test } from "node:test"
import { MarkdownManager } from "@tiptap/markdown"
import { Schema, type Node } from "@tiptap/pm/model"
import StarterKit from "@tiptap/starter-kit"

import { acrossChip, bareChipEdges, blockMarks, chipNodeName, markdownLiteral, recognizeWords } from "./chat-composer-chip-model"

const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "inline*" },
    text: { group: "inline" },
    composerChip: { group: "inline", inline: true, atom: true },
  },
  marks: { bold: {} },
})

/** A line from a sketch: `#` is a chip, anything else is text. */
const line = (sketch: string): Node =>
  schema.node("doc", null, [schema.node("paragraph", null, sketch.split(/(#)/).filter(Boolean).map((part) =>
    part === "#" ? schema.node(chipNodeName) : schema.text(part)))])

/** Every sketch up to `most` characters over a chip, a letter and a space. */
function* sketches(most: number): Generator<string> {
  let row = [""]
  for (let length = 0; length <= most; length++) {
    yield* row
    row = row.flatMap((each) => ["#", "a", " "].map((next) => each + next))
  }
}

test("every caret position has text beside it once the bare edges are given some", () => {
  for (const sketch of sketches(6)) {
    const doc = line(sketch)
    const edges = new Set(bareChipEdges(doc))
    for (let pos = 1; pos <= sketch.length + 1; pos++) {
      const { nodeBefore, nodeAfter } = doc.resolve(pos)
      const chip = [nodeBefore, nodeAfter].some((node) => node?.type.name === chipNodeName)
      const text = [nodeBefore, nodeAfter].some((node) => node?.isText)
      assert.equal(edges.has(pos), chip && !text, `${JSON.stringify(sketch)} at ${pos}`)
    }
  }
})

test("a step over a chip is one position, and a step back returns", () => {
  for (const sketch of sketches(6)) {
    const doc = line(sketch)
    for (let at = 0; at < sketch.length; at++) {
      const chip = sketch[at] === "#"
      assert.equal(acrossChip(doc, at + 1, 1), chip ? at + 2 : null)
      assert.equal(acrossChip(doc, at + 2, -1), chip ? at + 1 : null)
    }
  }
})

test("by word, the spaces before a chip go with it and any letter stops it", () => {
  for (const sketch of sketches(6)) {
    const doc = line(sketch)
    for (let at = 0; at <= sketch.length; at++) {
      const ahead = /^\s*#/.exec(sketch.slice(at))?.[0].length
      const behind = /#\s*$/.exec(sketch.slice(0, at))?.[0].length
      assert.equal(acrossChip(doc, at + 1, 1, true), ahead ? at + 1 + ahead : null)
      assert.equal(acrossChip(doc, at + 1, -1, true), behind ? at + 1 - behind : null)
    }
  }
})

test("by word, spaces in different formatting are all stepped over", () => {
  const bold = schema.marks.bold!.create()
  const doc = schema.node("doc", null, [schema.node("paragraph", null, [schema.node(chipNodeName), schema.text(" ", [bold]), schema.text(" ")])])
  assert.equal(acrossChip(doc, 4, -1, true), 1)
})

test("square brackets read as a link only when one opens before the pair closes", () => {
  assert.equal(blockMarks("[a](b)").bracketed, true)
  assert.equal(blockMarks("[a]: b").bracketed, true)
  assert.equal(blockMarks("a](b)").bracketed, false)
  assert.equal(blockMarks("[a] (b)").bracketed, false)
  assert.equal(blockMarks("[".repeat(200_000)).bracketed, false)
})

test("recognized words keep every character and leave punctuation as text", () => {
  const link = "https://github.com/a/b/pull/1"
  const recognize = (word: string) => (word === link ? word : null)
  const text = `See (${link}), ${link}.\n${link} not${link}`
  const parts = recognizeWords(text, recognize)
  assert.equal(parts.map((part) => part.text).join(""), text)
  assert.deepEqual(parts.filter((part) => part.chip).map((part) => part.text), [link, link, link])
  assert.deepEqual(recognizeWords("", recognize), [])
})

test("ordinary text reaches the reader as written", () => {
  for (const text of ["snake_case", "a_b/c_d.ts", "a < b && c > d", "C:\\src\\new", "2 * 3 * 4", "~/x ~/y", "arr[0]", "*", "a & b", "@src/my_file_name.ts"]) {
    assert.equal(markdownLiteral(text), text)
  }
})

test("text that Markdown would format is escaped, so it reads back as typed", () => {
  const manager = new MarkdownManager({ extensions: [StarterKit] })
  const read = (markdown: string) => {
    const { content = [] } = manager.parse(markdown)
    return content.map((block) => (block.content ?? []).map((node) => node.type === "text" && !node.marks?.length ? node.text : `<${node.type}>`).join("")).join("|")
  }
  let row = ["x"]
  for (let length = 0; length < 5; length++) {
    row = row.flatMap((each) => ["*", "_", "~", "`", "\\", "a", " "].map((next) => each + next))
    for (const each of row) assert.equal(read(markdownLiteral(`${each}z`)), `${each}z`)
  }
  for (const text of ["x [a](b)", "x &amp; y", "x &lt;", "x ![a](b)"]) assert.equal(read(markdownLiteral(text)), text)
})

test("only the first word of a message is offered as its first", () => {
  const seen: [string, boolean][] = []
  const recognize = (word: string, first: boolean) => { seen.push([word, first]); return null }
  recognizeWords("  /review now, ", recognize, true)
  recognizeWords("/review", recognize)
  assert.deepEqual(seen, [["/review", true], ["now,", false], ["now", false], ["/review", false]])
})

test("characters that pair across a chip or beside formatting are escaped, and the serializer's tags stay text", () => {
  const across = blockMarks("*see \ufffc now*")
  assert.equal(markdownLiteral("*see ", across), "\\*see ")
  assert.equal(markdownLiteral(" now*", across), " now\\*")
  assert.equal(markdownLiteral("x*", blockMarks("x*bold", ["*"])), "x\\*")
  assert.equal(markdownLiteral("2 * 3", blockMarks("2 * 3 bold", ["*"])), "2 * 3")
  assert.equal(markdownLiteral("](x)", blockMarks("[\ufffc](x)")), "\\](x)")
  assert.equal(markdownLiteral("<em>x</em> <b>"), "\\<em>x\\</em> <b>")
})

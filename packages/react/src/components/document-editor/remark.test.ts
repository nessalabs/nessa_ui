import assert from "node:assert/strict"
import { test } from "node:test"
import { BaseCodePlugin } from "@platejs/basic-nodes"
import { BaseCodeBlockPlugin } from "@platejs/code-block"
import { BaseListPlugin } from "@platejs/list"
import { MarkdownPlugin, deserializeMd, markdownToAstProcessor, serializeMd } from "@platejs/markdown"
import { TextApi, createSlateEditor, type Descendant } from "platejs"
import { documentRemarkPlugins, softenLineEndings, type SoftBreakNode } from "./remark"
import { byteOffset, shownToSource, sourceMapping, sourceToShown, type SourceNode } from "./source-map"

const plugins = [BaseCodePlugin, BaseCodeBlockPlugin, BaseListPlugin, MarkdownPlugin.configure({ options: { remarkPlugins: documentRemarkPlugins } })]

function load(markdown: string) {
  const editor = createSlateEditor({ plugins })
  editor.children = deserializeMd(editor, markdown)
  const leaves = Array.from(editor.api.nodes({ at: [], match: node => TextApi.isText(node) }),
    ([node, path]) => ({ path, text: TextApi.isText(node) ? node.text : "", code: TextApi.isText(node) && node.code === true }))
  return { editor, leaves, shown: leaves.map(leaf => leaf.text).join("") }
}

function blockText(node: Descendant): string {
  return TextApi.isText(node) ? node.text : node.children.map(blockText).join("")
}

test("a soft break inside a paragraph reads as a space", () => {
  const { editor } = load("A paragraph wrapped at about eighty-five characters by the agent that\nwrote the research file, then continued.\n")
  assert.equal(editor.children.length, 1)
  assert.equal(blockText(editor.children[0]), "A paragraph wrapped at about eighty-five characters by the agent that wrote the research file, then continued.")
})

test("soft breaks in list items, headings and links read as spaces", () => {
  const { editor } = load("Setext\ntitle\n=====\n\n- a list item\n  wrapped too\n\n[a wrapped\nlink](https://a.b)\n")
  assert.deepEqual(editor.children.map(blockText), ["Setext title", "a list item wrapped too", "a wrapped link"])
})

test("hard breaks stay line breaks", () => {
  const { editor } = load("two trailing spaces  \nthen a backslash\\\nend\n")
  assert.equal(blockText(editor.children[0]), "two trailing spaces\nthen a backslash\nend")
})

test("code blocks keep their lines", () => {
  const { editor } = load("```js\nconst a = 1\n  indented()\n```\n\n    first\n    second\n")
  assert.deepEqual(editor.children.map(block => "children" in block ? block.children.map(blockText) : []), [["const a = 1", "  indented()"], ["first", "second"]])
})

test("inline code keeps its text", () => {
  const { leaves } = load("before `inline\ncode` after\n")
  const code = leaves.filter(leaf => leaf.code)
  assert.deepEqual(code.map(leaf => leaf.text), ["inline\ncode"])
  assert.deepEqual(leaves.filter(leaf => !leaf.code).map(leaf => leaf.text), ["before ", " after"])
})

test("each line ending becomes spaces of the same length, and only in text", () => {
  const tree: SoftBreakNode = { type: "root", children: [
    { type: "paragraph", children: [{ type: "text", value: "a\r\nb\nc\rd" }, { type: "inlineCode", value: "x\ny" }] },
    { type: "code", value: "k\nl" },
  ] }
  softenLineEndings(tree)
  assert.deepEqual(tree, { type: "root", children: [
    { type: "paragraph", children: [{ type: "text", value: "a  b c d" }, { type: "inlineCode", value: "x\ny" }] },
    { type: "code", value: "k\nl" },
  ] })
})

test("comment anchors map the shown text to the source bytes across soft breaks", () => {
  for (const ending of ["\n", "\r\n"]) {
    const markdown = `Intro é line${ending}second line here.${ending}`
    const { editor, leaves, shown } = load(markdown)
    const map = sourceMapping(leaves, markdownToAstProcessor(editor, markdown) as SourceNode, markdown)
    const word = shown.indexOf("second")
    const span = shownToSource(markdown, map.source, map.shownToSource, word, word + "second".length)
    const at = markdown.indexOf("second")
    assert.deepEqual(span, { start: byteOffset(markdown, at), end: byteOffset(markdown, at + "second".length) })
    assert.deepEqual(sourceToShown(markdown, map.source, map.sourceToShown, span!), { start: word, end: word + "second".length })
    const across = shownToSource(markdown, map.source, map.shownToSource, shown.indexOf("line"), word + "second".length)
    const line = markdown.indexOf("line")
    assert.deepEqual(across, { start: byteOffset(markdown, line), end: byteOffset(markdown, at + "second".length) })
    assert.ok(map.shownToSource[shown.indexOf(" second")] >= 0, "the space shown for the soft break pairs with its line ending")
  }
})

test("an edited wrapped paragraph is written back as one line", () => {
  const { editor } = load("first half\nsecond half\n")
  assert.equal(serializeMd(editor).trim(), "first half second half")
})

test("every short document built from wrapping pieces shows no soft line ending and pairs every shown character", () => {
  const pieces = ["word", "\n", "\r\n", "  \n", "\\\n", " `code`", "\n\n", "\n- item", "\n> quote"]
  const documents: string[] = [""]
  for (let length = 0; length < 4; length++) for (const prefix of documents.splice(0)) for (const piece of pieces) documents.push(prefix + piece)
  for (const body of documents) {
    const markdown = `start ${body} end\n`
    const { editor, leaves, shown } = load(markdown)
    const tree = markdownToAstProcessor(editor, markdown) as SourceNode
    const breaks = (node: SourceNode): number => (node.type === "break" ? 1 : 0) + (node.children ?? []).reduce((sum, child) => sum + breaks(child), 0)
    assert.equal((shown.match(/\n/g) ?? []).length, breaks(tree), JSON.stringify(markdown))
    assert.equal(shown.includes("\r"), false, JSON.stringify(markdown))
    const map = sourceMapping(leaves, tree, markdown)
    for (let index = 0; index < shown.length; index++) assert.ok(map.shownToSource[index] >= 0, `${JSON.stringify(markdown)} shown ${index}`)
  }
})

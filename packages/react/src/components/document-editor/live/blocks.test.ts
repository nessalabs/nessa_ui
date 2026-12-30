import assert from "node:assert/strict"
import { test } from "node:test"
import { reread } from "./blocks"
import { markdownToAstProcessor } from "@platejs/markdown"
import type { TElement } from "platejs"
import { covered } from "./covered"
import { habitsOf, readDocument, wordsOf, writeMarkdown } from "./markdown"
import { differing, endingAt, ontoSource, spliced, splicesBetween, type Splice } from "./splices"
import { livePlugins, type MarkdownNode } from "./syntax"
import { LiveView } from "./view"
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

test("LIVE-EDIT-002 reading only what a change touched holds for lines in any order", () => {
  const lines = ["a", "- a", "- ", "2.", "1. a", "  - b", "   b", "> c", "", "", "", "    d", "```", "   ", "| a |", "| - |", "[a]: b", "<div>", "</div>", "---", "===", "# h", "  ", "2. b", "\tc", "*", "<!--", "-->", "[a]"]
  const inserts = ["x", " ", "  ", "\n", "\n\n", "- ", "1", "    ", "```", "> ", "<", ">", "#", "\t", "[a]: c\n"]
  for (let seed = 1; seed <= seeds * 20; seed++) {
    const random = chance(seed)
    const text = Array.from({ length: 1 + random.below(7) }, () => random.pick(lines)).join("\n")
    const at = random.below(text.length + 1)
    const splice: Splice = { at, remove: random.next() < 0.4 ? Math.min(random.below(4), text.length - at) : 0, insert: random.next() < 0.8 ? random.pick(inserts) : "" }
    const blocks = readDocument(editor, text)
    const next = spliced(text, [splice])
    reread(editor, blocks, next, splice)
    assert.deepEqual(blocks, readDocument(editor, next), `seed ${seed}: ${JSON.stringify(text)} ${JSON.stringify(splice)}`)
  }
})

test("LIVE-EDIT-002 a change in a long list reads only the items around it", () => {
  const text = Array.from({ length: 300 }, (_, index) => `- item ${index}`).join("\n")
  const blocks = readDocument(editor, text)
  const splice = { at: text.indexOf("150"), remove: 0, insert: "x" }
  const { added } = reread(editor, blocks, spliced(text, [splice]), splice)
  assert.ok(added.length < 6, `${added.length}`)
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

test("LIVE-EDIT-003 letters come or go where the caret says, whenever that gives the same text", () => {
  let moved = 0
  for (let seed = 1; seed <= seeds * 50; seed++) {
    const random = chance(seed)
    const some = (most: number) => Array.from({ length: random.below(most) }, () => random.pick(["a", "b", "😀", "😁"]))
    const letters = some(9)
    const from = random.below(letters.length + 1)
    const put = some(5)
    const without = letters.join("")
    const withIt = [...letters.slice(0, from), ...put, ...letters.slice(from)].join("")
    const place = letters.slice(0, from).join("").length
    const whole = put.join("")
    for (const [before, after, caret, expected] of [
      [without, withIt, place + whole.length, { at: place, remove: 0, insert: whole }],
      [withIt, without, place, { at: place, remove: whole.length, insert: "" }],
    ] as const) {
      const found = differing(before, after)
      if (!found) continue
      const told = endingAt(before, found, caret)
      assert.deepEqual(told, expected)
      if (told.at !== found.at) moved++
      const anywhere = endingAt(before, found, random.below(after.length + 1))
      assert.equal(spliced(before, [anywhere]), after)
    }
  }
  assert.ok(moved > seeds, "no letters were moved")
})

test("LIVE-EDIT-003 a change to rewritten text lands beside the same words in the source", () => {
  const source = "* one __two__ three\n* four"
  const rewritten = "- one **two** three\n- four"
  const changed = "- one **two!** three\n- five"
  assert.equal(spliced(source, ontoSource(source, rewritten, splicesBetween(rewritten, changed))), "* one __two!__ three\n* five")
})

test("LIVE-EDIT-004 every block that is read keeps its letters when it is written", () => {
  const letters = (text: string) => text.replaceAll("&#8203;", "").replace(/^ *\d+[.)]\s/gm, "").match(/[\p{L}\p{N}]/gu)?.join("") ?? ""
  for (const text of sampleDocuments) for (const block of readDocument(editor, text)) {
    const source = text.slice(block.start, block.end)
    if (source.includes("[ref]") && !source.includes("]:") || source.includes("[text ![pic]")) continue
    assert.equal(letters(writeMarkdown(editor, block.nodes, habitsOf(source))), letters(source))
  }
})

test("LIVE-EDIT-015 what is nested or tangled too deep to draw is shown as its own text", () => {
  const depthOf = (nodes: readonly unknown[]): number => 1 + Math.max(0, ...nodes.map(node => depthOf((node as { children?: unknown[] }).children ?? [])))
  const steps = Array.from({ length: 80 }, (_, index) => `${"  ".repeat(index)}- word`).join("\n")
  const hostile = [">".repeat(5_000) + " word", "- ".repeat(5_000) + "word", "1. > ".repeat(3_000) + "word", "*".repeat(9_999) + "word", "[".repeat(9_999) + "word", "*a _b ".repeat(5_000) + "word", `${"**a ".repeat(240)}\n`.repeat(20) + "word", `a${" ".repeat(80_000)}word`, steps]
  for (const text of hostile) {
    const blocks = readDocument(editor, `before\n\n${text}\n\nafter\n`)
    const nodes = blocks.flatMap(block => block.nodes)
    const words = JSON.stringify(nodes)
    assert.ok(depthOf(nodes) < 80)
    for (const word of ["before", "word", "after"]) assert.ok(words.includes(word), text.slice(0, 20))
  }
})

test("LIVE-EDIT-005 a picture inside a link is shown, and stays a link when the text beside it changes", () => {
  const text = "Status [![build](https://a.b/c.svg)](https://a.b) today\n"
  const nodes = readDocument(editor, text).flatMap(block => block.nodes)
  assert.deepEqual(nodes.map(node => node.type), ["p", "img", "p"])
  const view = new LiveView(editor)
  view.reset(text)
  editor.tf.select(view.pointAt(text.indexOf(" today") + 6)!)
  editor.tf.insertText("!")
  view.take()
  assert.equal(view.text, "Status [![build](https://a.b/c.svg)](https://a.b) today!\n")
  assert.deepEqual(view.problems(), [])
})

test("LIVE-EDIT-015 no stretch of words holds more marks than can be paired in a moment", () => {
  const starts = ["", "", "", "- ", "* ", "1. ", "2. ", "2) ", "  - ", "    - ", "     1. ", "   2. ", "> ", "> - ", ">> ", "> 2. ", "# ", "#", "| ", "a | ", "-", "\t- ", "  ", "[a]: b\n", "[a]: "]
  const rows = ["| - |", "| - | - |", "- | -", "", ">", "---", "```", "-", "1.", "> | - |"]
  const marks = "**a ".repeat(100)
  let most = 0
  for (let seed = 1; seed <= seeds * 3; seed++) {
    const random = chance(seed)
    const again = random.pick([1, 12])
    const some = Array.from({ length: again > 1 ? 2 + random.below(4) : 12 }, () => random.next() < 0.25 ? random.pick(rows) : random.pick(starts) + marks + random.pick(["", "|", "| b"]))
    const text = Array(again).fill(some.join("\n")).join("\n")
    const visit = (node: MarkdownNode) => {
      if (["paragraph", "heading", "tableCell"].includes(node.type)) {
        const written = covered(editor, text).flat.slice(node.position!.start.offset, node.position!.end.offset)
        const found = written.match(/[*_~[\]]/g)?.length ?? 0
        most = Math.max(most, found)
        assert.ok(found <= 900, `seed ${seed}: ${found} in ${JSON.stringify(text.replaceAll(marks, "MARKS"))}`)
      } else node.children?.forEach(visit)
    }
    visit(markdownToAstProcessor(editor, covered(editor, text).flat, { remarkPlugins: livePlugins }) as unknown as MarkdownNode)
  }
  assert.ok(most > 200)
})

test("LIVE-EDIT-015 words that would take the square of their length to read are shown as written", () => {
  const long = [
    `[ ${"lorem ipsum ".repeat(20_000)}`, `[${"lorem ipsum ".repeat(20_000)}](https://a.b)`, "a <!-- ".repeat(20_000), "\\``` ".repeat(20_000),
    `https://a.b/c${".".repeat(100_000)}`, `https://a.b/c${"&a;".repeat(40_000)}`, "- - {\\".repeat(20_000), "a&\\&".repeat(20_000), `a ${"<!-- word\n11. ".repeat(12_000)}`,
  ]
  for (const text of long) {
    const from = performance.now()
    const blocks = readDocument(editor, `before\n\n${text}\n\nafter\n`)
    assert.ok(performance.now() - from < 5_000, text.slice(0, 20))
    assert.ok(covered(editor, text).lines.length > 0)
    assert.equal(blocks.length, 3)
    assert.ok(wordsOf(blocks[1].nodes).replace(/\s/g, "").includes(text.slice(20, 220).replace(/\s/g, "")), text.slice(0, 20))
  }
  const cutStretch = `a ${"<!-- word\n11. ".repeat(12_000)}`
  const cutFlat = covered(editor, cutStretch).flat
  assert.ok(!cutFlat.slice(0, 200).includes("11."), "earlier lines upgraded to cut once stretch exceeds longestStretch")
  assert.ok(!cutFlat.slice(-200).includes("11."), "trailing lines without cut characters are also covered")
  for (const text of ["lorem ipsum ".repeat(3_000), `[a](b) ${"lorem ipsum ".repeat(1_500)}`, `${"see `a` and <b>c</b> ".repeat(80)}`, `a${".".repeat(400)}`]) assert.deepEqual(covered(editor, text).lines, [])
})

test("LIVE-EDIT-015 covering words keeps where every block begins and ends", () => {
  const starts = ["", "", "- ", "1. ", "> ", "# ", "  ", "    ", "<div>", "</div>", "<b>", "<!-- ", "<pre>", "<?a ", "``` ", "~~~ ", "- <div>", "> <!-- ", "## ", "- ```js\n  ", "1. ~~~\n   ", "> ```\n> ", "<?", "- <?", "<![CDATA[", "- > <?", "> - > <!-- ", "- > ", "> 1. - ```js\n>    ", "<b data_x=\"", "<b title=\"a_b\">", "| a\\|b | "]
  const ends = ["", "", "", "", "</pre>", "-->", "?>", "]]>", "</b>", "\\", "\">", " | b |"]
  const rows = ["", "", "```", "~~~", "```js", "-->", "</pre>", "?>", "<div>", "</div>", "<b>", "---", "===", "- a", "word", "a </pre> b", "a --> b", "a ]]> b", "| - |", "  ```", "> ```", "  > body", "  > ?>", "# after", "| - | - |"]
  const holding = ["blockquote", "list", "listItem", "table", "tableRow"]
  const placesIn = (nodes: MarkdownNode[] = []): unknown[] => nodes.flatMap(node => [[node.type, node.position!.start.offset, node.position!.end.offset], ...holding.includes(node.type) ? placesIn(node.children) : []])
  const places = (text: string) => placesIn((markdownToAstProcessor(editor, text, { remarkPlugins: livePlugins }) as unknown as MarkdownNode).children)
  const word = "x".repeat(20_001)
  for (const text of [`# ${word.repeat(3)}\nafter\n`, `- \`\`\`js\n  ${"[".repeat(501)}\n  \`\`\`\nafter\n`, `<?${"?".repeat(500)}\ntext\n?>\nafter\n`, `<![CDATA[${word}]]>\nafter\n`, `<b data_x="${word}">\n# after\n`, `- > <?${"?".repeat(501)}\n  > body\n  > ?>\nafter\n`, `<b title="${"?".repeat(501)}>\n# after\n`, `[a]:  \nb${")".repeat(501)}\nafter\n`, `a | b\n- | -\n${word} \` \\| \` | ${word.repeat(3)}\nafter\n`])
    assert.deepEqual(places(covered(editor, text).flat), places(text), text.slice(0, 20))
  let hidden = 0
  for (let seed = 1; seed <= seeds; seed++) {
    const random = chance(seed)
    const words = random.next() < 0.1 ? random.pick(["a\\\\b & ", "word "]).repeat(random.pick([2_000, 13_000])) : random.pick(["`a` <b> ", "`a ", "a <!-- ", "a <b ", "[a ", "????", ".<!,", "x"]).repeat(130)
    const text = Array.from({ length: 14 }, () => random.next() < 0.5 ? random.pick(rows) : random.pick(starts) + words + random.pick(ends)).join("\n")
    const { flat, lines } = covered(editor, text)
    hidden += lines.length
    assert.equal(flat.length, text.length)
    assert.deepEqual(places(flat), places(text), `seed ${seed}: ${JSON.stringify(text.replaceAll(words, "WORDS"))}`)
  }
  assert.ok(hidden > 50)
})

test("LIVE-EDIT-015 lines that go on without the mark of their list are shown as written once there are too many", () => {
  for (const line of ["and on it goes\n", "[a]:\n"]) {
    const text = "- item\n" + line.repeat(1_200)
    assert.equal(covered(editor, text).flat.length, text.length)
    assert.ok(covered(editor, text).lines.length > 1_000)
    assert.equal(readDocument(editor, text).flatMap(block => block.nodes).length, 1)
  }
  assert.deepEqual(covered(editor, "- item\n" + "and on it goes\n".repeat(900)).lines, [])
})

test("LIVE-EDIT-015 long lists, tables, code and changelogs are read as what they are", () => {
  const many = (count: number, line: (index: number) => string) => Array.from({ length: count }, (_, index) => line(index)).join("\n")
  const nodesOf = (text: string) => readDocument(editor, text).flatMap(block => block.nodes)
  for (const line of [() => "- **a** and [b](c)", (index: number) => `${index + 1}. **a** and [b](c)`, (index: number) => index % 2 ? "  - **a** [b](c)" : "- **a** [b](c)"])
    assert.ok(nodesOf(many(400, line)).every(node => node.listStyleType))
  assert.equal(nodesOf(`| a | b |\n| - | - |\n${many(300, () => "| **a** | [b](c) |")}`)[0].type, "table")
  const code = `\`\`\`json\n${"[1,2],".repeat(400)}\n  ${"[3],".repeat(400)}\n\`\`\``
  const [block] = nodesOf(code)
  assert.equal(block.type, "code_block")
  assert.deepEqual(block.children.map(line => (line as TElement).children[0].text), code.split("\n").slice(1, -1))
  const changelog = `${many(800, index => `- Fix [#${index}]`)}\n\n${many(800, index => `[#${index}]: https://a.b/${index}`)}\n`
  assert.equal(nodesOf(changelog).filter(node => JSON.stringify(node).includes('"type":"a"')).length, 800)
})

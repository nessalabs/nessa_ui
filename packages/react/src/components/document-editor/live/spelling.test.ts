import assert from "node:assert/strict"
import { test } from "node:test"
import type { Descendant, TElement } from "platejs"
import { habitsOf, readDocument, spellingsFor, writeMarkdown } from "./markdown"
import { distance, hung, plainSpaces, shapesOf } from "./rewrite"
import { chance, headlessEditor, seeds } from "./testing-editor"

const editor = headlessEditor()
const text = (words: string) => [{ text: words }]

/** Returns how some nodes are written so that they read back as the same, or what came closest. */
function said(nodes: readonly Descendant[], ways = spellingsFor("")) {
  let closest = ""
  for (const spelling of ways) {
    const written = writeMarkdown(editor, nodes, habitsOf(""), spelling)
    if (!distance(shapesOf(readDocument(editor, written).flatMap(block => block.nodes)), shapesOf(nodes)) && !/&#x(?!20;)[\da-f]+;/i.test(written)) return { fits: true, written }
    closest = written
  }
  return { fits: false, written: closest }
}

const kinds = [{}, { bold: true }, { italic: true }, { bold: true, italic: true }, { code: true }, { strikethrough: true }, { bold: true, strikethrough: true }, { italic: true, strikethrough: true }, { bold: true, code: true }, { bold: true, italic: true, strikethrough: true }, "link", "bold link"] as const
type Run = (typeof kinds)[number]
const run = (kind: Run, words: string): Descendant => typeof kind === "string"
  ? { type: "a", url: "https://x.y", children: [{ text: words, ...kind === "bold link" && { bold: true } }] }
  : { text: words, ...kind }

/** Puts the empty texts around links that an editor keeps there. */
const line = (runs: readonly Descendant[]): TElement => ({ type: "p", children: runs.flatMap((each, index) => each.type === "a" ? [...index && runs[index - 1].type !== "a" ? [] : [{ text: "" }], each, ...index === runs.length - 1 ? [{ text: "" }] : []] : [each]) })

/** Lists every line of one or two runs with the words for pairs, and of three with the others: of words with different marks, with letters, points and brackets where the marks open and close. */
function* everyLine(words: readonly string[], inPairs = words): Generator<TElement> {
  for (const one of kinds) for (const first of inPairs) {
    yield line([run(one, first)])
    for (const two of kinds) if (two !== one) for (const second of inPairs) {
      yield line([run(one, first), run(two, second)])
      if (words.includes(first) && words.includes(second)) for (const three of kinds) if (three !== two) for (const third of words) yield line([run(one, first), run(two, second), run(three, third)])
    }
  }
}

const item = (listStyleType: string, indent: number, words = "w") => ({ type: "p", indent, listStyleType, ...listStyleType === "todo" && { checked: false }, children: text(words) })
const paragraph = (indent?: number, words = "w") => ({ type: "p", ...indent && { indent }, children: text(words) })
const cell = (type: string) => ({ type: "tr", children: [{ type, children: [paragraph()] }] })
const blocks: readonly TElement[] = [
  paragraph(), paragraph(1), paragraph(2), paragraph(undefined, ""), paragraph(1, ""), paragraph(2, ""),
  ...[1, 2, 3].map(indent => item("disc", indent)), ...[1, 2].map(indent => item("decimal", indent)), ...[1, 2].map(indent => item("todo", indent)),
  item("disc", 1, ""), item("disc", 2, ""), item("decimal", 1, ""), item("todo", 1, ""),
  { type: "h2", children: text("w") }, { type: "h2", children: text("") }, { type: "hr", children: text("") }, { type: "blockquote", children: [paragraph()] }, { type: "blockquote", children: [paragraph(undefined, "")] },
  { type: "code_block", children: [{ type: "code_line", children: text("w") }] }, { type: "table", children: [cell("th"), cell("td")] },
]

const report = (unsaid: readonly string[]) => assert.equal(unsaid.length, 0, `${unsaid.length}\n${unsaid.slice(0, 20).join("\n")}`)

test("LIVE-EDIT-021 every line of up to three marked runs has a spelling that reads back as it", () => {
  const unsaid: string[] = []
  let lines = 0
  const complete = seeds > 100
  const words = ["a", "a:", "(a"]
  for (const line of everyLine(words, [...words, "注：", " a", "a ", "a\\", "🎉", "a\u200bb"])) {
    if (!complete && lines++ % 23) continue
    const { fits, written } = said([line])
    if (!fits) unsaid.push(`${JSON.stringify(line.children)}\n   ${written}`)
  }
  report(unsaid)
})

test("LIVE-EDIT-021 every small document of lists, quotes and empty paragraphs has a spelling that reads back as it", () => {
  const unsaid: string[] = []
  const check = (chosen: readonly TElement[]) => {
    const { fits, written } = said(hung(structuredClone(chosen) as TElement[]))
    if (!fits) unsaid.push(`${JSON.stringify(shapesOf(chosen).map(({ kind, indent, words }) => [kind, indent, words].join(" ")))}\n   ${JSON.stringify(written)}`)
  }
  for (const one of blocks) {
    check([one])
    for (const two of blocks) {
      check([one, two])
      if (seeds > 100) for (const three of blocks) check([one, two, three])
    }
  }
  const random = chance(seeds)
  for (let count = seeds * 10; count; count--) check(Array.from({ length: 3 + random.below(5) }, () => random.pick(blocks)))
  report(unsaid)
})

test("LIVE-EDIT-021 every line has a spelling in a heading, an item, a quote and a table cell too", () => {
  const unsaid: string[] = []
  const places: readonly ((children: Descendant[]) => TElement)[] = [
    children => ({ type: "h2", children }), children => ({ type: "p", indent: 1, listStyleType: "disc", children }), children => ({ type: "p", indent: 1, listStyleType: "todo", checked: false, children }),
    children => ({ type: "blockquote", children: [{ type: "p", children }] }),
    children => ({ type: "table", children: [cell("th"), { type: "tr", children: [{ type: "td", children: [{ type: "p", children }] }] }] }),
  ]
  const hard = ["a", "a:", "C:\\", "C:\\\nb", "C:\\\\\nb", "\\\n", "a\nb", "a\\  b", "a\\  ", "🎉"]
  let lines = 0
  for (const line of everyLine([], hard)) if (!line.children.some(child => child.code && String(child.text).includes("\n"))) for (const place of places) {
    if (seeds <= 100 && lines++ % 29) continue
    const { fits, written } = said([place(line.children as Descendant[])])
    if (!fits) unsaid.push(`${JSON.stringify(line.children)}\n   ${JSON.stringify(written)}`)
  }
  report(unsaid)
})

test("LIVE-EDIT-021 the listing finds what the plain spellings can't say", () => {
  const lines = [...everyLine(["a", "a:"])].filter((_, index) => index % 20 === 0)
  for (const ways of [spellingsFor("").slice(0, 1), spellingsFor("").slice(0, 2)]) assert.ok(lines.some(line => !said([line], ways).fits))
})

test("LIVE-EDIT-021 a space beside a mark counts as the words around it do", () => {
  const line = (...children: Descendant[]) => ({ type: "p", children })
  assert.deepEqual(plainSpaces(line({ text: "a" }, { text: " b ", bold: true }, { text: "c" })), line({ text: "a " }, { text: "b", bold: true }, { text: " c" }))
  assert.deepEqual(plainSpaces(line({ text: "a", bold: true }, { text: " " }, { text: "b", bold: true })), line({ text: "a b", bold: true }))
  assert.deepEqual(plainSpaces(line({ text: "a\nb", code: true })), line({ text: "a", code: true }, { text: "\n" }, { text: "b", code: true }))
  assert.deepEqual(plainSpaces(line({ text: " a ", code: true })), line({ text: " a ", code: true }))
})

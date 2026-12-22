import { getMergedOptionsDeserialize, getMergedOptionsSerialize, markdownToAstProcessor, mdastToSlate, serializeMd } from "@platejs/markdown"
import { ElementApi, TextApi, type Descendant, type SlateEditor, type TElement } from "platejs"
import remarkGfm from "remark-gfm"
import { softened } from "../remark"
import { covered, hiddenLines } from "./covered"

export interface MarkdownNode {
  type: string
  value?: string
  children?: MarkdownNode[]
  position?: { start: { offset?: number }; end: { offset?: number } }
  [key: string]: unknown
}

/** One top-level Markdown block, or one item of a top-level list: where it is written and what it shows. */
export interface Block {
  start: number
  end: number
  nodes: TElement[]
  /** Whether it is an item of the same list as the block before it. */
  follows: boolean
  readonly definitions: string
  /** How many blank paragraphs the editor shows before it. The Markdown does not hold them. */
  blanks: number
}

interface FromMarkdown { transforms?: unknown[] }

/** Leaves footnotes, and addresses written so they are no link, as text. */
function remarkAsWritten(this: { data(): object }) {
  const data = this.data() as { micromarkExtensions?: object[]; fromMarkdownExtensions?: (FromMarkdown | FromMarkdown[])[] }
  data.fromMarkdownExtensions = data.fromMarkdownExtensions?.flat().map(extension => ({ ...extension, transforms: [] }))
  data.micromarkExtensions = [
    ...data.micromarkExtensions ?? [],
    { disable: { null: ["gfmFootnoteDefinition", "gfmFootnoteCall", "gfmPotentialFootnoteCall"] } },
  ]
}

/** The Markdown syntax of a live document. */
export const livePlugins = [[remarkGfm, { tablePipeAlign: false }], remarkAsWritten] as never

const deepest = 60
/** Tells whether something is nested deeper than an editor can draw. O(n). */
function tooDeep(node: MarkdownNode) {
  let level: MarkdownNode[] = [node]
  for (let depth = 0; level.length; depth++) {
    if (depth > deepest) return true
    level = level.flatMap(each => each.children ?? [])
  }
  return false
}

/** Shows a stretch as the text it is written in. */
function asWritten(text: string, start: number, end: number): MarkdownNode {
  const position = { start: { offset: start }, end: { offset: end } }
  return { type: "paragraph", children: [{ type: "html", value: text.slice(start, end), position }], position }
}

/** Reads Markdown with the syntax a live document shows. Anyone may write it, so lines that would take too long to read or draw stay text. O(n). */
export function readMarkdown(editor: SlateEditor, text: string): MarkdownNode {
  const { flat, lines } = covered(text)
  const tree = markdownToAstProcessor(editor, flat, { remarkPlugins: livePlugins }) as unknown as MarkdownNode
  const kept = (node: MarkdownNode): MarkdownNode => {
    const start = node.position?.start.offset ?? 0
    const end = node.position?.end.offset ?? 0
    const inside = lines.filter(({ at }) => at >= start && at < end)
    if (!inside.length && !tooDeep(node)) return node
    if (node.type === "code" || node.type === "html") {
      let next = 0
      return { ...node, value: node.value?.replace(hiddenLines, () => inside[next++]?.text ?? "") }
    }
    if (node.type === "list") return { ...node, children: node.children?.map(kept) }
    if (node.type !== "listItem") return asWritten(text, start, end)
    return { ...node, children: [asWritten(text, node.children?.[0]?.position?.start.offset ?? start, end)] }
  }
  return { ...tree, children: tree.children?.map(kept) }
}

/** Tells whether a node shows nothing at all. */
const showsNothing = ({ type, value, children }: MarkdownNode): boolean =>
  !value && !["image", "imageReference", "break"].includes(type) && !children?.some(child => !showsNothing(child))

const lineBreak = /^<br\s*\/?>$/i

/** A checklist item without words. Markdown reads its box as words, so that a new item would lose it. */
const emptyBox = /^\[([ xX])\]$/

const writtenAs = ({ position }: MarkdownNode, source: string, shift: number) => source.slice((position?.start.offset ?? 0) - shift, (position?.end.offset ?? 0) - shift)

function spacesAtEnd(text: string) {
  let from = text.length
  while (from > 0 && text[from - 1] === " ") from--
  return text.slice(from)
}

/** Prepares one parsed block for the editor without losing any of its text. */
function shown(node: MarkdownNode, source: string, shift: number): MarkdownNode {
  const from = (node.position?.start.offset ?? shift) - shift
  const to = (node.position?.end.offset ?? shift) - shift
  if (node.type.startsWith("link") && showsNothing(node)) return { type: "html", value: source.slice(from, to) }
  if (node.type === "definition")
    return { type: "paragraph", children: [{ type: "html", value: source.slice(from, to) }] }
  if (node.type === "text") return { ...node, value: softened((node.value ?? "").replace(/\r\n/g, "\n")) }
  if (node.type === "html" && lineBreak.test(node.value ?? "")) return { type: "html", value: "<br />" }
  if (node.value !== undefined) return { ...node, value: node.value.replace(/\r\n?/g, "\n") }
  if (!node.children) return node
  const children = node.children.map(child => shown(child, source, shift))
    .map(child => child.type === "html" && (node.type === "listItem" || node.type === "blockquote") ? { type: "paragraph", children: [child] } : child)
  if (node.type === "listItem" && children.length && children[0].type !== "paragraph") children.unshift({ type: "paragraph", children: [] })
  const box = node.type === "listItem" && typeof node.checked !== "boolean" && node.children[0]?.type === "paragraph" ? emptyBox.exec(writtenAs(node.children[0], source, shift).trimEnd()) : null
  if (box) {
    const end = endOfLine(source, (node.children[0].position?.start.offset ?? shift) - shift)
    const spaces = spacesAtEnd(source.slice(0, end))
    const words = spaces ? [{ type: "text", value: spaces }] : []
    return { ...node, checked: box[1] !== " ", children: [{ type: "paragraph", children: words }, ...children.slice(1)] }
  }
  if (node.type === "paragraph" || node.type === "heading") {
    const rest = source.slice(to, endOfLine(source, to))
    const spaces = rest.trim() ? undefined : spacesAtEnd(source.slice(from, to) + rest)
    if (spaces && children.length) children.push({ type: "text", value: spaces })
  }
  return { ...node, children }
}

/** Lists the link definitions written inside a block, each on one line. */
function definitionsIn(node: MarkdownNode, source: string, shift: number): string {
  if (node.type === "definition")
    return source.slice((node.position?.start.offset ?? 0) - shift, (node.position?.end.offset ?? 0) - shift).replace(/\s*[\r\n]+[>\s]*/g, " ") + "\n\n"
  return node.children?.map(child => definitionsIn(child, source, shift)).join("") ?? ""
}

const holders = new Set(["td", "th", "blockquote"])
const lines = /^(?:p|h[1-6])$/

/** Tells whether a block stands inside a node, however deep in links. */
const holdsBlock = (editor: SlateEditor, node: Descendant): boolean =>
  ElementApi.isElement(node) && (!editor.api.isInline(node) || node.children.some(child => holdsBlock(editor, child as Descendant)))

/** Separates blocks such as images from the text they were written in the middle of. */
function apart(editor: SlateEditor, element: TElement): TElement[] {
  const inline = (node: Descendant) => TextApi.isText(node) || editor.api.isInline(node)
  const linked = (child: TElement) => element.type === "a" ? { ...child, link: element.url } : child
  if (!element.children.some(inline)) return editor.api.isInline(element) || lines.test(element.type) ? (element.children as TElement[]).map(linked) : [element]
  const holds = holders.has(element.type)
  const parts: TElement[] = []
  let run: Descendant[] = []
  const close = () => {
    if (run.some(node => !TextApi.isText(node) || node.text)) parts.push({ ...holds ? { type: "p" } : element, children: tidy(editor, run, true) } as TElement)
    run = []
  }
  for (const child of element.children as Descendant[]) {
    if (inline(child)) run.push(child)
    else { close(); parts.push(linked(child as TElement)) }
  }
  close()
  return holds ? [{ ...element, children: parts }] : parts
}

const listProps = ["indent", "listStyleType", "listStart", "checked"]

/** Gives nodes the shape the editor keeps: joined text of equal marks, text around inline elements, and lists of paragraphs only. */
function tidy(editor: SlateEditor, nodes: readonly Descendant[], inline: boolean): Descendant[] {
  const result: Descendant[] = []
  for (const node of nodes) {
    if (TextApi.isText(node)) {
      const last = result.at(-1)
      if (last && TextApi.isText(last) && TextApi.equals(last, node, { loose: true })) result[result.length - 1] = { ...last, text: last.text + node.text }
      else if (last && TextApi.isText(last) && !last.text) result[result.length - 1] = node
      else if (node.text || !last || !TextApi.isText(last)) result.push(node)
      continue
    }
    const children = node.children as Descendant[]
    const holdsBlocks = children.some(child => holdsBlock(editor, child))
    const props = node.type === "p" ? node : Object.fromEntries(Object.entries(node).filter(([key]) => !listProps.includes(key))) as TElement
    const element = { ...props, children: tidy(editor, children.length ? children : [{ text: "" }], !holdsBlocks) }
    if (inline && !TextApi.isText(result.at(-1))) result.push({ text: "" })
    result.push(...holdsBlocks ? apart(editor, element) : [element])
  }
  if (inline && !TextApi.isText(result.at(-1))) result.push({ text: "" })
  return result
}

const definitionsUsed = (node: MarkdownNode, definitions: ReadonlyMap<unknown, MarkdownNode>): MarkdownNode[] => [
  ...node.type.endsWith("Reference") && definitions.has(node.identifier) ? [definitions.get(node.identifier)!] : [],
  ...node.children?.flatMap(child => definitionsUsed(child, definitions)) ?? [],
]

/** Turns one parsed block into editor nodes. A block the editor has no form for shows as its own text. */
function nodesOf(editor: SlateEditor, { node, start, end, follows }: Piece, definitions: ReadonlyMap<unknown, MarkdownNode>, source: string, shift: number): TElement[] {
  const options = getMergedOptionsDeserialize(editor, { remarkPlugins: livePlugins })
  const root = { type: "root", children: [...definitionsUsed(node, definitions), shown(node, source, shift)] }
  const nodes = mdastToSlate(root as never, options) as Descendant[]
  const blocks = nodes.map(each => TextApi.isText(each) ? { type: "p", children: [each] } : each as TElement)
  if (follows) delete (blocks[0] as Partial<TElement> | undefined)?.listRestartPolite
  const kept = blocks.length ? blocks : [{ type: "p", children: [{ text: source.slice(start - shift, end - shift), rawHtml: true }] }]
  return tidy(editor, kept, false) as TElement[]
}

interface Piece {
  readonly node: MarkdownNode
  readonly start: number
  readonly end: number
  readonly follows: boolean
}

/** Takes a list apart into lists of one item, so that an edit needs to read only its own item. */
function piecesOf(node: MarkdownNode): Piece[] {
  const placed = (each: MarkdownNode) => ({ start: each.position?.start.offset ?? 0, end: each.position?.end.offset ?? 0 })
  if (node.type !== "list" || !node.children?.length) return [{ node, ...placed(node), follows: false }]
  const first = typeof node.start === "number" ? node.start : 1
  return node.children.map((item, index) => ({
    node: { ...node, start: node.ordered ? first + index : node.start, children: [item] }, ...placed(item), follows: index > 0,
  }))
}

export const startOfLine = (text: string, index: number) => Math.max(text.lastIndexOf("\n", index - 1), text.lastIndexOf("\r", index - 1)) + 1

export function endOfLine(text: string, index: number) {
  for (let at = index; at < text.length; at++) if (text[at] === "\n" || text[at] === "\r") return at
  return text.length
}

const plainLabel = (label: string) => label.replace(/\s+/g, " ").trim().toLowerCase().toUpperCase()

/** Keeps the definitions whose name stands in brackets in a stretch. O(n). */
function definitionsNamed(source: string, definitions: string) {
  if (!definitions || !source.includes("[")) return ""
  const names = new Set(Array.from(source.matchAll(/\[([^[\]]+)(?=\])/g), ([, name]) => plainLabel(name)))
  return definitions.split("\n\n").filter(line => {
    const name = /^\[([^[\]\\]+)\]:/.exec(line)?.[1]
    return line && (!name || names.has(plainLabel(name)))
  }).map(line => line + "\n\n").join("")
}

/** Reads the blocks of one stretch that begins at the start of a line and outside any block. O(n) in the stretch. */
export function readBlocks(editor: SlateEditor, text: string, from: number, to: number, definitions: string): Block[] {
  const source = text.slice(from, to)
  const named = definitionsNamed(source, definitions)
  const parsed = readMarkdown(editor, named + source).children ?? []
  const shift = named.length
  const at = (node: MarkdownNode) => node.position?.start.offset ?? 0
  const known = new Map(parsed.filter(node => at(node) < shift).reverse().map(node => [node.identifier, node]))
  return parsed.filter(node => at(node) >= shift).flatMap(piecesOf).map(piece => ({
    start: from + piece.start - shift,
    end: from + piece.end - shift,
    nodes: nodesOf(editor, piece, known, source, shift),
    follows: piece.follows,
    definitions: source.includes("]:") ? definitionsIn(piece.node, source, shift) : "",
    blanks: 0,
  }))
}

/** Reads a whole document. O(n). */
export function readDocument(editor: SlateEditor, text: string): Block[] {
  const blocks = readBlocks(editor, text, 0, text.length, "")
  const definitions = definitionsOf(blocks)
  return definitions ? readBlocks(editor, text, 0, text.length, definitions) : blocks
}

export const definitionsOf = (blocks: readonly Block[]) => blocks.map(block => block.definitions).join("")

/** Tells whether a node is an empty paragraph, which Markdown has no way to write. */
export function isBlank(node: Descendant) {
  return ElementApi.isElement(node) && node.type === "p" && !node.listStyleType && !node.indent &&
    node.children.every(child => TextApi.isText(child) && !child.text)
}

const endSpace = "\uFDD0"
const cellSpace = "\uFDD1"
const backslash = "\uFDD2"
const noWords = "\uFDD3"
/** Text that becomes a list or a heading once the spaces after it are written. */
const almostMarker = /^((?:[ \t>]|[-*+] |\d+[.)] )*)(\d+(?=[.)]\uFDD0)|(?=(?:[-+*]|#{1,6})\uFDD0))/gm

const wordsOf = (nodes: readonly Descendant[]): string => nodes.map(node => TextApi.isText(node) ? node.text : wordsOf(node.children as Descendant[])).join("")

/** Marks spaces at the edges of a text block, which Markdown would otherwise drop, and leaves only paragraphs in table cells. */
function prepared(editor: SlateEditor, node: Descendant, inCell: boolean): Descendant {
  if (TextApi.isText(node)) return node.code || node.rawHtml ? node : { ...node, text: node.text.replace(/\\(?=.?$)/u, backslash) }
  if (node.type === "code_block") return node
  if (node.type === "img" && node.link) return { type: "p", children: [{ type: "a", url: node.link, children: [{ ...node, link: undefined }] }] }
  if (inCell && !editor.api.isInline(node) && node.type !== "img") node = { type: "p", children: node.children }
  const cell = inCell || node.type === "td" || node.type === "th"
  const children = node.children as Descendant[]
  if (!children.every(child => TextApi.isText(child) || child.type === "a")) return { ...node, children: children.map(child => prepared(editor, child, cell)) }
  const texts = children.map(child => TextApi.isText(child) ? prepared(editor, child, cell) : child)
  if (node.listStyleType === "todo" && !wordsOf(texts).trim()) return { ...node, children: [{ text: noWords + endSpace.repeat(wordsOf(texts).length) }] }
  const last = texts.at(-1)
  if (!last || !TextApi.isText(last) || last.rawHtml) return { ...node, children: texts }
  const spaces = spacesAtEnd(last.text).length
  const kept = last.text.slice(0, last.text.length - spaces)
  if (!spaces) return { ...node, children: texts }
  return { ...node, children: [...texts.slice(0, -1), { ...last, text: kept }, { text: (cell ? cellSpace : endSpace).repeat(spaces) }] }
}

/** The marker choices of a source. */
export type Habits = ReturnType<typeof habitsOf>

/** Reads the marker choices of a source, so new text is written the same way. */
export function habitsOf(source: string) {
  const bullet = /^[ \t>]*([-*+])[ \t]/m.exec(source)?.[1]
  const ordered = /^[ \t>]*\d+([.)])[ \t]/m.exec(source)?.[1]
  return {
    bullet: (bullet ?? "-") as "-" | "*" | "+",
    bulletOrdered: (ordered ?? ".") as "." | ")",
    emphasis: (/(?:^|[^\w_])_(?=[^\s_])/m.test(source) ? "_" : "*") as "_" | "*",
    strong: (/(?:^|[^\w_])__(?=[^\s_])/m.test(source) ? "_" : "*") as "_" | "*",
    fence: (/^[ \t>]*~~~/m.test(source) ? "~" : "`") as "~" | "`",
    rule: "-" as const,
    lines: source.includes("\r\n") ? "\r\n" : "\n",
  }
}

/** One of the marks above, written as a number because it stood beside emphasis. */
const encodedMark = /&#xFDD[0-3];/gi

/** One half of a character beside its other half. The writer writes only that half as a number when it stands beside emphasis. */
const halfWritten = /&#x(D[89AB][0-9A-F]{2});([\udc00-\udfff])|([\ud800-\udbff])&#x(D[C-F][0-9A-F]{2});/gi
const wholeWritten = (_: string, high: string | undefined, lowUnit: string | undefined, highUnit: string | undefined, low: string | undefined) =>
  `&#x${((high ? String.fromCharCode(parseInt(high, 16)) : highUnit!) + (low ? String.fromCharCode(parseInt(low, 16)) : lowUnit!)).codePointAt(0)!.toString(16).toUpperCase()};`

const unusedMarks = new WeakMap<SlateEditor, Record<string, { mark: false }>>()

/** Turns off marks that the editor has no form for. Looking for them in every word is most of the cost of writing. */
function rulesFor(editor: SlateEditor) {
  const known = unusedMarks.get(editor)
  if (known) return known
  const rules = Object.fromEntries(Object.entries(getMergedOptionsSerialize(editor).rules ?? {})
    .filter(([key, rule]) => rule && "mark" in rule && rule.mark && !(key in editor.plugins)).map(([key]) => [key, { mark: false as const }]))
  unusedMarks.set(editor, rules)
  return rules
}

/** Writes nodes as Markdown with the habits of the source they came from. O(n) in the nodes. */
export function writeMarkdown(editor: SlateEditor, nodes: readonly Descendant[], { lines, ...habits }: Habits): string {
  const value = nodes.filter(node => !isBlank(node)).map(node => prepared(editor, node, false))
  if (!value.length) return ""
  const written = serializeMd(editor, {
    value, preserveEmptyParagraphs: false, remarkPlugins: livePlugins, remarkStringifyOptions: habits, rules: rulesFor(editor),
  }).replace(/\n$/, "").replace(encodedMark, mark => String.fromCharCode(parseInt(mark.slice(3, -1), 16))).replaceAll(` ${noWords}`, "").replaceAll(noWords, "").replace(almostMarker, "$1$2\\").replaceAll(endSpace, " ").replaceAll(cellSpace, "&#x20;").replaceAll(backslash, "\\\\")
    .replace(halfWritten, wholeWritten)
  return written.replaceAll("\n", lines)
}

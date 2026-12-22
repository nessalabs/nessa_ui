import { getMergedOptionsDeserialize, getMergedOptionsSerialize, markdownToAstProcessor, mdastToSlate, serializeMd } from "@platejs/markdown"
import { ElementApi, TextApi, type Descendant, type SlateEditor, type TElement, type TText } from "platejs"
import remarkGfm from "remark-gfm"
import { softened } from "../remark"
import { covered, uncovered } from "./covered"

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
    const inside = lines.some(at => at >= start && at < end)
    if (!inside && !tooDeep(node)) return node
    if (node.type === "code" || node.type === "html") return { ...node, value: uncovered(node.value ?? "", flat, text, start, end) }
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

/** Stands for the words that are still to come where Markdown would drop an empty item or paragraph. Other apps show nothing for it. */
const filler = "&#8203;"
const noWidth = "\u200b"
/** Any app may have written the filler anew. */
const fillers = /&#(?:8203|x200b);/i
/** What a space without width is written as. An escaped character is passed over, since `\\&#8203;` is read as letters. */
const noWidthWritten = /\\[!-/:-@[-`{-~]|\u200b|&#0*8203;|&#x0*200b;|&ZeroWidthSpace;/gi

/** Takes the fillers out of some words, and leaves a space without width that a person put there. O(n). */
function withoutFillers(words: string, written: string) {
  const spaces = (written.match(noWidthWritten) ?? []).filter(each => !each.startsWith("\\"))
  let next = 0
  return words.replaceAll(noWidth, () => spaces[next++]?.length === 1 ? noWidth : "")
}

const writtenAs = ({ position }: MarkdownNode, source: string, shift: number) => source.slice((position?.start.offset ?? 0) - shift, (position?.end.offset ?? 0) - shift)

function spacesAtEnd(text: string) {
  let from = text.length
  while (from > 0 && text[from - 1] === " ") from--
  return text.slice(from)
}

/** Returns the spaces after a line that stands for no words. The parser drops them. */
function spacesAfter({ position }: MarkdownNode, source: string, shift: number): MarkdownNode[] {
  const value = spacesAtEnd(source.slice(0, endOfLine(source, (position?.start.offset ?? shift) - shift)))
  return value ? [{ type: "text", value }] : []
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
  const within = node.type === "listItem" || node.type === "blockquote"
  const children = node.children.map(child => within && child.type === "paragraph" && fillers.test(writtenAs(child, source, shift).trim()) && writtenAs(child, source, shift).trim().length === filler.length ? { type: "paragraph", children: spacesAfter(child, source, shift) } : shown(child, source, shift))
    .map((child, _, { length }) => length > 1 && child.type === "text" && child.value?.includes(noWidth) && fillers.test(writtenAs(child, source, shift)) ? { ...child, value: withoutFillers(child.value, writtenAs(child, source, shift)) } : child)
    .map(child => child.type === "html" && within ? { type: "paragraph", children: [child] } : child)
  if (node.type === "listItem" && children.length && children[0].type !== "paragraph") children.unshift({ type: "paragraph", children: [] })
  const box = node.type === "listItem" && typeof node.checked !== "boolean" && node.children[0]?.type === "paragraph" ? emptyBox.exec(writtenAs(node.children[0], source, shift).trimEnd()) : null
  if (box) {
    return { ...node, checked: box[1] !== " ", children: [{ type: "paragraph", children: spacesAfter(node.children[0], source, shift) }, ...children.slice(1)] }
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
function nodesOf(editor: SlateEditor, { node, start, end }: Piece, definitions: ReadonlyMap<unknown, MarkdownNode>, source: string, shift: number): TElement[] {
  const options = getMergedOptionsDeserialize(editor, { remarkPlugins: livePlugins })
  const root = { type: "root", children: [...definitionsUsed(node, definitions), shown(node, source, shift)] }
  const nodes = mdastToSlate(root as never, options) as Descendant[]
  const blocks = nodes.map(each => TextApi.isText(each) ? { type: "p", children: [each] } : each as TElement)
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
  const blocks: Block[] = parsed.filter(node => at(node) >= shift).flatMap(piecesOf).map(piece => ({
    start: from + piece.start - shift,
    end: from + piece.end - shift,
    nodes: nodesOf(editor, piece, known, source, shift),
    follows: piece.follows,
    definitions: source.includes("]:") ? definitionsIn(piece.node, source, shift) : "",
    blanks: 0,
  }))
  blocks.forEach((block, index) => {
    const number = block.nodes[0]?.listStart
    if (block.follows && typeof number === "number") block.nodes = [numberedAfter(blocks[index - 1], block.nodes[0], number), ...block.nodes.slice(1)]
  })
  return blocks
}

/** Gives an item its number. The editor counts on by itself, unless something other than an item stands between. */
export function numberedAfter(before: Block, item: TElement, number: number): TElement {
  const last = before.nodes.at(-1)
  const { listRestartPolite, ...rest } = item
  return { ...rest, listStart: number, ...last?.listStyleType || last?.indent ? undefined : { listRestartPolite: number } } as TElement
}

/** Reads a whole document. O(n). */
export function readDocument(editor: SlateEditor, text: string): Block[] {
  const blocks = readBlocks(editor, text, 0, text.length, "")
  const definitions = definitionsOf(blocks)
  return definitions ? readBlocks(editor, text, 0, text.length, definitions) : blocks
}

export const definitionsOf = (blocks: readonly Block[]) => blocks.map(block => block.definitions).join("")

/** Tells whether a node is a paragraph without words, which Markdown has no way to write. */
export function isBlank(node: Descendant) {
  return ElementApi.isElement(node) && node.type === "p" && !node.listStyleType && !node.indent &&
    node.children.every(child => TextApi.isText(child) && !(child.code ? child.text.replace(/\n+/g, "") : child.text.replace(/[ \t\n]+/, "")))
}

const endSpace = "\uFDD0"
const cellSpace = "\uFDD1"
const backslash = "\uFDD2"
const noWords = "\uFDD3"
const standIn = "\uFDD5"
const cellEdge = "\uFDD6"
const heldMark = "\uFDD7"
const itemBreak = "\uFDD8"
const headingBreak = "\uFDD9"
const inBrackets = "\uFDDA"
const joiner = "\uFDDB"
const noMarker = "\uFDD4"
const markerless = new RegExp(`^([ \\t>]*)[-*+] ${noMarker}(\\d+(?=[.)](?:[\\s\uFDD0]|$)))?`, "gm")
const startsBlock = /^(?:(?:[-+*]|#{1,6})(?:[\s\uFDD0]|$)|>|`{3}|~{3}|[-*_]{3})/
const withoutMarker = (found: string, lead: string, number: string | undefined, at: number, text: string) =>
  `\n${lead}${number ?? ""}${number || startsBlock.test(text.slice(at + found.length, at + found.length + 8)) ? "\\" : ""}`

/** Marks a space before the first word, which stands after a marker that is taken away again. */
const spaceFirst = ([first, ...rest]: readonly Descendant[]) => TextApi.isText(first) && !first.code && first.text.startsWith(" ") ? [{ ...first, text: cellEdge + first.text.slice(1) }, ...rest] : [first, ...rest]

const holdable = new Set(["blockquote", "code_block", "table"])

/**
 * Lets the writer place the further paragraphs of a list item, which it only knows how to do for items.
 * A quote, table or code goes along when what follows it still belongs to the item. O(n).
 */
function asItems(nodes: readonly Descendant[], heldAt: (index: number) => string, held: boolean): Descendant[] {
  let above = 0
  return nodes.map((node, index) => {
    const element = node as TElement
    const indent = typeof element.indent === "number" ? element.indent : 0
    if (held && above && holdable.has(element.type)) {
      const next = nodes.slice(index + 1).find(each => !holdable.has((each as TElement).type)) as TElement | undefined
      const within = typeof next?.indent === "number" ? Math.min(next.indent, above + 1) : 0
      if (within > 1) return { type: "p", indent: within, listStyleType: "disc", children: [{ text: noMarker + heldAt(index) }] }
    }
    if (element.listStyleType) above = indent
    else if (element.type !== "p" || !indent) { if (element.type === "p") above = 0 }
    else if (above && indent <= above + 1) return { ...element, listStyleType: "disc", children: [{ text: noMarker }, ...spaceFirst(element.children as Descendant[])] }
    return node
  })
}
/** Text that becomes a list or a heading once the spaces after it are written. */
const almostMarker = /^((?:[ \t>]|[-*+] |\d+[.)] )*)(\d+(?=[.)]\uFDD0)|(?=(?:[-+*]|#{1,6})\uFDD0))/gm

/** Reads what is written in nodes, spaces and line breaks included. */
export const wordsOf = (nodes: readonly Descendant[]): string => nodes.map(node => TextApi.isText(node) ? node.text : wordsOf(node.children as Descendant[])).join("")

/** Marks line breaks where the writer has no form for them: in items, headings and links, before HTML, and after the last word. O(n). */
function withBreaks(node: TElement, texts: readonly Descendant[], cell: boolean, inLink = false): Descendant[] {
  const oneLine = cell || /^h[1-6]$/.test(node.type)
  const inItem = !!node.listStyleType || !!node.indent
  return texts.map((child, index) => {
    if (!TextApi.isText(child)) return child.type === "a" ? { ...child, children: withBreaks({ ...node, ...!oneLine && { indent: 1 } }, child.children as Descendant[], cell, true) } : child
    if (child.code || !child.text.includes("\n")) return child
    const next = texts[index + 1]
    const tagged = (breaks: string) => headingBreak.repeat(breaks.length)
    const end = !next && !inLink && child.text.endsWith("\n") ? standIn : ""
    if (child.rawHtml) return { ...child, text: child.text.replace(/^\n+|(?<=>)\n+$/g, tagged) + end }
    if (oneLine) return { ...child, text: child.text.replace(/\n+/g, tagged) }
    const atEdge = spanning.some(mark => child[mark])
    const beside = (other: Descendant | undefined) => atEdge || !!other && (TextApi.isText(other) ? !!other.rawHtml : other.type === "a")
    let text = child.text
    if (beside(texts[index - 1])) text = text.replace(/^\n+/, tagged)
    if (beside(next)) text = text.replace(/\n+$/, tagged)
    return { ...child, text: (inItem ? text.replaceAll("\n", `${itemBreak}\n`) : text) + end }
  })
}

/** The marks that hold a run of words. */
export const spanning = ["bold", "italic", "strikethrough", "code"] as const

/** Marks spaces at the edges of bold, italic, struck or code words, which the writer would move out of them. */
function withEdges(child: TText, before: Descendant | undefined, after: Descendant | undefined): TText {
  if (child.rawHtml || !child.code && !child.text.trim()) return child
  const ends = (beside: Descendant | undefined) => spanning.some(mark => child[mark] && !(beside && TextApi.isText(beside) && beside[mark]))
  const space = child.code ? endSpace : cellSpace
  let { text } = child
  if (ends(after)) text = text.replace(/ +$/, spaces => space.repeat(spaces.length))
  if (ends(before)) text = text.replace(/^ +/, spaces => space.repeat(spaces.length))
  return text === child.text ? child : { ...child, text }
}

/** Tells whether a mark takes one unit of text for a letter, as the parser and the writer do. Each half of an emoji is one, and everything that stands for a spelling ends in a sign. */
const letterLike = (unit: string | undefined) => !!unit && !/[\s\p{P}\p{S}\uFDD0-\uFDDB]/u.test(unit)
const marksOf = (node: Descendant | undefined) => node && TextApi.isText(node) ? spanning.filter(mark => node[mark]) : []
/** Code opens and closes beside anything. The other marks depend on what stands there. */
const flanked = (node: Descendant | undefined) => marksOf(node).some(mark => mark !== "code")

/**
 * Puts something without width between words of different marks. After it any mark opens, and before it any mark closes, so with one at
 * `every` edge each line of marked words reads back as it is. Otherwise it stands only where a mark seems to need it. O(n).
 */
const joined = (texts: readonly Descendant[], every: boolean): Descendant[] => texts.flatMap((child, index) => {
  const inner = TextApi.isText(child) ? child : { ...child, children: joined(child.children as Descendant[], every) } as TElement
  const before = texts[index - 1]
  const last = wordsOf(before ? [before] : []).at(-1)
  const first = wordsOf([child])[0]
  if (!last || !first) return [inner]
  const closes = flanked(before) && (!letterLike(last) || marksOf(before).length > 1)
  const opens = flanked(child) && (!letterLike(first) || marksOf(child).length > 1)
  const parts = marksOf(before).length && marksOf(child).length || closes && letterLike(first) || opens && letterLike(last)
  return parts || every && (flanked(before) || flanked(child)) ? [{ text: joiner }, inner] : [inner]
})

/** Marks a bare address, so that it is written as a link in brackets, which may stand beside any letter. */
function bracketed(link: TElement): TElement {
  const children = link.children as Descendant[]
  return wordsOf(children) === link.url ? { ...link, children: [...children, { text: inBrackets }] } : link
}

/** Marks spaces at the edges of a text block, which Markdown would otherwise drop, and leaves only paragraphs in table cells. */
function prepared(editor: SlateEditor, node: Descendant, inCell: boolean, filled: boolean, careful: Spelling["careful"], inQuote = false): Descendant {
  if (TextApi.isText(node)) return node.code || node.rawHtml ? node : { ...node, text: node.text.replace(/\\(?=.?$)/u, backslash) }
  if (node.type === "code_block") return node
  if (node.type === "img" && node.link) return { type: "p", children: [{ type: "a", url: node.link, children: [{ ...node, link: undefined }] }] }
  if (inCell && !editor.api.isInline(node) && node.type !== "img") node = { type: "p", children: node.children }
  const cell = inCell || node.type === "td" || node.type === "th"
  const children = node.children as Descendant[]
  if (!children.every(child => TextApi.isText(child) || child.type === "a")) return { ...node, children: children.map(child => prepared(editor, child, cell, filled, careful, inQuote || node.type === "blockquote")) }
  let texts = children.map(child => TextApi.isText(child) ? prepared(editor, child, cell, filled, careful) : child)
  texts = withBreaks(node, texts, cell)
  const end = texts.at(-1)
  if (cell && texts.at(-2)?.type === "a" && TextApi.isText(end) && /^ +$/.test(end.text)) return { ...node, children: [...texts.slice(0, -1), { ...end, text: endSpace.repeat(end.text.length) + standIn }] }
  if (careful) texts = joined(texts, careful === "everywhere")
  if (filled) texts = texts.map((child, index) => TextApi.isText(child) ? withEdges(child, texts[index - 1], texts[index + 1]) : bracketed(child))
  if (node.listStyleType === "todo") node = { ...node, checked: !!node.checked }
  if (node.listStyleType === "todo" && !wordsOf(texts).trim()) return { ...node, children: [{ text: noWords + endSpace.repeat(wordsOf(texts).length) }] }
  if (filled && !cell && node.type === "p" && (inQuote || node.listStyleType || node.indent) && !wordsOf(texts).trim()) return { ...node, children: [{ text: standIn + endSpace.repeat(wordsOf(texts).length) }] }
  const first = texts[0]
  if (cell && first && TextApi.isText(first) && !first.code && (first.text.trim() || texts.length > 1) && first.text.startsWith(" ")) texts[0] = { ...first, text: cellEdge + first.text.slice(1) }
  const last = texts.at(-1)
  if (!last || !TextApi.isText(last) || last.rawHtml) return { ...node, children: texts }
  const spaces = spacesAtEnd(last.text).length
  const kept = last.text.slice(0, last.text.length - spaces)
  if (!spaces) return { ...node, children: texts }
  return { ...node, children: [...texts.slice(0, -1), { ...last, text: kept }, { text: (cell || filled && /(?:^|\n) *$/.test(wordsOf(children)) ? cellSpace : endSpace).repeat(spaces) }] }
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

/** A backslash before something that stands for a sign. The writer sees no sign after it, so it leaves the backslash as it is, and it would escape that sign. */
const beforeSign = /(?<!\\)((?:\\\\)*)\\(?=[\uFDD1\uFDD5\uFDD6\uFDD8-\uFDDB])/g

/** One of the marks above, written as a number because it stood beside emphasis. */
const encodedMark = /&#xFDD[0-9A-B];/gi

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

export interface Spelling {
  /** Whether items and paragraphs without words get something that stands for them. */
  readonly filled?: boolean
  /** Whether something without width stands beside marks that could not open or close otherwise, or beside all marks. */
  readonly careful?: boolean | "everywhere"
  /** Whether the items of a list count up. */
  readonly numbered?: boolean
  /** Whether a quote, table or code is written inside the item it belongs to. */
  readonly held?: boolean
}

/** A filler beside a mark. */
const besideMark = /[*_~`]&#(?:8203|x200b);|&#(?:8203|x200b);[*_~`]/i

/** The ways to spell the same nodes, plainest first. The last one can say every mark beside anything. A text that already has something without width is tried with it first, since most keys leave it where it is. */
export const spellingsFor = (source: string): readonly Spelling[] => [
  ...besideMark.test(source) ? [{ careful: true }] : [], {}, { filled: true }, { filled: true, careful: true }, { filled: true, careful: "everywhere" },
]

/** Writes nodes as Markdown with the habits of the source they came from. O(n) in the nodes. */
export function writeMarkdown(editor: SlateEditor, nodes: readonly Descendant[], { lines, ...habits }: Habits, { filled = false, careful = false, numbered = true, held = true }: Spelling = {}): string {
  const shown = nodes.filter(node => !isBlank(node))
  if (!shown.length) return ""
  const inside: string[] = []
  const value = asItems(shown.map(node => prepared(editor, node, false, filled, careful)), index => {
    inside.push(writeMarkdown(editor, [shown[index]], { ...habits, lines: "\n" }, { filled, careful, numbered }))
    return `${heldMark}${inside.length - 1}`
  }, held)
  const written = serializeMd(editor, {
    value, preserveEmptyParagraphs: false, remarkPlugins: livePlugins, remarkStringifyOptions: { ...habits, ...careful && { emphasis: "*", strong: "*" }, incrementListMarker: numbered }, rules: rulesFor(editor),
  }).replace(/\n$/, "").replace(encodedMark, mark => String.fromCharCode(parseInt(mark.slice(3, -1), 16))).replace(beforeSign, "$1\\\\").replaceAll(` ${noWords}`, "").replaceAll(noWords, "").replace(markerless, withoutMarker).replace(almostMarker, "$1$2\\").replaceAll(endSpace, " ").replaceAll(cellSpace, "&#x20;").replaceAll(cellEdge, "&#x20;").replaceAll(inBrackets, "").replaceAll(itemBreak, "\\").replaceAll(headingBreak, "<br />").replaceAll(standIn, filler).replaceAll(joiner, filler).replaceAll(backslash, "\\\\")
    .replace(halfWritten, wholeWritten)
  const whole = inside.length ? written.replace(/^([ \t>]*)\uFDD7(\d+)$/gm, (_, lead: string, index: string) => inside[Number(index)].replace(/^(?=.)/gm, lead) + "\n") : written
  return whole.replaceAll("\n", lines)
}

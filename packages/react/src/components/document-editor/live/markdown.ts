import { getMergedOptionsDeserialize, markdownToAstProcessor, mdastToSlate, serializeMd } from "@platejs/markdown"
import { ElementApi, TextApi, type Descendant, type SlateEditor, type TElement } from "platejs"
import remarkGfm from "remark-gfm"
import { softened } from "../remark"

export interface MarkdownNode {
  type: string
  value?: string
  children?: MarkdownNode[]
  position?: { start: { offset?: number }; end: { offset?: number } }
  [key: string]: unknown
}

/** One top-level Markdown block: where it is written and what it shows. */
export interface Block {
  start: number
  end: number
  readonly nodes: TElement[]
  readonly definitions: string
}

/** Leaves footnotes as the text they are written with. */
function remarkFootnotesAsText(this: { data(): object }) {
  const data = this.data() as { micromarkExtensions?: object[] }
  data.micromarkExtensions = [
    ...data.micromarkExtensions ?? [],
    { disable: { null: ["gfmFootnoteDefinition", "gfmFootnoteCall", "gfmPotentialFootnoteCall"] } },
  ]
}

const livePlugins = [[remarkGfm, { tablePipeAlign: false }], remarkFootnotesAsText] as never

/** Reads Markdown with the syntax a live document shows. */
export function readMarkdown(editor: SlateEditor, text: string): MarkdownNode {
  return markdownToAstProcessor(editor, text, { remarkPlugins: livePlugins }) as unknown as MarkdownNode
}

const lineBreak = /^<br\s*\/?>$/i

/** Prepares one parsed block for the editor without losing any of its text. */
function shown(node: MarkdownNode, source: string, shift: number): MarkdownNode {
  const from = (node.position?.start.offset ?? shift) - shift
  const to = (node.position?.end.offset ?? shift) - shift
  if (node.type === "definition")
    return { type: "paragraph", children: [{ type: "html", value: source.slice(from, to) }] }
  if (node.type === "text") return { ...node, value: softened((node.value ?? "").replace(/\r\n/g, "\n")) }
  if (node.type === "html" && lineBreak.test(node.value ?? "")) return { type: "html", value: "<br />" }
  if (node.value !== undefined) return { ...node, value: node.value.replace(/\r\n?/g, "\n") }
  if (!node.children) return node
  const children = node.children.map(child => shown(child, source, shift))
  if (node.type === "paragraph" || node.type === "heading") {
    const spaces = /^ +(?=[\r\n]|$)/.exec(source.slice(to, endOfLine(source, to)))
    if (spaces && children.length) children.push({ type: "text", value: spaces[0] })
  }
  return { ...node, children }
}

/** Lists the link definitions written inside a block, each on one line. */
function definitionsIn(node: MarkdownNode, source: string, shift: number): string {
  if (node.type === "definition")
    return source.slice((node.position?.start.offset ?? 0) - shift, (node.position?.end.offset ?? 0) - shift).replace(/\s*[\r\n]+[>\s]*/g, " ") + "\n\n"
  return node.children?.map(child => definitionsIn(child, source, shift)).join("") ?? ""
}

/** Gives nodes the shape Slate keeps: joined text of equal marks, and text around inline elements. */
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
    const holdsBlocks = children.some(child => ElementApi.isElement(child) && !editor.api.isInline(child))
    const element = { ...node, children: tidy(editor, children.length ? children : [{ text: "" }], !holdsBlocks) }
    if (inline && !TextApi.isText(result.at(-1))) result.push({ text: "" })
    result.push(element)
  }
  if (inline && !TextApi.isText(result.at(-1))) result.push({ text: "" })
  return result
}

/** Turns one parsed block into editor nodes. A block the editor has no form for shows as its own text. */
function nodesOf(editor: SlateEditor, block: MarkdownNode, definitions: readonly MarkdownNode[], source: string, shift: number): TElement[] {
  const options = getMergedOptionsDeserialize(editor, { remarkPlugins: livePlugins })
  const root = { type: "root", children: [...definitions, shown(block, source, shift)] }
  const nodes = mdastToSlate(root as never, options) as Descendant[]
  const blocks = nodes.map(node => TextApi.isText(node) ? { type: "p", children: [node] } : node as TElement)
  const written = source.slice((block.position?.start.offset ?? shift) - shift, (block.position?.end.offset ?? shift) - shift)
  const kept = blocks.length ? blocks : [{ type: "p", children: [{ text: written, rawHtml: true }] }]
  return tidy(editor, kept, false) as TElement[]
}

export const startOfLine = (text: string, index: number) => Math.max(text.lastIndexOf("\n", index - 1), text.lastIndexOf("\r", index - 1)) + 1

export function endOfLine(text: string, index: number) {
  for (let at = index; at < text.length; at++) if (text[at] === "\n" || text[at] === "\r") return at
  return text.length
}

/** Reads the blocks of one stretch that begins at the start of a line and outside any block. O(n) in the stretch. */
export function readBlocks(editor: SlateEditor, text: string, from: number, to: number, definitions: string): Block[] {
  const source = text.slice(from, to)
  const parsed = readMarkdown(editor, definitions + source).children ?? []
  const shift = definitions.length
  const at = (node: MarkdownNode) => node.position?.start.offset ?? 0
  const known = parsed.filter(node => at(node) < shift)
  return parsed.filter(node => at(node) >= shift).map(node => ({
    start: from + at(node) - shift,
    end: from + (node.position?.end.offset ?? 0) - shift,
    nodes: nodesOf(editor, node, known, source, shift),
    definitions: source.includes("]:") ? definitionsIn(node, source, shift) : "",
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

/** Marks spaces at the edges of a text block, which Markdown would otherwise drop or spell out. */
function markEdges(node: Descendant, inCell: boolean): Descendant {
  if (TextApi.isText(node) || node.type === "code_block") return node
  const cell = inCell || node.type === "td" || node.type === "th"
  const children = node.children as Descendant[]
  const last = children.at(-1)
  if (!children.every(child => TextApi.isText(child) || child.type === "a")) return { ...node, children: children.map(child => markEdges(child, cell)) }
  if (!last || !TextApi.isText(last) || last.rawHtml) return node
  const kept = last.text.replace(/ +$/, "")
  const spaces = last.text.length - kept.length
  if (!spaces) return node
  return { ...node, children: [...children.slice(0, -1), { ...last, text: kept }, { text: (cell ? cellSpace : endSpace).repeat(spaces) }] }
}

/** Reads the marker choices of a source, so new text is written the same way. */
function habits(source: string) {
  const bullet = /^[ \t>]*([-*+])[ \t]/m.exec(source)?.[1]
  const ordered = /^[ \t>]*\d+([.)])[ \t]/m.exec(source)?.[1]
  return {
    bullet: (bullet ?? "-") as "-" | "*" | "+",
    bulletOrdered: (ordered ?? ".") as "." | ")",
    emphasis: (/(?:^|[^\w_])_(?=[^\s_])/m.test(source) ? "_" : "*") as "_" | "*",
    strong: (/(?:^|[^\w_])__(?=[^\s_])/m.test(source) ? "_" : "*") as "_" | "*",
    fence: (/^[ \t>]*~~~/m.test(source) ? "~" : "`") as "~" | "`",
    rule: "-" as const,
  }
}

/** Writes nodes as Markdown in the style of the source they came from. O(n) in the nodes. */
export function writeMarkdown(editor: SlateEditor, nodes: readonly Descendant[], source: string): string {
  const value = nodes.filter(node => !isBlank(node)).map(node => markEdges(node, false))
  if (!value.length) return ""
  const written = serializeMd(editor, {
    value, preserveEmptyParagraphs: false, remarkPlugins: livePlugins, remarkStringifyOptions: habits(source),
  }).replace(/\n$/, "").replaceAll(endSpace, " ").replaceAll(cellSpace, "&#x20;")
  return source.includes("\r\n") ? written.replaceAll("\n", "\r\n") : written
}

import { TextApi, type Descendant, type Point, type SlateEditor, type TElement } from "platejs"
import { alignTexts, sourceMapping, type SourceMapping, type SourceNode } from "../source-map"
import { endOfLine, readMarkdown, startOfLine } from "./markdown"
import type { MarkdownNode } from "./syntax"

interface Leaf {
  readonly path: number[]
  readonly text: string
}

interface TextBlock {
  readonly leaves: readonly Leaf[]
  readonly from: number
  readonly source: string
  mapping?: SourceMapping
  readonly node: MarkdownNode
}

/** Places carets between the characters of one block and the Markdown that wrote them. */
export interface CaretMap {
  /** Places a caret after the character before it, or before the character after it. */
  toSource(path: readonly number[], offset: number, side?: "after" | "before"): number | undefined
  toPoint(index: number): Point | undefined
}

/** Lists the innermost blocks of editor nodes, in order, with their text leaves. */
function shownBlocks(editor: SlateEditor, nodes: readonly Descendant[], path: number[] = []): Leaf[][] {
  const result: Leaf[][] = []
  nodes.forEach((node, index) => {
    if (TextApi.isText(node)) return
    const at = [...path, index]
    const element = node as TElement
    if (element.children.every(child => TextApi.isText(child) || editor.api.isInline(child as TElement)))
      result.push(leavesOf(element.children as Descendant[], at))
    else result.push(...shownBlocks(editor, element.children as Descendant[], at))
  })
  return result
}

function leavesOf(nodes: readonly Descendant[], path: number[]): Leaf[] {
  return nodes.flatMap((node, index) => TextApi.isText(node)
    ? [{ path: [...path, index], text: node.text }]
    : leavesOf(node.children as Descendant[], [...path, index]))
}

const withText = new Set(["paragraph", "heading", "tableCell", "code", "html", "thematicBreak", "definition"])
const openingFence = /^ {0,3}(?:`{3,}|~{3,})/

/** Splits a parsed Markdown code block into one synthetic node per code line with its exact source offsets. */
function codeLineBlocks(node: MarkdownNode, source: string): MarkdownNode[] {
  const from = node.position?.start.offset ?? 0
  const to = node.position?.end.offset ?? from
  const rawLines = (node.value ?? "").split(/\r\n?|\n/)
  let cursor = from
  const firstBreak = source.slice(from, to).search(/\r\n?|\n/)
  const firstLine = firstBreak < 0 ? source.slice(from, to) : source.slice(from, from + firstBreak)
  if (openingFence.test(firstLine)) {
    cursor = firstBreak < 0 ? to : from + firstBreak + (source[from + firstBreak] === "\r" && source[from + firstBreak + 1] === "\n" ? 2 : 1)
  }
  return rawLines.map(line => {
    if (cursor >= to) {
      return { type: "code", value: line, position: { start: { offset: to }, end: { offset: to } } }
    }
    const rest = source.slice(cursor, to)
    const nl = rest.search(/\r\n?|\n/)
    const physEnd = nl < 0 ? to : cursor + nl
    const physLine = source.slice(cursor, physEnd)
    const lineStart = line.length > 0 && physLine.endsWith(line)
      ? physEnd - line.length
      : line.length === 0 && openingFence.test(physLine)
        ? cursor
        : physEnd
    const lineEnd = line.length > 0 && physLine.endsWith(line) ? physEnd : lineStart
    cursor = nl < 0 ? to : physEnd + (source[physEnd] === "\r" && source[physEnd + 1] === "\n" ? 2 : 1)
    return { type: "code", value: line, position: { start: { offset: lineStart }, end: { offset: lineEnd } } }
  })
}

/** Lists the innermost blocks of parsed Markdown, in order. */
function writtenBlocks(node: MarkdownNode, source: string): MarkdownNode[] {
  if (node.type === "code") return codeLineBlocks(node, source)
  if (node.type === "definition") {
    const from = node.position?.start.offset ?? 0
    const to = node.position?.end.offset ?? from
    return [{ type: "html", value: source.slice(from, to), position: node.position }]
  }
  if (withText.has(node.type)) return [node]
  if ((node.type === "listItem" || node.type === "blockquote") && !node.children?.length) return [node]
  const inner = node.children?.flatMap(child => writtenBlocks(child, source)) ?? []
  const first = node.children?.[0]?.type
  return node.type === "listItem" && first !== "paragraph" && first !== "html" ? [{ ...node, children: [] }, ...inner] : inner
}

/** Finds where text goes in a block that is written without any. */
function emptyPlace(node: MarkdownNode, source: string) {
  const from = node.position?.start.offset ?? 0
  const to = node.position?.end.offset ?? from
  const written = source.slice(from, to)
  if (node.type === "tableCell") return from + (/^\|? ?/.exec(written)?.[0].length ?? 0)
  if (node.type === "code") return from + (/^.*(?:\r?\n)?/.exec(written)?.[0].length ?? 0)
  return from + (/^[ \t]*(?:[-*+>]|\d+[.)]|#{1,6})?[ \t]?(?:\[[ xX]\][ \t]?)?/.exec(written)?.[0].length ?? 0)
}

/** Reads one block again to place carets in it. O(n) in the block. */
export function caretMap(editor: SlateEditor, nodes: readonly Descendant[], text: string, start: number, end: number): CaretMap {
  const from = startOfLine(text, start)
  const source = text.slice(from, endOfLine(text, end))
  const written = writtenBlocks(readMarkdown(editor, source), source)
  const shown = shownBlocks(editor, nodes)
  const paired = written.length === shown.length
  const blocks: TextBlock[] = paired
    ? shown.map((leaves, index) => ({ leaves, node: written[index], from: written[index].position?.start.offset ?? 0, source }))
    : [{ leaves: shown.flat(), node: { type: "root", children: written, position: { start: { offset: 0 }, end: { offset: source.length } } }, from: 0, source }]
  const mapped = (block: TextBlock) => block.mapping ??= sourceMapping(block.leaves.map(leaf => ({ path: leaf.path, text: leaf.text })), block.node as SourceNode, source)

  /** Places an index of the shown text after the character before it. */
  function placeOf(block: TextBlock, index: number) {
    const map = mapped(block)
    if (!map.source.text.length) return emptyPlace(block.node, source)
    for (let back = index - 1; back >= 0; back--) {
      const partner = map.shownToSource[back]
      if (partner < 0) continue
      const reached = map.source.until[partner]
      const spaces = /^ */.exec(source.slice(reached))?.[0].length ?? 0
      return reached + Math.min(index - 1 - back, spaces)
    }
    const next = map.shownToSource.find(partner => partner >= 0)
    return next === undefined ? emptyPlace(block.node, source) : map.source.at[next]
  }

  return {
    toSource(path, offset, side = "after") {
      const key = path.join()
      const block = blocks.find(each => each.leaves.some(leaf => leaf.path.join() === key))
      const index = block && mapped(block).indexOf({ path: [...path], offset })
      if (!block || index === undefined) return undefined
      if (side === "before") {
        const map = mapped(block)
        for (let next = index; next < map.shownToSource.length; next++) if (map.shownToSource[next] >= 0) return from + map.source.at[map.shownToSource[next]]
      }
      return from + placeOf(block, index)
    },
    toPoint(place) {
      const index = place - from
      const block = [...blocks].reverse().find(each => placeOf(each, 0) <= index) ?? blocks[0]
      if (!block?.leaves.length) return undefined
      const map = mapped(block)
      const shownLength = block.leaves.reduce((length, leaf) => length + leaf.text.length, 0)
      let after = 0
      for (let at = 0; at < map.source.text.length; at++) {
        if (map.source.until[at] > index) break
        if (map.sourceToShown[at] >= 0) after = map.sourceToShown[at] + 1
        if (at === map.source.text.length - 1) after = Math.min(shownLength, after + index - map.source.until[at])
      }
      const point = map.pointAt(after, after > 0)
      return point && { path: point.path, offset: point.offset }
    },
  }
}

interface Letters {
  readonly path: readonly number[]
  readonly start: number
  readonly text: string
  readonly kind: string
}

/** Lists every text of some nodes with where it begins when they are read as one text, each block on a line of its own. O(n). */
function lettersOf(editor: SlateEditor, nodes: readonly Descendant[]): Letters[] {
  const found: Letters[] = []
  let next = 0
  const visit = (children: readonly Descendant[], path: readonly number[], kind: string) => children.forEach((node, index) => {
    const at = [...path, index]
    if (TextApi.isText(node)) {
      const { text, ...marks } = node
      found.push({ path: at, start: next, text, kind: kind + JSON.stringify(marks) })
      next += text.length
      return
    }
    const inline = editor.api.isInline(node)
    if (!inline && found.length) next++
    visit(node.children as Descendant[], at, inline ? kind + node.type : "")
  })
  visit(nodes, [], "")
  return found
}

/** Finds the same place between the same letters after some nodes were drawn anew. O(n + d²) for d letters that differ. */
export function amongLetters(editor: SlateEditor, before: readonly Descendant[], after: readonly Descendant[]) {
  const [old, now] = [before, after].map(nodes => lettersOf(editor, nodes))
  const [from, to] = [old, now].map(all => all.reduce((text, letters) => text + "\n".repeat(letters.start - text.length) + letters.text, ""))
  const partners = from === to ? undefined : alignTexts(from, to).leftToRight
  const moved = (index: number) => {
    if (!partners) return index
    if (index && partners[index - 1] >= 0) return partners[index - 1] + 1
    if (partners[index] >= 0) return partners[index]
    for (let back = index - 1; back >= 0; back--) if (partners[back] >= 0) return partners[back] + 1
    return 0
  }
  return ({ path, offset }: Point): Point | undefined => {
    const leaf = old.find(letters => letters.path.join() === path.join())
    if (!leaf) return undefined
    const place = moved(leaf.start + offset)
    const fitting = now.filter(letters => letters.start <= place && letters.start + letters.text.length >= place)
    const found = fitting.find(letters => letters.kind === leaf.kind) ?? fitting[0]
    return found && { path: [...found.path], offset: place - found.start }
  }
}

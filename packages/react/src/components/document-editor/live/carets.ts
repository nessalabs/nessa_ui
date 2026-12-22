import { TextApi, type Descendant, type Point, type SlateEditor, type TElement } from "platejs"
import { sourceMapping, type SourceMapping, type SourceNode } from "../source-map"
import { endOfLine, readMarkdown, startOfLine, type MarkdownNode } from "./markdown"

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
    if (element.type === "code_block" || element.children.every(child => TextApi.isText(child) || editor.api.isInline(child as TElement)))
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

/** Lists the innermost blocks of parsed Markdown, in order. */
function writtenBlocks(node: MarkdownNode): MarkdownNode[] {
  if (withText.has(node.type)) return [node]
  if ((node.type === "listItem" || node.type === "blockquote") && !node.children?.length) return [node]
  const inner = node.children?.flatMap(writtenBlocks) ?? []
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
  const written = writtenBlocks(readMarkdown(editor, source))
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

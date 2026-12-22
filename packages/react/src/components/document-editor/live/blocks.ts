import type { SlateEditor } from "platejs"
import { definitionsOf, endOfLine, numberedAfter, readBlocks, readDocument, startOfLine, type Block } from "./markdown"
import type { Splice } from "./splices"

/** Blocks `from` up to `from + removed` were read again as `added`. */
export interface Reread {
  readonly from: number
  readonly removed: number
  readonly added: readonly Block[]
}

/**
 * Reads again only the blocks that a splice can have changed, and moves the rest.
 * Reading starts after a blank line or at a list item before the splice, and stops at a block that reads as it did.
 * O(b + r) for b blocks and a stretch of r characters, and O(n) once a link definition changes.
 */
export function reread(editor: SlateEditor, blocks: Block[], text: string, splice: Splice): Reread {
  const { at, remove, insert } = splice
  const moved = insert.length - remove
  let first = blocks.findIndex(block => block.end >= at)
  if (first < 0) first = blocks.length
  let last = first
  while (last < blocks.length && blocks[last].start <= at + remove) last++
  let from = Math.max(0, first - 1)
  while (from > 0 && from < blocks.length && (staysOpen(text, blocks[from - 1]) || staysOpen(text, blocks[from]) ||
    !blocks[from].follows && touches(text, blocks[from - 1].end, blocks[from].start))) from--
  const start = from < blocks.length && blocks[from].start < at ? startOfLine(text, blocks[from].start) : 0
  const definitions = definitionsOf(blocks)

  for (let reach = 1; ; reach *= 2) {
    const stop = last + reach - 1
    const anchor = blocks[stop]
    const added = readBlocks(editor, text, start, anchor ? endOfLine(text, anchor.end + moved) : text.length, definitions)
    const again = added.at(-1)
    if (added.length && start) added[0].follows = blocks[from].follows
    const anchored = anchor && again && again.follows === anchor.follows && again.start === anchor.start + moved && again.end === anchor.end + moved &&
      sameNodes(again, anchor) && !staysOpen(text, again)
    if (anchor && !anchored) continue
    const kept = anchored ? added.slice(0, -1) : added
    const removed = Math.min(stop, blocks.length) - from
    const before = definitionsOf(blocks.slice(from, from + removed))
    if (before !== definitionsOf(kept)) {
      const all = blocks.length
      const whole = readDocument(editor, text)
      blocks.splice(0, all, ...whole)
      return { from: 0, removed: all, added: whole }
    }
    blocks.splice(from, removed, ...kept)
    for (let index = from + kept.length; index < blocks.length; index++) {
      blocks[index].start += moved
      blocks[index].end += moved
    }
    const end = Math.max(from + kept.length, numberItems(blocks, from, from + kept.length))
    return { from, removed: removed + end - from - kept.length, added: blocks.slice(from, end) }
  }
}

/** Tells whether two blocks show the same, whatever number a list gives them. */
function sameNodes(left: Block, right: Block) {
  const unnumbered = ({ follows, nodes: [first, ...rest] }: Block) => JSON.stringify(follows && first ? [{ ...first, listStart: undefined, listRestartPolite: undefined }, ...rest] : [first, ...rest])
  return unnumbered(left) === unnumbered(right)
}

/** Tells whether a block ends in indented code, after which the parser reads the next line differently, blank line or not. */
function staysOpen(text: string, { nodes, start, end }: Block) {
  return nodes.at(-1)?.type === "code_block" && !/(?:```|~~~)[ \t]*$/.test(text.slice(Math.max(start, end - 100), end))
}

/** Tells whether no blank line stands between two blocks. The text before a splice has not moved. */
export function touches(text: string, end: number, start: number) {
  return !/\n[ \t]*\r?\n|\r[ \t]*\r/.test(text.slice(end, start))
}

/** Numbers the items of an ordered list from `from` on, until one after `to` already has its number. Returns the end of the last item that shows it by itself. */
function numberItems(blocks: Block[], from: number, to: number) {
  let end = from
  for (let index = Math.max(1, from); index < blocks.length; index++) {
    const block = blocks[index]
    const before = blocks[index - 1].nodes[0]?.listStart
    if (block.follows && typeof before === "number") {
      const item = numberedAfter(blocks[index - 1], block.nodes[0], before + 1)
      if (item.listStart !== block.nodes[0].listStart || item.listRestartPolite !== block.nodes[0].listRestartPolite) {
        blocks[index] = { ...block, nodes: [item, ...block.nodes.slice(1)] }
        if (item.listRestartPolite !== block.nodes[0].listRestartPolite) end = index + 1
        continue
      }
    }
    if (index > to) break
  }
  return end
}

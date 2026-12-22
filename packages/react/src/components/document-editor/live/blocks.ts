import type { SlateEditor } from "platejs"
import { definitionsOf, endOfLine, readBlocks, readDocument, startOfLine, type Block } from "./markdown"
import type { Splice } from "./splices"

/** Blocks `from` up to `from + removed` were read again as `added`. */
export interface Reread {
  readonly from: number
  readonly removed: number
  readonly added: readonly Block[]
}

/**
 * Reads again only the blocks that a splice can have changed, and moves the rest.
 * Reading starts at the blank line before the block before the splice, and stops at a block that reads as it did.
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
  while (from > 0 && from < blocks.length && touches(text, blocks[from - 1].end, blocks[from].start)) from--
  const start = from < blocks.length && blocks[from].start < at ? startOfLine(text, blocks[from].start) : 0
  const definitions = definitionsOf(blocks)

  for (let reach = 1; ; reach *= 2) {
    const stop = last + reach - 1
    const anchor = blocks[stop]
    const added = readBlocks(editor, text, start, anchor ? endOfLine(text, anchor.end + moved) : text.length, definitions)
    const again = added.at(-1)
    const anchored = anchor && again && again.start === anchor.start + moved && again.end === anchor.end + moved &&
      JSON.stringify(again.nodes) === JSON.stringify(anchor.nodes)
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
    return { from, removed, added: kept }
  }
}

/** Tells whether no blank line stands between two blocks. The text before a splice has not moved. */
function touches(text: string, end: number, start: number) {
  return !/\n[ \t]*\r?\n|\r[ \t]*\r/.test(text.slice(end, start))
}

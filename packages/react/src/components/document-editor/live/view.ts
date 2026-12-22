import { TextApi, type Descendant, type Point, type SlateEditor, type TElement } from "platejs"
import { reread, touches } from "./blocks"
import { caretMap, type CaretMap } from "./carets"
import { definitionsOf, habitsOf, isBlank, readBlocks, readDocument, writeMarkdown, type Block, type Habits } from "./markdown"
import { keyOf, mergeNodes } from "./merge-nodes"
import { differing, movedAcross, ontoSource, spliced, splicesBetween, type Splice } from "./splices"

const blankParagraph = (): TElement => ({ type: "p", children: [{ text: "" }] })
/** Returns the words a person sees, without their spaces. */
const visible = (nodes: readonly Descendant[]): string => nodes.map(node => TextApi.isText(node)
  ? node.text.replace(/\s+/g, "") : visible(node.children as Descendant[])).join("")

/** Returns the words of each block a person sees, one block to a line. */
const visibleLines = (nodes: readonly Descendant[]) => nodes.map(node => visible([node])).filter(Boolean).join("\n")

/**
 * Keeps an editor and one Markdown text showing the same thing.
 * Every top-level node belongs to the block that wrote it, or is a blank paragraph the Markdown does not hold.
 */
export class LiveView {
  text = ""
  private blocks: Block[] = []
  private trailing = 1
  private held: Descendant[] = []
  private last?: { readonly nodes: readonly Descendant[]; readonly habits: Habits; readonly text: string }
  private readonly maps = new WeakMap<Block, { nodes: readonly Descendant[]; start: number; map: CaretMap }>()

  constructor(private readonly editor: SlateEditor) {}

  /** Tells whether the person changed something that `take` has not written yet. */
  get stale() {
    return this.editor.children !== this.held
  }

  /** Shows a whole new text. O(n). */
  reset(text: string) {
    const blocks = readDocument(this.editor, text)
    this.text = text
    this.blocks = blocks
    this.trailing = this.blocks.length ? 0 : 1
    const value = this.blocks.length ? structuredClone(this.blocks.flatMap(block => block.nodes)) : [blankParagraph()]
    this.editor.tf.withoutSaving(() => {
      this.editor.tf.deselect()
      this.editor.tf.setValue(value)
    })
    this.held = this.editor.children
  }

  /** Writes what the person changed as the smallest changes of the text. O(b + r) for b blocks and r changed characters. */
  take(): Splice[] {
    const { editor, held, blocks } = this
    const children = editor.children as Descendant[]
    if (children === held) return []
    const change = changedRange(held, children)
    this.held = children
    if (!change) return []

    const grown = children.length - held.length
    const starts = blocks.length ? this.nodeStarts() : [0]
    const [first, last] = this.group(starts, change.from, change.to, grown !== 0)
    const nodeEnd = last < blocks.length ? starts[last] : held.length
    const before = held.slice(starts[first], nodeEnd)
    const after = children.slice(starts[first], nodeEnd + grown)
    const offset = first < last ? blocks[first].start : 0
    const source = first < last ? this.text.slice(offset, blocks[last - 1].end) : ""
    const style = this.text.slice(Math.max(0, offset - 2_000), offset) + "\n" + source + "\n" + this.text.slice(0, 2_000)
    const habits = habitsOf(style)
    const written = this.write(before, habits)
    const wanted = this.write(after, habits)

    const splices = written === wanted ? [] : first < last
      ? this.rewrite({ source, written, wanted, habits, after, apart: () => this.apart(first, last, change, starts, after, grown, habits) }).map(splice => ({ ...splice, at: splice.at + offset }))
      : [{ at: 0, remove: 0, insert: this.text ? `${wanted}\n\n` : wanted }]
    const next = spliced(this.text, splices)
    const covering = differing(this.text, next)
    if (!covering) {
      this.settle(first, last, starts[first], after)
      return []
    }
    this.text = next
    const old = blocks.length
    const read = reread(editor, blocks, next, covering)
    const from = Math.min(first, read.from)
    const to = Math.max(last, read.from + read.removed)
    this.settle(from, to + blocks.length - old, starts[from], children.slice(starts[from], (to < old ? starts[to] : held.length) + grown))
    return splices
  }

  /** Shows changes that others made to the text, which stand against the same text. The person's changes must be taken first. */
  show(splices: readonly Splice[]) {
    const { selection } = this.editor
    const places = selection && [selection.anchor, selection.focus].map(point => {
      const place = this.placeOf(point)
      return { place, first: place, last: place }
    })
    let moved = 0
    for (const { at, remove, insert } of splices) {
      const splice = { at: at + moved, remove, insert }
      this.showOne(splice)
      moved += insert.length - remove
      for (const each of places ?? []) {
        each.first = movedAcross(each.first, splice)
        each.last = each.last === splice.at ? splice.at + insert.length : movedAcross(each.last, splice)
      }
    }
    if (places) this.keepSelection(places)
  }

  /** Shows the text again wherever the editor drifted from it, without the person's own change. */
  restore() {
    if (!this.stale) return
    this.replaceNodes(0, this.editor.children as Descendant[], this.editor.children as Descendant[], this.blocks.flatMap(block => block.nodes))
    for (const block of this.blocks) block.blanks = 0
    this.trailing = 0
    this.keepOneParagraph()
  }

  /** Removes the blank paragraph the caret stands in, which the text does not hold. Tells whether there was one. */
  dropBlank(): boolean {
    const { editor } = this
    const node = editor.selection?.focus.path[0] ?? 0
    const starts = this.nodeStarts()
    const index = lastIndexWhere(starts, start => start <= node)
    const block = this.blocks[index]
    const inside = block && node - starts[index] - block.blanks
    if (editor.children.length < 2 || !editor.selection || !block || inside >= 0 && inside < block.nodes.length) return false
    const place = editor.api.end([node - 1]) ?? editor.api.start([node + 1])
    if (!place) return false
    editor.tf.withoutSaving(() => {
      editor.tf.select(place)
      editor.tf.removeNodes({ at: [node] })
    })
    this.take()
    return true
  }

  /** Returns where in the text a caret stands: after the character before it, unless told otherwise. */
  placeOf(point: Point, side?: "after" | "before"): number {
    const starts = this.nodeStarts()
    const [node, ...path] = point.path
    const index = lastIndexWhere(starts, start => start <= node)
    const block = this.blocks[index]
    if (!block) return this.text.length
    const inside = node - starts[index] - block.blanks
    if (inside < 0) return index ? this.blocks[index - 1].end : 0
    if (inside >= block.nodes.length) return block.end
    return this.mapOf(block, starts[index] + block.blanks).toSource([inside, ...path], point.offset, side) ?? block.end
  }

  /** Returns the caret that stands at a place in the text. */
  pointAt(place: number): Point | undefined {
    if (!this.blocks.length) return this.editor.api.start([])
    const index = Math.max(0, lastIndexWhere(this.blocks, block => block.start <= place))
    const block = this.blocks[index]
    const start = this.nodeStarts()[index] + block.blanks
    const point = this.mapOf(block, start).toPoint(place)
    return point && { path: [point.path[0] + start, ...point.path.slice(1)], offset: point.offset }
  }

  /** Names what should be true of the editor and is not. For tests. O(n). */
  problems(): string[] {
    const found: string[] = []
    const whole = readDocument(this.editor, this.text)
    const plain = this.blocks.map(block => ({ ...block, blanks: 0 }))
    if (JSON.stringify(whole) !== JSON.stringify(plain)) found.push("blocks")
    const starts = this.nodeStarts()
    const last = this.blocks.at(-1)
    const total = (last ? starts[this.blocks.length - 1] + last.blanks + last.nodes.length : 0) + this.trailing
    if (total !== this.editor.children.length) found.push("nodes")
    const shown = (this.editor.children as Descendant[]).filter(node => !isBlank(node)).map(keyOf)
    if (shown.join("\n") !== whole.flatMap(block => block.nodes).filter(node => !isBlank(node)).map(keyOf).join("\n")) found.push("shown")
    return found
  }

  /** Lists the index of each block's first node, its blanks included. */
  private nodeStarts(): number[] {
    let next = 0
    return this.blocks.map(block => {
      const start = next
      next += block.blanks + block.nodes.length
      return start
    })
  }

  /** Writes nodes as Markdown. The next change usually starts from what the last one wrote. */
  private write(nodes: readonly Descendant[], habits: Habits) {
    const { last } = this
    if (last && last.nodes.length === nodes.length && nodes.every((node, index) => node === last.nodes[index]) && JSON.stringify(last.habits) === JSON.stringify(habits)) return last.text
    const text = writeMarkdown(this.editor, nodes, habits)
    this.last = { nodes, habits, text }
    return text
  }

  /** Chooses the blocks to write again: those holding the changed nodes, and the neighbours they are written against. */
  private group(starts: readonly number[], from: number, to: number, resized: boolean): [number, number] {
    const { blocks } = this
    const endOf = (index: number) => starts[index] + blocks[index].blanks + blocks[index].nodes.length
    let first = blocks.findIndex((_, index) => endOf(index) > from)
    if (first < 0) first = blocks.length
    let last = first
    while (last < blocks.length && starts[last] < to) last++
    if (first === last || resized) {
      if (first > 0) first--
      else if (last < blocks.length) last++
    }
    const joined = (index: number) => index > 0 && index < blocks.length && (blocks[index].follows || touches(this.text, blocks[index - 1].end, blocks[index].start))
    return [joined(first) ? first - 1 : first, joined(last) ? last + 1 : last]
  }

  /**
   * Chooses how a changed group is written: the least change of its source that reads back as what the person sees.
   * When none does, because Markdown can't say it, the words decide.
   */
  private rewrite({ source, written, wanted, habits, after, apart }: Rewrite): Splice[] {
    const moved = ontoSource(source, written, splicesBetween(written, wanted))
    if (source === written) return moved
    const definitions = definitionsOf(this.blocks)
    const lines = visibleLines(after)
    let sameLines: string | undefined
    let sameWords: string | undefined
    for (const candidates of [() => [spliced(source, moved)], apart, () => [wanted]]) for (const text of candidates()) {
      const nodes = readBlocks(this.editor, text, 0, text.length, definitions).flatMap(block => block.nodes)
      if (writeMarkdown(this.editor, nodes, habits) === wanted) return splicesBetween(source, text)
      const shown = visibleLines(nodes)
      if (shown === lines) sameLines ??= text
      else if (shown.replaceAll("\n", "") === lines.replaceAll("\n", "")) sameWords ??= text
    }
    return splicesBetween(source, sameLines ?? sameWords ?? wanted)
  }

  /** Writes only the blocks that changed and keeps the source of their neighbours, with and without blank lines between. */
  private apart(first: number, last: number, change: { from: number; to: number }, starts: readonly number[], after: readonly Descendant[], grown: number, habits: Habits): string[] {
    const { blocks, text } = this
    const endOf = (index: number) => starts[index] + blocks[index].blanks + blocks[index].nodes.length
    let from = first
    while (from < last && endOf(from) <= change.from) from++
    let to = last
    while (to > from && starts[to - 1] >= change.to) to--
    const nodeFrom = (from < last ? starts[from] : endOf(last - 1)) - starts[first]
    const nodeTo = (to > first ? endOf(to - 1) : starts[first]) - starts[first] + grown
    const middle = writeMarkdown(this.editor, after.slice(nodeFrom, nodeTo), habits)
    const head = from > first ? text.slice(blocks[first].start, blocks[from - 1].end) : ""
    const tail = to < last ? text.slice(blocks[to].start, blocks[last - 1].end) : ""
    const { lines } = habits
    const join = (parts: readonly string[], gaps: readonly string[]) => parts.reduce((all, part, index) => all + gaps[index - 1] + part)
    const parts = [head, middle, tail].filter(Boolean)
    if (parts.length < 2) return parts
    return [[lines, lines], [lines + lines, lines], [lines, lines + lines], [lines + lines, lines + lines]].map(gaps => join(parts, gaps))
  }

  /** Gives the nodes the person sees to the blocks that were read, or shows what was read when they differ in shape. */
  private settle(from: number, to: number, nodeFrom: number, shown: readonly Descendant[]) {
    const blocks = this.blocks.slice(from, to)
    const blanks: number[] = []
    let next = 0
    const fits = blocks.every(block => {
      const start = next
      while (next < shown.length && isBlank(shown[next]) && !isBlank(block.nodes[0])) next++
      blanks.push(next - start)
      return block.nodes.every(node => sameShape(node, shown[next++]))
    })
    const rest = shown.slice(next)
    if (!fits || !rest.every(isBlank)) {
      for (const block of blocks) block.blanks = 0
      this.leaveBlanks(to, 0, from === 0 && to === this.blocks.length)
      const selection = this.editor.selection
      this.replaceNodes(nodeFrom, shown, shown, blocks.flatMap(block => block.nodes))
      this.keepOneParagraph()
      if (selection && !this.editor.selection) this.editor.tf.select(this.editor.api.start([]))
      return
    }
    let at = 0
    const read = blocks.flatMap((block, index) => {
      block.blanks = blanks[index]
      at += block.blanks + block.nodes.length
      return [...shown.slice(at - block.nodes.length - block.blanks, at - block.nodes.length), ...block.nodes]
    })
    this.leaveBlanks(to, rest.length, true)
    if (read.some((node, index) => keyOf(node) !== keyOf(shown[index]))) this.replaceNodes(nodeFrom, shown.slice(0, at), shown.slice(0, at), read)
  }

  /** Records blank paragraphs that follow a run of blocks. */
  private leaveBlanks(before: number, count: number, whole: boolean) {
    const next = this.blocks[before]
    if (next) next.blanks += count
    else if (whole || before === this.blocks.length) this.trailing = count
  }

  private showOne(splice: Splice) {
    const { editor, held, blocks } = this
    const starts = this.nodeStarts()
    const old = [...blocks]
    const ends = blocks.map(block => block.end)
    this.text = spliced(this.text, [splice])
    const { from, removed, added } = reread(editor, blocks, this.text, splice)
    const to = from + removed
    const toEnd = to === old.length
    const nodeFrom = old.length ? starts[from] ?? held.length - this.trailing : 0
    const nodeTo = toEnd ? held.length : starts[to]
    const shown = held.slice(nodeFrom, nodeTo)

    const before: Descendant[] = []
    const blanksAt = added.map((): Descendant[] => [])
    const blanksAfter: Descendant[] = []
    const keep = (nodes: readonly Descendant[], anchor: number) => {
      before.push(...nodes)
      const index = added.findIndex(block => block.start >= anchor)
      ;(index < 0 ? blanksAfter : blanksAt[index]).push(...nodes)
    }
    let next = 0
    for (let index = from; index < to; index++) {
      keep(shown.slice(next, next += old[index].blanks), index > from ? movedAcross(ends[index - 1], splice) : 0)
      before.push(...old[index].nodes)
      next += old[index].nodes.length
    }
    if (toEnd) {
      const waiting = shown.slice(next)
      if (old.length || editor.selection) keep(waiting, old.length ? movedAcross(ends[old.length - 1], splice) : Infinity)
      else before.push(...waiting)
    }
    added.forEach((block, index) => { block.blanks = blanksAt[index].length })
    if (toEnd) this.trailing = blanksAfter.length
    else blocks[from + added.length].blanks += blanksAfter.length
    this.replaceNodes(nodeFrom, shown, before, [...added.flatMap((block, index) => [...blanksAt[index], ...block.nodes]), ...blanksAfter])
    this.keepOneParagraph()
  }

  private replaceNodes(at: number, shown: readonly Descendant[], before: readonly Descendant[], after: readonly Descendant[]) {
    this.editor.tf.withoutSaving(() => this.editor.tf.withoutNormalizing(() => mergeNodes(this.editor, [], at, shown, before, after)))
    this.held = this.editor.children
  }

  /** An editor needs somewhere to type, so an empty text shows one blank paragraph. */
  private keepOneParagraph() {
    if (this.editor.children.length) return
    this.replaceNodes(0, [], [], [blankParagraph()])
    this.trailing = 1
  }

  private keepSelection(places: readonly { first: number; last: number }[]) {
    const { selection } = this.editor
    const points = places.map(({ first, last }, index) => {
      const point = selection && (index ? selection.focus : selection.anchor)
      const place = point && this.placeOf(point)
      return point && place !== null && place >= first && place <= last ? point : this.pointAt(last)
    })
    const [anchor, focus] = points
    if (!anchor || !focus || selection && anchor === selection.anchor && focus === selection.focus) return
    this.editor.tf.select({ anchor, focus })
  }

  private mapOf(block: Block, start: number): CaretMap {
    const nodes = this.held.slice(start, start + block.nodes.length)
    const kept = this.maps.get(block)
    const shift = kept ? block.start - kept.start : 0
    if (kept && kept.nodes.length === nodes.length && kept.nodes.every((node, index) => node === nodes[index])) {
      return shift ? {
        toSource: (path, offset, side) => { const place = kept.map.toSource(path, offset, side); return place === undefined ? undefined : place + shift },
        toPoint: place => kept.map.toPoint(place - shift),
      } : kept.map
    }
    const map = caretMap(this.editor, nodes, this.text, block.start, block.end)
    this.maps.set(block, { nodes, start: block.start, map })
    return map
  }
}

interface Rewrite {
  readonly source: string
  /** How the group would be written before the change, and after it. */
  readonly written: string
  readonly wanted: string
  readonly habits: Habits
  readonly after: readonly Descendant[]
  readonly apart: () => readonly string[]
}

/** Finds the run of top-level nodes that differ. Slate keeps the identity of nodes it did not touch. */
function changedRange(before: readonly Descendant[], after: readonly Descendant[]) {
  const shortest = Math.min(before.length, after.length)
  let from = 0
  while (from < shortest && before[from] === after[from]) from++
  let tail = 0
  while (tail < shortest - from && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++
  return from === before.length && from === after.length ? undefined : { from, to: before.length - tail }
}

function sameShape(read: TElement, shown: Descendant | undefined) {
  return !!shown && read.type === shown.type && read.listStyleType === shown.listStyleType
}

/** Finds the last item of a list whose first part passes the test. O(log n). */
function lastIndexWhere<Item>(items: readonly Item[], passes: (item: Item) => boolean) {
  let low = 0
  let high = items.length
  while (low < high) {
    const middle = low + high >> 1
    if (passes(items[middle])) low = middle + 1
    else high = middle
  }
  return low - 1
}

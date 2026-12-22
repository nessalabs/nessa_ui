import { TextApi, type Descendant, type Point, type SlateEditor, type TElement } from "platejs"
import { reread, touches } from "./blocks"
import { amongLetters, caretMap, type CaretMap } from "./carets"
import { definitionsOf, habitsOf, isBlank, readAs, readDocument, spanning, writeMarkdown, type Block } from "./markdown"
import { keyOf, mergeNodes } from "./merge-nodes"
import { distance, freed, hung, rewrite, shapesOf } from "./rewrite"
import { differing, movedAcross, spliced, type Splice } from "./splices"
import { screenStep } from "./waiting"

const blankParagraph = (): TElement => ({ type: "p", children: [{ text: "" }] })
/**
 * Keeps an editor and one Markdown text showing the same thing.
 * Every top-level node belongs to the block that wrote it, or is a blank paragraph the Markdown does not hold.
 * One stretch around the caret may wait: it shows what the person is making until Markdown can say it.
 */
export class LiveView {
  text = ""
  private blocks: Block[] = []
  private trailing = 1
  private held: Descendant[] = []
  private readonly maps = new WeakMap<Block, { nodes: readonly Descendant[]; start: number; map: CaretMap }>()

  constructor(private readonly editor: SlateEditor) {}

  /** Tells whether the person changed something that `take` has not written yet. */
  get stale() {
    return this.editor.children !== this.held
  }

  /** Shows a whole new text, with the caret between the same letters if they are still there. O(n). */
  reset(text: string) {
    const blocks = readDocument(this.editor, text)
    this.text = text
    this.blocks = blocks
    this.trailing = this.blocks.length ? 0 : 1
    const value = this.blocks.length ? structuredClone(this.blocks.flatMap(block => block.nodes)) : [blankParagraph()]
    const shown = this.editor.children
    const select = this.carrying(0, shown, value)
    this.editor.tf.deselect()
    this.replaceNodes(0, shown, shown, value)
    select()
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
    const waitsAt = this.waitsAt
    if (waitsAt >= 0) {
      change.from = Math.min(change.from, starts[waitsAt])
      change.to = Math.max(change.to, starts[waitsAt] + blocks[waitsAt].nodes.length)
    }
    let [first, last] = this.group(starts, change.from, change.to, grown !== 0)
    const firstShown = children.slice(starts[first], (last < blocks.length ? starts[last] : held.length) + grown).find(node => !isBlank(node)) as TElement | undefined
    if (first > 0 && Number(firstShown?.indent) > 1 && blocks[first - 1].nodes[0].listStyleType) first--
    const nodeEnd = last < blocks.length ? starts[last] : held.length
    const before = first < last
      ? blocks.slice(first, last).flatMap((block, index) => block.waiting ? readAs(block).flatMap(({ nodes }) => nodes) : held.slice(starts[first + index], first + index + 1 < blocks.length ? starts[first + index + 1] : held.length))
      : held.slice(starts[first], nodeEnd)
    const after = hung(freed(children.slice(starts[first], nodeEnd + grown), before))
    const offset = first < last ? blocks[first].start : 0
    const source = first < last ? this.text.slice(offset, blocks[last - 1].end) : ""
    const style = this.text.slice(Math.max(0, offset - 2_000), offset) + "\n" + source + "\n" + this.text.slice(0, 2_000)
    const { splices: found, says } = first < last
      ? rewrite(editor, { source, style, before, after, definitions: definitionsOf(blocks), ...this.apart(first, last, change, starts, after, grown) })
      : this.added(after, style)
    const splices = found.map(splice => ({ ...splice, at: splice.at + offset }))
    const next = spliced(this.text, splices)
    const covering = differing(this.text, next)
    const more = this.readWaiting(waitsAt)
    if (!covering) {
      this.settle(first, last + more, starts[first], children.slice(starts[first], nodeEnd + grown), says)
      return []
    }
    this.text = next
    const old = blocks.length
    const read = reread(editor, blocks, next, covering)
    const from = Math.min(first, read.from)
    const to = Math.max(last + more, read.from + read.removed)
    this.settle(from, to + blocks.length - old, starts[from], children.slice(starts[from], (to < old ? starts[to - more] : held.length) + grown), says)
    return splices
  }

  /** Tells whether a stretch waits that the caret is no longer in. */
  get left() {
    return this.waitsAt >= 0 && !this.caretIn(this.nodeStarts()[this.waitsAt], this.blocks[this.waitsAt].nodes.length)
  }

  /** Shows what the text reads as where the screen waited, once the caret left or the person stopped. Tells whether it did. */
  settled(stopped = false): boolean {
    const { waitsAt, blocks } = this
    if (waitsAt < 0 || this.stale) return false
    const [, draw] = screenStep("waiting", stopped ? { type: "stopped" } : { type: "moved", inside: !this.left })
    if (!draw) return false
    const at = this.nodeStarts()[waitsAt]
    const { nodes } = blocks[waitsAt]
    const more = this.readWaiting(waitsAt)
    this.drawAnew(at, nodes, blocks.slice(waitsAt, waitsAt + more + 1).flatMap(block => block.nodes))
    return true
  }

  /** The index of the block that waits, or -1. There is one at most. */
  private get waitsAt() {
    return this.blocks.findIndex(block => block.waiting)
  }

  /** Puts the blocks that a waiting one reads as in its place. Returns how many more there are now. */
  private readWaiting(index: number) {
    if (index < 0) return 0
    const read = readAs(this.blocks[index])
    this.blocks.splice(index, 1, ...read)
    return read.length - 1
  }

  private caretIn(at: number, count: number) {
    const { selection } = this.editor
    return !!selection && [selection.anchor, selection.focus].some(({ path: [node] }) => node >= at && node < at + count)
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
    this.readWaiting(this.waitsAt)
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
    if (block?.waiting && isBlank(hung(block.nodes)[inside])) return this.settled(true)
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
    const plain = this.blocks.flatMap(block => block.waiting ? readAs(block) : [block]).map(block => ({ ...block, blanks: 0 }))
    if (JSON.stringify(whole) !== JSON.stringify(plain)) found.push("blocks")
    const starts = this.nodeStarts()
    const last = this.blocks.at(-1)
    const total = (last ? starts[this.blocks.length - 1] + last.blanks + last.nodes.length : 0) + this.trailing
    if (total !== this.editor.children.length) found.push("nodes")
    const waits = this.blocks[this.waitsAt]
    const at = waits ? starts[this.waitsAt] : -1
    const shown = (this.editor.children as Descendant[]).filter((node, index) => !isBlank(node) && !(waits && index >= at && index < at + waits.nodes.length)).map(keyOf)
    const read = whole.filter(block => !waits || block.start < waits.start || block.start > waits.end)
    if (shown.join("\n") !== read.flatMap(block => block.nodes).filter(node => !isBlank(node)).map(keyOf).join("\n")) found.push("shown")
    if (waits && this.left) found.push("waits")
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
    const joined = (index: number) => index > 0 && index < blocks.length && (blocks[index].follows || /[ \t]/.test(this.text.slice(blocks[index].start - 1, blocks[index].start + 1)) || touches(this.text, blocks[index - 1].end, blocks[index].start))
    return [joined(first) ? first - 1 : first, joined(last) ? last + 1 : last]
  }

  /** Writes the first words of a document that has none. */
  private added(after: readonly Descendant[], style: string): { splices: Splice[]; says: boolean } {
    const written = writeMarkdown(this.editor, after, habitsOf(style), { filled: true })
    const says = !distance(shapesOf(readDocument(this.editor, written).flatMap(block => block.nodes)), shapesOf(after))
    return { splices: written ? [{ at: 0, remove: 0, insert: this.text ? `${written}\n\n` : written }] : [], says }
  }

  /** Splits a group into the source of its untouched ends and the nodes between them. */
  private apart(first: number, last: number, change: { from: number; to: number }, starts: readonly number[], after: readonly Descendant[], grown: number) {
    const { blocks, text } = this
    const endOf = (index: number) => starts[index] + blocks[index].blanks + blocks[index].nodes.length
    let from = first
    while (from < last && endOf(from) <= change.from) from++
    let to = last
    while (to > from && starts[to - 1] >= change.to) to--
    const nodeFrom = (from < last ? starts[from] : endOf(last - 1)) - starts[first]
    const nodeTo = (to > first ? endOf(to - 1) : starts[first]) - starts[first] + grown
    return {
      head: from > first ? text.slice(blocks[first].start, blocks[from - 1].end) : "",
      touched: after.slice(nodeFrom, nodeTo),
      tail: to < last ? text.slice(blocks[to].start, blocks[last - 1].end) : "",
    }
  }

  /** Gives the nodes the person sees to the blocks that were read. Where the two differ, the screen waits around the caret, and shows what was read elsewhere. */
  private settle(from: number, to: number, nodeFrom: number, shown: readonly Descendant[], says: boolean) {
    const level = hung(shown)
    const blocks = this.blocks.slice(from, to)
    const blanks: number[] = []
    let next = 0
    const fits = blocks.every(block => {
      const start = next
      while (next < shown.length && isBlank(level[next]) && !isBlank(block.nodes[0])) next++
      blanks.push(next - start)
      return block.nodes.every(node => sameShape(node, shown[next++]))
    })
    const rest = level.slice(next)
    const holds = fits && rest.every(isBlank)
    const [screen] = screenStep("written", { type: "typed", says: says && holds, inside: this.caretIn(nodeFrom, shown.length) })
    if (screen === "waiting" && blocks.length) {
      for (const block of blocks) block.blanks = 0
      this.leaveBlanks(to, 0, from === 0 && to === this.blocks.length)
      this.blocks.splice(from, to - from, {
        start: blocks[0].start, end: blocks.at(-1)!.end, nodes: [...shown] as TElement[], follows: blocks[0].follows, definitions: definitionsOf(blocks), blanks: 0, waiting: blocks,
      })
      return
    }
    if (!holds) {
      for (const block of blocks) block.blanks = 0
      this.leaveBlanks(to, 0, from === 0 && to === this.blocks.length)
      this.drawAnew(nodeFrom, shown, blocks.flatMap(block => block.nodes))
      return
    }
    let at = 0
    const read: Descendant[] = blocks.flatMap((block, index) => {
      block.blanks = blanks[index]
      at += block.blanks + block.nodes.length
      return [...level.slice(at - block.nodes.length - block.blanks, at - block.nodes.length), ...block.nodes]
    })
    this.leaveBlanks(to, rest.length, true)
    read.push(...rest)
    if (read.some((node, index) => keyOf(node) !== keyOf(shown[index]))) this.drawAnew(nodeFrom, shown, read)
  }

  /** Shows what the person's own change reads as, with their caret between the same letters. */
  private drawAnew(at: number, shown: readonly Descendant[], read: readonly Descendant[]) {
    const select = this.carrying(at, shown, read)
    this.replaceNodes(at, shown, shown, read)
    this.keepOneParagraph()
    select()
  }

  /** Returns what puts the caret back between the same letters once some nodes are drawn anew. */
  private carrying(at: number, shown: readonly Descendant[], read: readonly Descendant[]): () => void {
    const { editor } = this
    if (!editor.selection) return () => {}
    const { selection } = editor
    const marks = Object.fromEntries(spanning.map(mark => [mark, editor.api.marks()?.[mark]]).filter(([, on]) => on))
    const placed = amongLetters(editor, shown, read)
    const ends = [selection.anchor, selection.focus].map(({ path: [node, ...path], offset }) => {
      const point = node >= at && node < at + shown.length ? placed({ path: [node - at, ...path], offset }) : { path: [node - at - (node < at ? 0 : shown.length - read.length), ...path], offset }
      return point && { path: [point.path[0] + at, ...point.path.slice(1)], offset: point.offset }
    })
    return () => {
      const [anchor, focus] = ends.map(point => point && editor.api.hasPath(point.path) ? point : editor.api.start([]))
      if (!anchor || !focus) return
      editor.tf.select({ anchor, focus })
      const now = editor.api.marks()
      if (editor.api.isCollapsed() && spanning.some(mark => !!marks[mark] !== !!now?.[mark])) editor.marks = marks
    }
  }

  /** Records blank paragraphs that follow a run of blocks. */
  private leaveBlanks(before: number, count: number, whole: boolean) {
    const next = this.blocks[before]
    if (next) next.blanks += count
    else if (whole || before === this.blocks.length) this.trailing = count
  }

  private showOne(splice: Splice) {
    const { editor, held, blocks, waitsAt } = this
    const starts = this.nodeStarts()
    const old = [...blocks]
    const ends = blocks.map(block => block.end)
    this.text = spliced(this.text, [splice])
    const more = this.readWaiting(waitsAt)
    const read = reread(editor, blocks, this.text, splice)
    let { from } = read
    let to = from + read.removed
    if (waitsAt >= 0) {
      this.waitOn(old[waitsAt], splice)
      if (from < waitsAt + more + 1 && to > waitsAt || !this.blocks.some(block => block.waiting)) {
        from = Math.min(from, waitsAt)
        to = Math.max(to, waitsAt + more + 1)
      }
      if (from > waitsAt) from -= more
      if (to > waitsAt) to -= more
    }
    const added = blocks.slice(from, blocks.length - old.length + to)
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

  /** Lets a block wait on after someone else's change, unless that touched it or made it read as something else. */
  private waitOn(waits: Block, splice: Splice) {
    const { blocks } = this
    const [, draw] = screenStep("waiting", { type: "others", touching: splice.at <= waits.end && splice.at + splice.remove >= waits.start })
    const moved = splice.at < waits.start ? splice.insert.length - splice.remove : 0
    const start = waits.start + moved
    const first = blocks.findIndex(block => block.start === start)
    const read = first < 0 ? [] : blocks.slice(first, first + waits.waiting!.length)
    if (draw || read.length !== waits.waiting!.length || read.some((block, index) => block.nodes.map(keyOf).join() !== waits.waiting![index].nodes.map(keyOf).join())) return
    blocks.splice(first, read.length, { ...waits, start, end: waits.end + moved, follows: read[0].follows, definitions: definitionsOf(read), waiting: read })
  }

  /** A last paragraph stands by while many nodes change, since Plate looks for the node after each, and takes O(n) to find there is none. */
  private replaceNodes(at: number, shown: readonly Descendant[], before: readonly Descendant[], after: readonly Descendant[]) {
    this.forgetHistory()
    this.editor.tf.withoutSaving(() => this.editor.tf.withoutNormalizing(() => {
      const { editor } = this
      const many = shown.length + after.length > 20
      if (many) editor.tf.insertNodes(blankParagraph(), { at: [editor.children.length] })
      mergeNodes(editor, [], at, shown, before, after)
      if (many) editor.tf.removeNodes({ at: [editor.children.length - 1] })
    }))
    this.held = this.editor.children
  }

  /** Undo belongs to the shared text. The editor's own would be worked over for every operation, and grow without end. */
  private forgetHistory() {
    const { history } = this.editor
    if (history) history.undos = history.redos = []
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

import { TextApi, type Descendant, type SlateEditor, type TElement, type TText } from "platejs"
import { habitsOf, isBlank, readBlocks, spanning, spellingsFor, wordsOf, writeMarkdown, type Block, type Habits } from "./markdown"
import { keyOf } from "./merge-nodes"
import { ontoSource, spliced, splicesBetween, type Splice } from "./splices"


interface Shape {
  readonly key: string
  readonly kind: string
  readonly indent: unknown
  readonly words: string
  /** The number a list within an item begins with. */
  readonly begins: unknown
}

/**
 * Gives spaces and line breaks the marks that the words on both sides share. Nobody sees whether a space is bold,
 * and Markdown can't always say it, so two lines that differ in nothing else are the same. Code holds no line break. O(n).
 */
export function plainSpaces(node: Descendant): Descendant {
  if (TextApi.isText(node) || node.type === "code_block") return node
  const children = node.children as Descendant[]
  if (!children.every(child => TextApi.isText(child) || child.type === "a")) return { ...node, children: children.map(plainSpaces) } as TElement
  const pieces: { readonly node: TText; readonly marks: ReadonlySet<string> | undefined }[] = []
  const split = (texts: readonly Descendant[]) => texts.forEach(text => {
    if (!TextApi.isText(text)) return split(text.children as Descendant[])
    for (const part of text.rawHtml ? [text.text] : text.text.split(text.code ? /(\n)/ : /^(\s+)|(\s+)$/)) if (part) pieces.push({ node: { ...text, text: part }, marks: text.rawHtml || text.code && part !== "\n" || part.trim() ? new Set(spanning.filter(mark => mark !== "code" && text[mark])) : undefined })
  })
  split(children)
  const around = (from: number, step: number) => {
    for (let index = from + step; pieces[index]; index += step) if (pieces[index].marks) return pieces[index].marks!
    return new Set<string>()
  }
  let next = 0
  const rebuilt = (texts: readonly Descendant[]): Descendant[] => joined(texts.flatMap((text): Descendant[] => {
    if (!TextApi.isText(text)) return [{ ...text, children: rebuilt(text.children as Descendant[]) } as TElement]
    const parts: Descendant[] = []
    for (let left = text.text.length; left > 0; left -= pieces[next++].node.text.length) {
      const { node: part, marks } = pieces[next]
      const [before, after] = marks ? [] : [around(next, -1), around(next, 1)]
      parts.push(marks ? part : { ...Object.fromEntries(Object.entries(part).filter(([key]) => !spanning.includes(key as never))), ...Object.fromEntries([...before!].filter(mark => after!.has(mark)).map(mark => [mark, true])), text: part.text })
    }
    return parts.length ? parts : [{ text: "" }]
  }))
  return { ...node, children: rebuilt(children) } as TElement
}

/** Describes what a person sees of each block. Further numbers are left out, since a list works them out. */
export function shapesOf(nodes: readonly Descendant[]): Shape[] {
  const shown = nodes.filter(node => !isBlank(node)) as TElement[]
  return shown.map((node, index) => {
    const { type, listStyleType, checked, indent } = node
    const above = shown[index - 1]
    const nested = listStyleType === "decimal" && Number(indent) > 1 && (!above?.indent || above.indent < indent!)
    return { key: keyOf({ ...plainSpaces(node), listRestartPolite: undefined, checked: listStyleType === "todo" ? !!checked : undefined }), kind: [type, listStyleType, listStyleType === "todo" && !!checked].join(), indent, words: wordsOf([node]), begins: nested ? node.listStart ?? 1 : undefined }
  })
}

/** The distance from which a reading has lost, gained or moved letters. */
const otherLetters = 100

const withoutSpaces = (words: string) => words.replace(/\s+/g, "")
const same = (left: Shape, right: Shape) => left.key === right.key && left.begins === right.begins

/** Weighs what differs between two blocks: letters where the other has none most, then other letters, then what they are, how deep, and their marks and spaces. */
function apart(one: Shape, other: Shape) {
  let far = 0
  const [words, others] = [withoutSpaces(one.words), withoutSpaces(other.words)]
  if (words !== others) far += words && others ? otherLetters : 1.5 * otherLetters
  else if (one.words !== other.words) far += 3
  if (one.kind !== other.kind) far += 20
  if (one.indent !== other.indent) far += 5
  if (one.begins !== other.begins) far += 2
  if (one.key !== other.key) far += 1
  return far
}

const mostPairs = 10_000

/** Weighs how far one reading is from another. A block that only one of them has weighs as much as other letters. O(n + a·b) for a and b blocks between the equal ends. */
export function distance(left: readonly Shape[], right: readonly Shape[]) {
  let head = 0
  while (head < left.length && head < right.length && same(left[head], right[head])) head++
  let tail = 0
  while (tail < Math.min(left.length, right.length) - head && same(left[left.length - 1 - tail], right[right.length - 1 - tail])) tail++
  const ours = left.slice(head, left.length - tail)
  const theirs = right.slice(head, right.length - tail)
  if (ours.length === theirs.length || ours.length * theirs.length > mostPairs)
    return ours.slice(0, theirs.length).reduce((far, shape, index) => far + apart(shape, theirs[index]), otherLetters * Math.abs(ours.length - theirs.length))
  let above = theirs.map((_, index) => (index + 1) * otherLetters)
  ours.forEach((shape, row) => {
    let before = row * otherLetters
    let last = before + otherLetters
    above = theirs.map((other, column) => {
      const least = Math.min(last + otherLetters, above[column] + otherLetters, before + apart(shape, other))
      before = above[column]
      return last = least
    })
  })
  return above.at(-1) ?? ours.length * otherLetters
}

/** Hangs items and paragraphs right under the item they belong to, as Markdown can write them. A paragraph under none stands by itself, and one without words ends the list above it. O(n · d) at depth d. */
export function hung(nodes: readonly Descendant[]): Descendant[] {
  const indentOf = (node: TElement) => typeof node.indent === "number" ? node.indent : 0
  let open: { was: number; is: number }[] = []
  return nodes.map(node => {
    let element = node as TElement
    if (element.type === "blockquote") {
      const children = hung(element.children)
      if (children.some((child, index) => child !== element.children[index])) element = { ...element, children }
    }
    const indent = indentOf(element)
    if (!indent && ["code_block", "blockquote", "table"].includes(element.type)) return element
    const parents = open.filter(item => item.was < indent)
    const under = parents.at(-1)
    const is = element.listStyleType || under ? (under?.is ?? 0) + 1 : undefined
    if (element.listStyleType) open = [...parents, { was: indent, is: is! }]
    else if (under) open = parents
    else open = []
    return is === element.indent ? element : { ...element, indent: is }
  })
}

/** Moves added lines that could stand at more than one place to the end of the line before them, so that the lines beside them stay as they are. O(n). */
function asLines(text: string, splices: readonly Splice[]) {
  let done = 0
  return splices.map(splice => {
    let { at, insert } = splice
    const least = done
    done = splice.at + splice.remove
    if (splice.remove || !insert.includes("\n")) return splice
    const fits = () => insert.startsWith("\n") && (at === text.length || text[at] === "\n")
    while (!fits() && at > least && text[at - 1] === insert.at(-1)) {
      insert = text[at - 1] + insert.slice(0, -1)
      at--
    }
    return fits() ? { at, insert, remove: 0 } : splice
  })
}

/** Joins texts of equal marks that stand side by side. O(n). */
const joined = (nodes: readonly Descendant[]) => nodes.reduce<Descendant[]>((all, node) => {
  const last = all.at(-1)
  if (last && TextApi.isText(last) && TextApi.isText(node) && (!node.text || !last.text || TextApi.equals(last, node, { loose: true }))) all[all.length - 1] = { ...last.text ? last : node, text: last.text + node.text }
  else all.push(node)
  return all
}, [])

/** Slices a sequence of text leaves to the character range [from, to), preserving each leaf's marks. O(n). */
function sliceLeaves(leaves: readonly TText[], from: number, to: number): TText[] {
  const result: TText[] = []
  let pos = 0
  for (const leaf of leaves) {
    const end = pos + leaf.text.length
    const lo = Math.max(pos, from)
    const hi = Math.min(end, to)
    if (lo < hi) result.push({ ...leaf, text: leaf.text.slice(lo - pos, hi - pos) })
    pos = end
  }
  return result
}

/** Takes words that were typed at the edge of a bare address out of it, since such a link shows nothing but its address. O(n). */
export function freed(nodes: readonly Descendant[], before: readonly Descendant[]): Descendant[] {
  const known = new Set<Descendant>(before)
  const beforeLinks: TElement[] = []
  const afterLinks: TElement[] = []
  const collectLinks = (node: Descendant, out: TElement[]) => {
    if (TextApi.isText(node)) return
    if (node.type === "a") out.push(node as TElement)
    else (node.children as Descendant[]).forEach(child => collectLinks(child, out))
  }
  before.forEach(node => collectLinks(node, beforeLinks))
  if (!beforeLinks.some(link => wordsOf([link]) === link.url)) return [...nodes]
  nodes.forEach(node => collectLinks(node, afterLinks))

  const beforeRefSet = new Set<Descendant>(beforeLinks)
  const afterRefSet = new Set<Descendant>(afterLinks)
  // Pair only links whose object identity changed, per URL in document order,
  // so an untouched or edited described link to the same URL as a bare link is never freed.
  const unmatchedBeforeByUrl = new Map<unknown, boolean[]>()
  for (const link of beforeLinks) {
    if (afterRefSet.has(link)) continue
    const list = unmatchedBeforeByUrl.get(link.url) ?? []
    list.push(wordsOf([link]) === link.url)
    unmatchedBeforeByUrl.set(link.url, list)
  }
  const bareTargets = new Set<Descendant>()
  const seenAfterByUrl = new Map<unknown, number>()
  for (const link of afterLinks) {
    if (beforeRefSet.has(link)) continue
    const index = seenAfterByUrl.get(link.url) ?? 0
    seenAfterByUrl.set(link.url, index + 1)
    if (unmatchedBeforeByUrl.get(link.url)?.[index]) bareTargets.add(link)
  }
  if (!bareTargets.size) return [...nodes]

  const free = (node: Descendant): Descendant | Descendant[] => {
    if (TextApi.isText(node) || known.has(node) || beforeRefSet.has(node)) return node
    if (node.type !== "a" || !bareTargets.has(node)) return { ...node, children: joined((node.children as Descendant[]).flatMap(free)) } as TElement
    const children = node.children as Descendant[]
    if (!children.every(TextApi.isText)) return node
    const words = wordsOf([node])
    const url = String(node.url)
    const at = words.indexOf(url)
    if (!url || at < 0 || words === url) return node
    const leaves = children as TText[]
    const lead = sliceLeaves(leaves, 0, at)
    const inside = sliceLeaves(leaves, at, at + url.length)
    const trail = sliceLeaves(leaves, at + url.length, words.length)
    return [...lead, { ...node, children: inside }, ...trail]
  }
  return nodes.flatMap(free)
}

const orderedLine = /^([ \t>]*)(\d+)([.)])(?=[ \t]|$)/

/** Numbers the items that splices added, or hung elsewhere, after the item before them. The lines of others keep the numbers they have. O(n). */
function numberAdded(source: string, splices: readonly Splice[]) {
  const text = spliced(source, splices)
  const lines = text.split("\n")
  const added: [number, number][] = []
  let moved = 0
  for (const { at, remove, insert } of splices) {
    added.push([at + moved, at + moved + insert.length])
    moved += insert.length - remove
  }
  let start = 0
  const last: { lead: string; number: number; step: number }[] = []
  return lines.map(line => {
    const found = orderedLine.exec(line)
    const at = start + (found?.[1].length ?? 0)
    start += line.length + 1
    const indent = /^[ \t>]*/.exec(line)![0]
    if (line.trim()) while (last.length && last.at(-1)!.lead.length > indent.length) last.pop()
    if (!found) return line
    const before = last.at(-1)?.lead === found[1] ? last.pop() : undefined
    const own = Number(found[2])
    const isHung = added.some(([from, to]) => from < at && to <= at && to > at - found[1].length)
    const isNew = isHung || added.some(([from, to]) => at >= from && at + found[2].length <= to)
    const number = isNew && before ? before.number + before.step : isHung && last.length ? 1 : own
    last.push({ lead: found[1], number, step: isNew && before ? before.step : before && own === before.number ? 0 : 1 })
    return number === own ? line : `${found[1]}${number}${line.slice(found[1].length + found[2].length)}`
  }).join("\n")
}

const withoutStart = (nodes: readonly Descendant[]) => nodes.map(node => {
  if (!(node as TElement).listStart) return node
  const { listStart, listRestartPolite, ...rest } = node as TElement
  return rest as TElement
})

/** Counts letters written as numbers, which the writer does beside marks that could not close otherwise. Nobody could find such a word again. */
const encoded = (text: string) => text.match(/&#x(?!20;)[\da-f]+;/gi)?.length ?? 0

/** What stands for spaces and missing words. It goes away once words make it needless. */
const standsIn = /&#(?:x20|8203|x200b);/i

/** Tells whether some words hold every letter of others, in order. O(n). */
function holds(words: string, letters: string) {
  let next = 0
  for (const unit of words) if (unit === letters[next]) next++
  return next === letters.length
}

/**
 * Finds the first text that reads back as some nodes, without letters written as numbers. When there is none it is the closest one,
 * and a text that lacks a letter is never closer than one that has them all.
 */
export function firstThatReads(editor: SlateEditor, texts: Iterable<string>, nodes: readonly Descendant[], definitions: string, source = ""): string {
  const goal = shapesOf(nodes)
  const letters = withoutSpaces(goal.map(shape => shape.words).join(""))
  const known = encoded(source)
  let closest: { readonly text: string; readonly whole: boolean; readonly far: number } | undefined
  for (const text of texts) {
    const blocks = readBlocks(editor, text, 0, text.length, definitions)
    const shapes = shapesOf(blocks.flatMap(block => block.nodes))
    const far = distance(shapes, goal) + (encoded(text) > known ? 50 : 0) + (parted(blocks, nodes) ? 1 : 0)
    if (!far) return text
    const whole = holds(withoutSpaces(shapes.map(shape => shape.words).join("")), letters)
    if (!closest || (whole === closest.whole ? far < closest.far : whole)) closest = { text, whole, far }
  }
  return closest?.text ?? source
}

export interface Change {
  /** The Markdown that the group was read from. */
  readonly source: string
  /** Everything around it that says how this document is written. */
  readonly style: string
  /** What the group showed, and what the person made of it. */
  readonly before: readonly Descendant[]
  readonly after: readonly Descendant[]
  /** The source of the untouched blocks at both ends, and the nodes between them. */
  readonly head: string
  readonly touched: readonly Descendant[]
  readonly tail: string
  readonly definitions: string
}

/**
 * Chooses how a changed group is written: with the least change of its source that reads back as what the person sees.
 * The last spelling can say every line of marked words and every list, so one of the ways fits. Where none does, the closest is written.
 * O(n) in the group for each way that is tried. The first one nearly always fits.
 */
export function rewrite(editor: SlateEditor, { source, style, before, after, head, touched, tail, definitions }: Change): Splice[] {
  const habits = habitsOf(style)
  const counts = before.some(node => (node as TElement).listStyleType === "decimal")
  const plain = (nodes: readonly Descendant[]) => counts ? withoutStart(nodes) : nodes
  const spellings = spellingsFor(source)
  const written = writeMarkdown(editor, plain(before), habits, { numbered: false, held: false, filled: standsIn.test(source), careful: spellings[0].careful })
  function* ways() {
    for (const spelling of spellings) {
      const next = writeMarkdown(editor, plain(after), habits, { numbered: false, held: false, ...spelling })
      for (const every of [false, true]) {
        const splices = ontoSource(source, written, asLines(written, splicesBetween(written, next)), every)
        yield* new Set([numberAdded(source, splices), spliced(source, splices)])
      }
      yield* between(head, writeMarkdown(editor, touched, habits, spelling), tail, habits)
      yield writeMarkdown(editor, after, habits, spelling)
    }
  }
  return splicesBetween(source, firstThatReads(editor, ways(), after, definitions, source))
}

/** Tells whether a blank paragraph stands among the nodes of one block, such as before a picture in the middle of a line. O(n). */
function parted(blocks: readonly Block[], nodes: readonly Descendant[]) {
  let next = 0
  return blocks.some(block => {
    while (nodes[next] && isBlank(nodes[next])) next++
    const from = next
    next += block.nodes.length
    return nodes.slice(from, next).some((node, index) => isBlank(node) && !isBlank(block.nodes[index]))
  })
}

/** Joins new text to the untouched source around it, with and without blank lines. */
function between(head: string, middle: string, tail: string, { lines }: Habits): string[] {
  const parts = [head, middle, tail].filter(Boolean)
  if (parts.length < 2) return [parts.join("")]
  const gaps = [[lines, lines], [lines + lines, lines], [lines, lines + lines], [lines + lines, lines + lines]]
  return [...new Set(gaps.map(gap => parts.reduce((all, part, index) => all + gap[index - 1] + part)))]
}

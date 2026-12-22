import { alignTexts } from "../source-map"

/** Replaces `remove` UTF-16 units at `at` with `insert`. */
export interface Splice {
  readonly at: number
  readonly remove: number
  readonly insert: string
}

const high = (unit: number) => unit >= 0xd800 && unit <= 0xdbff
const low = (unit: number) => unit >= 0xdc00 && unit <= 0xdfff

/** Tells whether an index falls between the two halves of one character. */
export function insideCharacter(text: string, index: number) {
  return index > 0 && index < text.length && high(text.charCodeAt(index - 1)) && low(text.charCodeAt(index))
}

const loneHalf = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g

/** Makes splices that replace whole characters only, and writes no half of one. Yjs loses halves on the way. O(n) once one is split. */
export function wholeCharacters(text: string, splices: readonly Splice[]): readonly Splice[] {
  if (!splices.some(({ at, remove, insert }) => insideCharacter(text, at) || insideCharacter(text, at + remove) || insert.search(loneHalf) >= 0)) return splices
  const rest = differing(text, spliced(text, splices).replace(loneHalf, "\ufffd"))
  return rest ? [rest] : []
}

/** Applies splices that are ordered and stand against the same text. O(n). */
export function spliced(text: string, splices: readonly Splice[]) {
  let result = ""
  let from = 0
  for (const { at, remove, insert } of splices) {
    result += text.slice(from, at) + insert
    from = at + remove
  }
  return result + text.slice(from)
}

/** Finds the one stretch that differs, never splitting a character. O(n). */
export function differing(before: string, after: string): Splice | undefined {
  if (before === after) return undefined
  const shortest = Math.min(before.length, after.length)
  let head = 0
  while (head < shortest && before.charCodeAt(head) === after.charCodeAt(head)) head++
  if (insideCharacter(before, head) || insideCharacter(after, head)) head--
  let tail = 0
  while (tail < shortest - head && before.charCodeAt(before.length - 1 - tail) === after.charCodeAt(after.length - 1 - tail)) tail++
  if (tail && (insideCharacter(before, before.length - tail) || insideCharacter(after, after.length - tail))) tail--
  return { at: head, remove: before.length - head - tail, insert: after.slice(head, after.length - tail) }
}

/**
 * Says which of the same letters came or went, from where the caret stands after it. "ant " put before "apple" may as well read as "nt a" put after its first letter.
 * What `differing` finds is as far right as it can be, so only places to its left are left to try. O(r) for r changed characters and those stepped over.
 */
export function endingAt(before: string, splice: Splice, caret: number): Splice {
  const { at, remove, insert } = splice
  if (remove && insert) return splice
  const back = at + insert.length - caret
  if (back <= 0 || back > at) return splice
  const between = before.slice(at - back, at)
  const moved = between + (insert || before.slice(at, at + remove))
  const width = moved.length - back
  if (moved.slice(width) !== between || insideCharacter(before, at - back)) return splice
  return { at: at - back, remove, insert: insert && moved.slice(0, width) }
}

/** Lists the smallest stretches that turn one text into another. O(n + d²) for d differing characters, at most 1024. */
export function splicesBetween(before: string, after: string): Splice[] {
  const whole = differing(before, after)
  if (!whole) return []
  if (!whole.remove || !whole.insert) return [whole]
  const removed = before.slice(whole.at, whole.at + whole.remove)
  const partners = alignTexts(removed, whole.insert).leftToRight
  const splices: Splice[] = []
  let left = 0
  let right = 0
  const close = (toLeft: number, toRight: number) => {
    if (toLeft > left || toRight > right)
      splices.push({ at: whole.at + left, remove: toLeft - left, insert: whole.insert.slice(right, toRight) })
  }
  for (let index = 0; index < removed.length; index++) {
    const partner = partners[index]
    if (partner < 0) continue
    if (insideCharacter(removed, index) || insideCharacter(whole.insert, partner)) continue
    if (insideCharacter(removed, index + 1) && partners[index + 1] !== partner + 1) continue
    if (insideCharacter(whole.insert, partner + 1) && !high(removed.charCodeAt(index))) continue
    const width = insideCharacter(removed, index + 1) ? 2 : 1
    close(index, partner)
    left = index + width
    right = partner + width
  }
  close(removed.length, whole.insert.length)
  return splices
}

const nearLines = 200
const indentAt = (text: string, index: number) => /^[ \t]*/.exec(text.slice(index ? text.lastIndexOf("\n", index - 1) + 1 : 0))?.[0] ?? ""

/** Moves changes of a rewritten text onto the source it was written from. What is removed takes along how the source says it, such as another number. A line that is not indented stays so, unless `every` line goes as deep as those beside it. O(n + d²). */
export function ontoSource(source: string, rewritten: string, changes: readonly Splice[], every = false): Splice[] {
  if (source === rewritten) return [...changes]
  const partners = alignTexts(rewritten, source).leftToRight
  const place = (index: number) => {
    const line = index ? rewritten.slice(rewritten.lastIndexOf("\n", index - 1) + 1, index) : ""
    if (line && !line.trim() && partners[index] >= 0 && /\S/.test(rewritten[index])) return partners[index]
    if (line && !line.trim() && (index === rewritten.length || rewritten[index] === "\n") && partners[index - 1] >= 0) {
      const end = /^[ \t]*(?=\r?\n|$)/.exec(source.slice(partners[index - 1] + 1))
      if (end) return partners[index - 1] + 1 + end[0].length
    }
    if (rewritten[index - 1] === "\n" && index < partners.length && partners[index] >= 0) return partners[index]
    for (let back = index - 1; back >= 0; back--) {
      if (partners[back] >= 0) return partners[back] + 1
      if (back === index - 1 && index < partners.length && partners[index] >= 0) return partners[index]
    }
    return index < partners.length && partners[index] >= 0 ? partners[index] : 0
  }
  /** Indents a new line as the source indents the nearest line that was rewritten as deep. */
  const indented = (line: string, at: number) => {
    const lead = line.trim() ? /^[ \t]*/.exec(line)![0] : ""
    if (!every && (!lead || !line.trim())) return line
    const known = (start: number) => {
      const from = start + lead.length
      return indentAt(rewritten, start) === lead && partners[from] >= 0 && rewritten[from] !== "\n" ? indentAt(source, partners[from]) + line.slice(lead.length) : undefined
    }
    let start = rewritten.lastIndexOf("\n", at - 1) + 1
    for (let tries = 0, back = start; tries < nearLines; tries++) {
      const found = known(back)
      if (found !== undefined) return found
      if (!back) break
      back = rewritten.lastIndexOf("\n", back - 2) + 1
    }
    for (let tries = 0; tries < nearLines && (start = rewritten.indexOf("\n", start) + 1); tries++) {
      const found = known(start)
      if (found !== undefined) return found
    }
    return line
  }
  const placed = (insert: string, at: number) => {
    const [first, ...rest] = insert.split("\n")
    return [!at || rewritten[at - 1] === "\n" ? indented(first, at) : first, ...rest.map(line => indented(line, at))].join("\n")
  }
  const splices: Splice[] = []
  let done = 0
  for (const { at, remove, insert } of changes) {
    let first = -1
    let last = -1
    for (let index = at; index < at + remove; index++) {
      if (partners[index] < 0) continue
      if (first < 0) first = partners[index]
      last = partners[index]
    }
    let from = first < 0 ? place(at) : first
    let to = first < 0 ? from : last + 1
    if (remove) {
      const start = at ? partners[at - 1] + 1 : 0
      const end = at + remove < partners.length ? partners[at + remove] : source.length
      if (partners[at] < 0 && (!at || start) && start < from && !source.slice(start, from).includes("\n")) from = start
      if (partners[at + remove - 1] < 0 && end > to && !source.slice(to, end).includes("\n")) to = end
    }
    if (insideCharacter(source, from)) from--
    if (insideCharacter(source, to)) to++
    from = Math.max(from, done)
    to = Math.max(to, from)
    if (to > from || insert) splices.push({ at: from, remove: to - from, insert: placed(insert, at) })
    done = to
  }
  return splices
}

/** Moves a position across one splice, staying before what is inserted at it. */
export function movedAcross(index: number, { at, remove, insert }: Splice) {
  if (index <= at) return index
  return index >= at + remove ? index - remove + insert.length : at
}

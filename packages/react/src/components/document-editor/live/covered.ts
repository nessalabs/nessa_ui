const deepestLine = 30
const nestedLine = new RegExp(`^(?:[ \\t]*(?:>|(?:[-+*]|\\d{1,9}[.)])(?=[ \\t]))){${deepestLine},}`)
/** What ends a block of HTML in the middle of a line stays. */
const tag = "<(?!\\/(?:pre|script|style|textarea)>)"
const mark = new RegExp(`[*_~[\\]\`]|${tag}`, "gi")
/** Marks whose other end is looked for through all the words that follow. */
const lookingAhead = /[[<`]/
/** Pairing marks takes the square of how many there are in one stretch of words. */
const mostMarks = 500
/** One mark that looks ahead takes the square of how long its stretch is. */
const mostAhead = 20_000
/** So does every stretch that is cut into many small pieces, whatever cuts it. */
const longestStretch = 50_000
const cut = new RegExp(`${mark.source}|[\\\\&]`, "gi")
/** Each mark that may end an address is read together with all that follow it, which takes the square of how many there are. */
const longEnding = new RegExp(`(?:[!"'),.:;_~\\]]|\\?(?!>)|${tag}|&[a-z]+;){500,}`, "gi")
/** Lines that go on without the mark of their quote or item take the square of how many there are too. So do unfinished definitions. */
const mostLoose = 1_000
const unfinished = /^[ \t>]*\[[^\]]*\]:/
const hidden = "\uFDD4"
const quotes = /^(?:(?:[ \t]*>)+[ \t]?)?/
const marker = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(?=\S)/
const emptyItem = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]*$/
const definition = /^ {0,3}\[[^[\]\\]+\]:[ \t]*[^\s<>()]+(?:[ \t]+"[^"]*")?[ \t]*$/
const heading = /^ {0,3}#{1,6}[ \t]/
const ruler = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/

/** The marks that hold a line in quotes and lists. */
const markers = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*/
const quoted = /^[ \t>]*$/
/** Lines that are no words: rulers and the ends of code. */
const ownLine = /^(?:~{3,}|`{3,}[^`]*$|(?:\*[ \t]*){3,}$|(?:_[ \t]*){3,}$)/
const html = /^<(?:!\[CDATA\[|!--|!(?=[a-z])|\?|\/?(?=[a-z]))/i

/** The start of a line that says what block it is. In the middle of a stretch a number is a word, and no block begins after it. */
function blockStart(line: string, begins: boolean) {
  const lead = markers.exec(line)![0]
  const rest = line.slice(lead.length)
  if (ownLine.test(line.replace(/^[ \t>]*/, "")) || begins && ownLine.test(rest)) return line
  if (!begins && !quoted.test(lead)) return lead
  return lead + (html.exec(rest)?.[0] ?? "")
}

const widthOf = (spaces: string) => spaces.replaceAll("\t", "    ").length
const indentOf = (line: string) => widthOf(/^[ \t]*/.exec(line)![0])
const columnsOf = (line: string) => line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).length

/** Tells which lines begin a stretch of words of their own: items, headings and table rows, where Markdown lets them stand. */
class Stretches {
  private depth = 0
  private deepest = 0
  private before = ""
  private table = false
  /** Whether a definition may stand here: it can't break into other words. */
  private open = true
  private items: { indent: number; content: number; kind: string }[] = []

  /** Whether the last line went on without the mark of its quote or item, or began a definition that isn't one. */
  loose = false

  begins(line: string) {
    const lead = quotes.exec(line)![0]
    const depth = lead.split(">").length
    const rest = line.slice(lead.length)
    if (!rest.trim() || depth !== this.depth) {
      this.items = []
      this.table = false
      this.before = ""
    }
    this.depth = depth
    const { before } = this
    this.before = rest
    const fresh = this.open || depth > this.deepest
    this.open = !rest.trim() || this.open && definition.test(rest)
    const own = this.open || this.item(rest, fresh) || heading.test(rest)
    if (own) this.table = false
    else if (emptyItem.test(before) && indentOf(rest) < indentOf(before) + 2) this.items = []
    const under = this.items.at(-1)?.content ?? 0
    this.loose = !own && (depth < this.deepest || indentOf(rest) < under || unfinished.test(rest))
    const begins = own || this.table || depth > this.deepest
    this.deepest = begins ? depth : Math.max(this.deepest, depth)
    const lazy = depth < this.deepest || [rest, before].some(row => indentOf(row) < under || indentOf(row) > under + 3)
    this.table ||= !own && !lazy && ruler.test(rest) && rest.includes("|") && before.includes("|") && columnsOf(before) === columnsOf(rest)
    return begins
  }

  private item(line: string, first: boolean) {
    const found = marker.exec(line)
    if (!found) return false
    const indent = widthOf(found[1])
    const kind = found[2].slice(-1)
    const above = this.items.filter(item => item.indent <= indent).at(-1)
    if (indent > (above?.content ?? 0) + 3) return false
    const beside = this.items.find(item => item.indent === indent)
    if (!first && /\d/.test(found[2]) && Number.parseInt(found[2]) !== 1 && beside?.kind !== kind) return false
    this.items = [...this.items.filter(item => item.indent < indent), { indent, content: indent + widthOf(found[2] + found[3]), kind }]
    return true
  }
}

/**
 * Covers what would take too long to read, keeping every index and where each block begins and ends.
 * Lines with too many marks lose only their marks. Returns where each covered line begins. O(n).
 */
export function covered(text: string): { flat: string; lines: number[] } {
  const parts = text.split(/(\r\n?|\n)/)
  const lines = new Set<number>()
  const stretches = new Stretches()
  let at = 0
  let stretch: { index: number; at: number; begins: boolean }[] = []
  let marks = 0
  let ahead = false
  let length = 0
  let run: { index: number; at: number }[] = []
  let loose = 0
  const hide = (index: number, start: number, pattern: RegExp, lead: string) => {
    const rest = parts[index].slice(lead.length)
    const flat = rest.replace(pattern, found => hidden.repeat(found.length))
    if (flat === rest) return
    lines.add(start + lead.length)
    parts[index] = lead + flat
  }
  const hideMarks = () => {
    const pattern = length > longestStretch ? cut : mark
    for (const { index, at, begins } of stretch) hide(index, at, pattern, blockStart(parts[index], begins))
    stretch = []
  }
  const endRun = () => {
    if (loose > mostLoose) for (const each of run) hide(each.index, each.at, /[^]/g, "")
    run = []
    loose = 0
  }
  for (let index = 0; index < parts.length; index += 2) {
    const line = parts[index]
    const spaces = /^[ \t]*/.exec(line)![0]
    const nested = nestedLine.test(line)
    const begins = stretches.begins(nested ? spaces + hidden : line)
    if (begins) {
      stretch = []
      marks = 0
      ahead = false
      length = 0
    }
    if (line.trim()) run.push({ index, at })
    else endRun()
    if (stretches.loose) loose++
    if (nested) hide(index, at, /[^]/g, spaces)
    else {
      hide(index, at, longEnding, blockStart(line, begins))
      marks += line.match(mark)?.length ?? 0
      ahead ||= lookingAhead.test(line)
      length += line.length
      stretch.push({ index, at, begins })
      if (marks > mostMarks || ahead && length > mostAhead || length > longestStretch) hideMarks()
    }
    at += line.length + (parts[index + 1]?.length ?? 0)
  }
  endRun()
  return { flat: parts.join(""), lines: [...lines] }
}

/** Puts back what was covered in words that were read from a stretch of the text, such as code. O(n). */
export function uncovered(value: string, flat: string, text: string, start: number, end: number) {
  const places: number[] = []
  for (let index = start; index < end; index++) if (flat[index] === hidden) places.push(index)
  let next = places.length - (value.split(hidden).length - 1)
  return value.replaceAll(hidden, () => text[places[next++]] ?? "")
}

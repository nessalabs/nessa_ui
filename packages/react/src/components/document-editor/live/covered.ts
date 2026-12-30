import type { SlateEditor } from "platejs"
import { wordsIn } from "./syntax"

const deepestLine = 30
const nestedLine = new RegExp(`^(?:[ \\t]*(?:>|(?:[-+*]|\\d{1,9}[.)])(?=[ \\t]))){${deepestLine},}`)
const mark = /[*_~[\]<`]/g
/** Marks whose other end is looked for through all the words that follow. */
const lookingAhead = /[[<`]/
/** Pairing marks takes the square of how many there are in one stretch of words. */
const mostMarks = 500
/** One mark that looks ahead takes the square of how long its stretch is. */
const mostAhead = 20_000
/** So does every stretch that is cut into many small pieces, whatever cuts it. */
const longestStretch = 50_000
const cut = /[*_~[\]<`&]|\\(?!\|)/g
/** A line that is cut is shown as it is written, so its letters may go too: each word is one more piece. A heading keeps its marks. */
const everything = /[^\s|\\#]|\\(?!\|)/g
/** Each mark that may end an address is read together with all that follow it, which takes the square of how many there are. */
const longEnding = /(?:[!"'),.:;<?_~\]]|&[a-z]+;){500,}/gi
/** Words that begin so are no HTML and no definition only because of what follows, so they may not keep it once that is covered. */
const opener = /[[<]/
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

/** Covers what a pattern finds in some words, keeping every index. */
const hide = (words: string, pattern: RegExp) => words.replace(pattern, found => hidden.repeat(found.length))

interface Line {
  index: number
  at: number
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
 * What nests or goes on too far is covered whole. Of the rest only words lose their marks, where the parser says that words stand,
 * so covering can't move a block. Returns where each covered line begins. O(n).
 */
export function covered(editor: SlateEditor, text: string): { flat: string; lines: number[] } {
  const parts = text.split(/(\r\n?|\n)/)
  const lines = new Set<number>()
  const stretches = new Stretches()
  /** What to cover in the words of a line. */
  const crowded = new Map<number, Set<RegExp>>()
  let at = 0
  let stretch: Line[] = []
  let markedTo = 0
  let cutAll = false
  let marks = 0
  let ahead = false
  let length = 0
  let run: Line[] = []
  let loose = 0
  const coverLine = ({ index, at }: Line, from = 0) => {
    const line = parts[index]
    if (from === line.length) return
    lines.add(at + from)
    parts[index] = line.slice(0, from) + hide(line.slice(from), /[^]/g)
  }
  const crowd = ({ index }: Line, pattern: RegExp) => crowded.set(index, (crowded.get(index) ?? new Set()).add(pattern))
  const endRun = () => {
    if (loose > mostLoose) for (const each of run) coverLine(each)
    run = []
    loose = 0
  }
  for (let index = 0; index < parts.length; index += 2) {
    const line = parts[index]
    const spaces = /^[ \t]*/.exec(line)![0]
    const nested = nestedLine.test(line)
    if (stretches.begins(nested ? spaces + hidden : line)) {
      stretch = []
      markedTo = 0
      cutAll = false
      marks = 0
      ahead = false
      length = 0
    }
    const here = { index, at }
    if (line.trim()) run.push(here)
    else endRun()
    if (stretches.loose) loose++
    if (nested) coverLine(here, spaces.length)
    else {
      if (line.search(longEnding) >= 0) crowd(here, longEnding)
      marks += line.match(mark)?.length ?? 0
      ahead ||= lookingAhead.test(line)
      length += line.length
      if (cutAll) {
        crowd(here, cut)
      } else {
        stretch.push(here)
        if (length > longestStretch) {
          for (const each of stretch) crowd(each, cut)
          stretch = []
          markedTo = 0
          cutAll = true
        } else if (marks > mostMarks || ahead && length > mostAhead) {
          for (; markedTo < stretch.length; markedTo++) crowd(stretch[markedTo], mark)
        }
      }
    }
    at += line.length + (parts[index + 1]?.length ?? 0)
  }
  endRun()
  const touched = new Set<number>()
  if (crowded.size) {
    const words = wordsIn(editor, parts.join(""))
    let next = 0
    at = 0
    for (let index = 0; index < parts.length; index += 2) {
      const { length } = parts[index]
      while (next < words.length && words[next].end <= at) next++
      for (let each = next; crowded.has(index) && each < words.length && words[each].start < at + length; each++) {
        const from = Math.max(words[each].start - at, 0)
        const to = Math.min(words[each].end - at, length)
        const line = parts[index]
        const shown = line.slice(from, to)
        const patterns = crowded.get(index)!
        const marked = [...patterns].reduce(hide, shown)
        const flat = patterns.has(cut) ? hide(marked, everything) : marked
        if (flat === shown) continue
        lines.add(at + from)
        touched.add(words[each].start)
        parts[index] = line.slice(0, from) + flat + line.slice(to)
      }
      at += length + (parts[index + 1]?.length ?? 0)
    }
  }
  const whole = parts.join("")
  let flat = ""
  for (const start of touched) flat += whole.slice(flat.length, start) + hide(whole[start], opener)
  return { flat: flat + whole.slice(flat.length), lines: [...lines] }
}

/** Puts back what was covered in words that were read from a stretch of the text, such as code. O(n). */
export function uncovered(value: string, flat: string, text: string, start: number, end: number) {
  const places: number[] = []
  for (let index = start; index < end; index++) if (flat[index] === hidden) places.push(index)
  let next = places.length - (value.split(hidden).length - 1)
  return value.replaceAll(hidden, () => text[places[next++]] ?? "")
}

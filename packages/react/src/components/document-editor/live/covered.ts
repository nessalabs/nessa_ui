const deepestLine = 30
const nestedLine = new RegExp(`^(?:[ \\t]*(?:>|(?:[-+*]|\\d{1,9}[.)])(?=[ \\t]))){${deepestLine},}`)
const linkOrEmphasis = /[*_~[\]]/g
/** Pairing marks takes the square of how many there are in one stretch of words. */
const mostMarks = 500
const hidden = "\uFDD4"
const quotes = /^(?:(?:[ \t]*>)+[ \t]?)?/
const marker = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(?=\S)/
const definition = /^ {0,3}\[[^[\]\\]+\]:[ \t]*[^\s<>()]+(?:[ \t]+"[^"]*")?[ \t]*$/
const heading = /^ {0,3}#{1,6}[ \t]/
const ruler = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/

export const hiddenLines = new RegExp(`${hidden}+`, "g")

/** What was written where a line is covered. */
export interface HiddenLine {
  readonly at: number
  readonly text: string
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
    this.open = !rest.trim() || this.open && definition.test(rest)
    const own = this.open || this.item(rest) || heading.test(rest)
    if (own) this.table = false
    const begins = own || this.table || depth > this.deepest
    this.deepest = begins ? depth : Math.max(this.deepest, depth)
    const below = this.items.at(-1)?.content ?? 0
    const lazy = depth < this.deepest || indentOf(rest) < below || indentOf(before) < below
    this.table ||= !own && !lazy && ruler.test(rest) && rest.includes("|") && before.includes("|") && columnsOf(before) === columnsOf(rest)
    return begins
  }

  private item(line: string) {
    const found = marker.exec(line)
    if (!found) return false
    const indent = widthOf(found[1])
    const kind = found[2].slice(-1)
    const above = this.items.filter(item => item.indent <= indent).at(-1)
    if (indent > (above?.content ?? 0) + 3) return false
    const beside = this.items.find(item => item.indent === indent)
    if (/\d/.test(found[2]) && Number.parseInt(found[2]) !== 1 && beside?.kind !== kind) return false
    this.items = [...this.items.filter(item => item.indent < indent), { indent, content: indent + widthOf(found[2] + found[3]), kind }]
    return true
  }
}

/** Covers lines that would take too long to read, keeping every index. O(n). */
export function covered(text: string): { flat: string; lines: HiddenLine[] } {
  const parts = text.split(/(\r\n?|\n)/)
  const lines: HiddenLine[] = []
  const stretches = new Stretches()
  let at = 0
  let stretch: { index: number; at: number }[] = []
  let marks = 0
  const cover = (index: number, start: number) => {
    const line = parts[index]
    const lead = (nestedLine.test(line) ? /^[ \t]*/ : /^[ \t>]*/).exec(line)![0]
    if (line.length === lead.length || line.endsWith(hidden)) return
    lines.push({ at: start + lead.length, text: line.slice(lead.length) })
    parts[index] = lead + hidden.repeat(line.length - lead.length)
  }
  for (let index = 0; index < parts.length; index += 2) {
    const line = parts[index]
    if (stretches.begins(line)) {
      stretch = []
      marks = 0
    }
    const found = line.match(linkOrEmphasis)?.length ?? 0
    marks += found
    if (found) stretch.push({ index, at })
    if (nestedLine.test(line)) cover(index, at)
    else if (marks > mostMarks) for (const each of stretch) cover(each.index, each.at)
    at += line.length + (parts[index + 1]?.length ?? 0)
  }
  return { flat: parts.join(""), lines: lines.sort((left, right) => left.at - right.at) }
}

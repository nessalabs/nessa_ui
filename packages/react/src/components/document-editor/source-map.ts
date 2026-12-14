import { decodeNamedCharacterReference } from "decode-named-character-reference"
import { softened } from "./remark"

export interface SourceNode {
  type: string
  value?: string
  position?: { start: { offset?: number }; end: { offset?: number } }
  children?: SourceNode[]
}

export interface SourceSpan {
  start: number
  end: number
}

export interface SourceText {
  text: string
  at: number[]
  until: number[]
}

const textual = new Set(["text", "inlineCode", "code", "inlineMath", "math", "html"])
const multiline = new Set(["text", "html"])
const escapable = /[!-/:-@[-`{-~]/
const reference = /^&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});/

/** Lists the visible characters of parsed Markdown with the source offset each one came from. */
export function sourceText(root: SourceNode, source: string): SourceText {
  const text: string[] = []
  const at: number[] = []
  const until: number[] = []
  const whole = (shown: string, node: SourceNode) => {
    const from = node.position?.start.offset ?? 0
    const to = node.position?.end.offset ?? from
    for (const unit of shown) for (let index = 0; index < unit.length; index++) {
      text.push(unit[index])
      at.push(from)
      until.push(to)
    }
  }
  const visit = (node: SourceNode) => {
    const html = node.type === "html" && typeof node.value === "string" ? node.value : undefined
    if (html !== undefined && /^<br\s*\/?>$/i.test(html)) return whole("\n", node)
    const comment = html === undefined ? undefined : /^<!--([\s\S]*?)-->$/.exec(html)
    if (comment) return whole(`{/*${comment[1]}*/}`, node)
    if (textual.has(node.type) && typeof node.value === "string") {
      const from = node.position?.start.offset ?? 0
      const to = node.position?.end.offset ?? source.length
      const value = node.value
      let cursor = from
      for (let position = 0; position < value.length;) {
        const step = value.codePointAt(position)! > 0xffff ? 2 : 1
        if (value[position] === "\n" && !multiline.has(node.type)) { position++; continue }
        const found = locate(source, value, position, cursor, to)
        if (found === undefined) { position += step; continue }
        for (let unit = 0; unit < found.length; unit++) {
          text.push(node.type === "text" ? softened(value[position + unit]) : value[position + unit])
          at.push(found.index)
          until.push(found.next)
        }
        position += found.length
        cursor = found.next
      }
      return
    }
    if (node.type === "break" && node.position?.start.offset !== undefined) {
      text.push("\n")
      at.push(node.position.start.offset)
      until.push(node.position.end.offset ?? node.position.start.offset + 1)
      return
    }
    node.children?.forEach(visit)
  }
  visit(root)
  return { text: text.join(""), at, until }
}

/** Finds where the parsed text at a position is written, through backslash escapes and character references, and how many parsed units that source wrote. */
function locate(source: string, value: string, position: number, from: number, to: number): { index: number; next: number; length: number } | undefined {
  const char = String.fromCodePoint(value.codePointAt(position)!)
  for (let index = from; index < to; index++) {
    if (source[index] === "\\" && escapable.test(char) && source[index + 1] === char) return { index, next: index + 2, length: 1 }
    if (source[index] === "&") {
      const entity = reference.exec(source.slice(index, Math.min(to, index + 40)))
      const decoded = entity ? decodeReference(entity[0]) : undefined
      if (entity && decoded && value.startsWith(decoded, position)) return { index, next: index + entity[0].length, length: decoded.length }
    }
    if (source.startsWith(char, index)) return { index, next: index + char.length, length: char.length }
  }
  return undefined
}

/** Decodes a character reference exactly as the Markdown parser does, invalid code points becoming U+FFFD. */
function decodeReference(entity: string): string | undefined {
  const body = entity.slice(1, -1)
  if (body[0] !== "#") return decodeNamedCharacterReference(body) || undefined
  const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
  const valid = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
  return String.fromCodePoint(valid ? code : 0xfffd)
}

/** Pairs the characters two texts share, in order, so each side can find its partner. */
export function alignTexts(left: string, right: string, limit = 1024): { leftToRight: Int32Array; rightToLeft: Int32Array } {
  const leftToRight = new Int32Array(left.length).fill(-1)
  const rightToLeft = new Int32Array(right.length).fill(-1)
  const pair = (l: number, r: number) => { leftToRight[l] = r; rightToLeft[r] = l }
  let head = 0
  while (head < left.length && head < right.length && left[head] === right[head]) pair(head, head++)
  let tail = 0
  while (tail < left.length - head && tail < right.length - head && left[left.length - 1 - tail] === right[right.length - 1 - tail]) {
    pair(left.length - 1 - tail, right.length - 1 - tail)
    tail++
  }
  const a = left.slice(head, left.length - tail)
  const b = right.slice(head, right.length - tail)
  for (const [l, r] of commonPairs(a, b, limit) ?? resyncPairs(a, b, 64)) pair(head + l, head + r)
  return { leftToRight, rightToLeft }
}

/** Pairs equal stretches in order, skipping past each difference to the nearest place within the window where both texts agree again; used when the differences are too many to diff. */
function resyncPairs(a: string, b: string, window: number): [number, number][] {
  const pairs: [number, number][] = []
  const run = 4
  const agree = (x: number, y: number) => {
    for (let step = 0; step < run; step++) {
      if (x + step >= a.length || y + step >= b.length) return step > 0 && x + step >= a.length && y + step >= b.length
      if (a[x + step] !== b[y + step]) return false
    }
    return true
  }
  let x = 0
  let y = 0
  while (x < a.length && y < b.length) {
    if (a[x] === b[y]) { pairs.push([x++, y++]); continue }
    let next: [number, number] | undefined
    for (let distance = 1; distance <= 2 * window && !next; distance++) {
      for (let skipA = Math.max(0, distance - window); skipA <= Math.min(distance, window) && !next; skipA++) {
        if (agree(x + skipA, y + distance - skipA)) next = [x + skipA, y + distance - skipA]
      }
    }
    if (!next) { x++; y++; continue }
    x = next[0]
    y = next[1]
  }
  return pairs
}

/** Myers' shortest edit script, returned as the matched index pairs; gives up past the edit limit. */
function commonPairs(a: string, b: string, limit: number): [number, number][] | undefined {
  const n = a.length
  const m = b.length
  if (!n || !m) return []
  const max = Math.min(n + m, limit)
  const offset = max + 1
  const frontier = new Int32Array(2 * max + 3)
  const trace: Int32Array[] = []
  for (let d = 0; d <= max; d++) {
    trace.push(frontier.slice(offset - d - 1, offset + d + 2))
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || k !== d && frontier[offset + k - 1] < frontier[offset + k + 1] ? frontier[offset + k + 1] : frontier[offset + k - 1] + 1
      let y = x - k
      while (x < n && y < m && a[x] === b[y]) { x++; y++ }
      frontier[offset + k] = x
      if (x >= n && y >= m) return backtrack(trace, a, b, d)
    }
  }
  return undefined
}

/** Walks the recorded frontiers back from the end and keeps the diagonal moves. */
function backtrack(trace: Int32Array[], a: string, b: string, steps: number): [number, number][] {
  const pairs: [number, number][] = []
  let x = a.length
  let y = b.length
  for (let d = steps; d >= 0; d--) {
    const frontier = trace[d]
    const offset = d + 1
    const k = x - y
    const down = k === -d || k !== d && frontier[offset + k - 1] < frontier[offset + k + 1]
    const previousK = down ? k + 1 : k - 1
    const previousX = d === 0 ? 0 : frontier[offset + previousK]
    const previousY = d === 0 ? 0 : previousX - previousK
    while (x > previousX && y > previousY) pairs.push([--x, --y])
    if (d > 0) { x = previousX; y = previousY }
  }
  return pairs.reverse()
}

/** Converts a UTF-16 index in the source to its UTF-8 byte offset. */
export function byteOffset(source: string, index: number) {
  let bytes = 0
  for (let unit = 0; unit < index; unit++) {
    const code = source.charCodeAt(unit)
    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code >= 0xd800 && code <= 0xdbff && unit + 1 < index) { bytes += 4; unit++ }
    else bytes += 3
  }
  return bytes
}

/** Converts a UTF-8 byte offset in the source to its UTF-16 index, or undefined inside a character. */
export function unitIndex(source: string, bytes: number): number | undefined {
  let count = 0
  for (let unit = 0; unit <= source.length; unit++) {
    if (count === bytes) return unit
    if (count > bytes || unit === source.length) return undefined
    const code = source.charCodeAt(unit)
    if (code < 0x80) count += 1
    else if (code < 0x800) count += 2
    else if (code >= 0xd800 && code <= 0xdbff) { count += 4; unit++ }
    else count += 3
  }
  return undefined
}

/** Maps a half-open range of shown characters to the source bytes that wrote them. */
export function shownToSource(source: string, map: SourceText, shownToMap: Int32Array, start: number, end: number): SourceSpan | undefined {
  let first = -1
  let last = -1
  for (let index = Math.max(0, start); index < Math.min(end, shownToMap.length); index++) {
    const partner = shownToMap[index]
    if (partner < 0) continue
    if (first < 0) first = partner
    last = partner
  }
  if (first < 0) return undefined
  return { start: byteOffset(source, map.at[first]), end: byteOffset(source, map.until[last]) }
}

/** Maps a source byte range back to the half-open range of shown characters it wrote. */
export function sourceToShown(source: string, map: SourceText, mapToShown: Int32Array, span: SourceSpan): { start: number; end: number } | undefined {
  const from = unitIndex(source, span.start)
  const to = unitIndex(source, span.end)
  if (from === undefined || to === undefined || to <= from) return undefined
  let first = -1
  let last = -1
  map.at.forEach((offset, index) => {
    if (offset < from || offset >= to || mapToShown[index] < 0) return
    if (first < 0) first = mapToShown[index]
    last = mapToShown[index]
  })
  return first < 0 ? undefined : { start: first, end: last + 1 }
}

export interface SourcePoint {
  path: number[]
  offset: number
}

export interface SourceMapping {
  source: SourceText
  shownToSource: Int32Array
  sourceToShown: Int32Array
  indexOf(point: SourcePoint): number | undefined
  pointAt(index: number, end: boolean): SourcePoint | undefined
}

/** Pairs the editor's text leaves, in document order, with the Markdown that wrote them. */
export function sourceMapping(leaves: readonly { path: number[]; text: string }[], root: SourceNode, markdown: string): SourceMapping {
  const starts = new Map<string, number>()
  const placed: { path: number[]; start: number; length: number }[] = []
  let shown = ""
  for (const leaf of leaves) {
    starts.set(leaf.path.join(","), shown.length)
    placed.push({ path: leaf.path, start: shown.length, length: leaf.text.length })
    shown += leaf.text
  }
  const source = sourceText(root, markdown)
  const { leftToRight, rightToLeft } = alignTexts(shown, source.text)
  return {
    source, shownToSource: leftToRight, sourceToShown: rightToLeft,
    indexOf: point => {
      const start = starts.get(point.path.join(","))
      return start === undefined ? undefined : start + point.offset
    },
    pointAt: (index, end) => {
      let leaf = placed[0]
      for (const next of placed) if (end ? next.start < index : next.start <= index) leaf = next
      return leaf && { path: leaf.path, offset: Math.min(leaf.length, Math.max(0, index - leaf.start)) }
    },
  }
}

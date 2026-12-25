import type { Node as ProseMirrorNode, Schema } from "@tiptap/pm/model"

/** The schema name of a chip: one inline leaf that stands for its text. */
export const chipNodeName = "composerChip"

/** The document's node for one chip. */
export const chipNode = (schema: Schema, chip: unknown) => schema.nodes[chipNodeName].create({ chip })

const isChip = (node: ProseMirrorNode | null | undefined) =>
  node?.type.name === chipNodeName

/**
 * Positions beside a chip with no text on either side: a line that starts or
 * ends with a chip, and the seam between two chips. An engine measures a caret
 * from text, so without some here it borrows a height or a place from the chip.
 */
export function bareChipEdges(doc: ProseMirrorNode): number[] {
  const edges: number[] = []
  doc.descendants((block, pos) => {
    if (!block.isTextblock) return
    let before: ProseMirrorNode | null = null
    block.forEach((node, offset) => {
      if ((isChip(node) && !before?.isText) || (isChip(before) && !node.isText)) {
        edges.push(pos + 1 + offset)
      }
      before = node
    })
    if (isChip(before)) edges.push(pos + 1 + block.content.size)
    return false
  })
  return edges
}

/**
 * Where a caret lands when it steps over the chip next to it, or null when the
 * step is over ordinary text. By word, the spaces before the chip go with it.
 */
export function acrossChip(
  doc: ProseMirrorNode,
  from: number,
  direction: -1 | 1,
  byWord = false,
): number | null {
  const $from = doc.resolve(from)
  if (!$from.parent.isTextblock) return null
  let pos = from
  let next = direction < 0 ? $from.nodeBefore : $from.nodeAfter
  while (byWord && next?.isText) {
    const text = next.text ?? ""
    if (text.trim() !== "") return null
    pos += direction * text.length
    const $pos = doc.resolve(pos)
    next = direction < 0 ? $pos.nodeBefore : $pos.nodeAfter
  }
  return isChip(next) ? pos + direction : null
}

const opening = new Set("([\"'")
const closing = new Set(".,;:!?)]\"'")

/** One part of a run of text: words to keep, or a word a chip stands for. */
export type RecognizedText<Chip> = { text: string; chip?: Chip }

/**
 * Splits text at the words `recognize` answers for. A word is what stands
 * between spaces; punctuation around it stays text, so a link at the end of a
 * sentence is still that link. `opens` says nothing but space comes before the
 * text in the message, so its first word is the one a command may stand in.
 */
export function recognizeWords<Chip>(
  text: string,
  recognize: (word: string, first: boolean) => Chip | null | undefined,
  opens = false,
): RecognizedText<Chip>[] {
  const parts: RecognizedText<Chip>[] = []
  let kept = ""
  let first = opens
  for (const word of text.split(/(\s+)/)) {
    let start = 0
    let end = word.length
    while (start < end && opening.has(word[start]!)) start++
    while (end > start && closing.has(word[end - 1]!)) end--
    const [open, inner, close] = [word.slice(0, start), word.slice(start, end), word.slice(end)]
    const whole = word.trim() ? recognize(word, first) : null
    const chip = whole ?? (inner && inner !== word ? recognize(inner, first && open === "") : null)
    if (word.trim()) first = false
    if (!chip) {
      kept += word
      continue
    }
    if (!whole) kept += open
    if (kept) parts.push({ text: kept })
    parts.push({ text: whole ? word : inner, chip })
    kept = whole ? "" : close
  }
  if (kept) parts.push({ text: kept })
  return parts
}

const letter = /[\p{L}\p{N}]/u

/** Whether a mark in this text could open formatting and a later one close it. */
function formats(text: string, mark: string): boolean {
  let open = false
  for (let at = text.indexOf(mark); at >= 0; at = text.indexOf(mark, at + 1)) {
    const before = text[at - 1] ?? ""
    const after = text[at + 1] ?? ""
    if (mark === "_" && letter.test(before) && letter.test(after)) continue
    // A run's edge may sit against formatted text, which can close it as well as a letter does.
    if (open && (mark === "`" || !/\s/.test(before))) return true
    if (mark === "`" || !/^\s/.test(after)) open = true
  }
  return false
}

const punctuation = /[!-/:-@[-`{-~]/

/** What Markdown could read formatting from across one block, whose text a chip or a mark may split into runs. */
export interface BlockMarks {
  /** Characters that some pair in the block could turn into formatting. */
  paired: ReadonlySet<string>
  /** Whether square brackets in the block could read as a link or the address of one. */
  bracketed: boolean
}

/** Reads a whole block, with one character for each chip in it. `used` are the characters its own formatting is written with. */
export function blockMarks(text: string, used: Iterable<string> = []): BlockMarks {
  return {
    paired: new Set([...[..."*_~`"].filter((mark) => formats(text, mark)), ...used]),
    bracketed: text.split("]").some((part, at, parts) => part.includes("[") && /^[([:]/.test(parts[at + 1] ?? "")),
  }
}

/**
 * Text as a Markdown draft holds it: what was typed, with a backslash only
 * where Markdown would otherwise read formatting into it. `snake_case`,
 * `a < b` and `C:\src` reach the reader as written.
 */
export function markdownLiteral(text: string, { paired, bracketed }: BlockMarks = blockMarks(text)): string {
  return text.replace(/[\\`*_[\]~&<]/g, (char, at: number) => {
    const before = text[at - 1] ?? ""
    const after = text[at + 1] ?? ""
    const escaped = `\\${char}`
    switch (char) {
      case "\\":
        return punctuation.test(after) || after === "\n" || after === "" ? escaped : char
      case "&":
        return /^&(#\d+|#x[\da-f]+|\w+);/i.test(text.slice(at)) ? "&amp;" : char
      case "<":
        // The two tags the serializer writes itself, when bold and italic overlap.
        return /^<\/?(?:em|strong)>/i.test(text.slice(at, at + 10)) ? escaped : char
      case "[":
      case "]":
        return bracketed ? escaped : char
      default:
        if (/^\s/.test(before) && /^\s/.test(after) && char !== "`") return char
        return paired.has(char) && !(char === "_" && letter.test(before) && letter.test(after)) ? escaped : char
    }
  })
}

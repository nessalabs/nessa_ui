import { TextApi, type Descendant, type SlateEditor, type TElement } from "platejs"

/** Scripts written without spaces, in which a space without width tells where a line may break. */
const unspaced = String.raw`[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}\p{Script=Javanese}\p{Script=Balinese}]`
const unspacedBefore = new RegExp(String.raw`${unspaced}\p{M}*$`, "u")
const unspacedAfter = new RegExp(String.raw`^${unspaced}`, "u")
const inlineTagSticky = /<\/?(?:a|abbr|b|bdi|bdo|cite|del|em|font|i|ins|kbd|mark|q|s|samp|small|span|strong|sub|sup|u|var)\b[^>]*>/iy
const codeTag = /<(\/?)(?:code|pre)\b[^>]*>/gi
const singleInlineTag = /^<\/?(?:a|abbr|b|bdi|bdo|cite|del|em|font|i|ins|kbd|mark|q|s|samp|small|span|strong|sub|sup|u|var)\b[^>]*>$/i

/** Advances backward past inline formatting tags immediately before `offset` in `text`. O(tag length). */
function indexBeforeInlineTags(text: string, offset: number): number {
  let end = offset
  while (end > 0 && text[end - 1] === ">") {
    const start = text.lastIndexOf("<", end - 1)
    if (start < 0 || !singleInlineTag.test(text.slice(start, end))) break
    end = start
  }
  return end
}

/** Advances forward past inline formatting tags immediately at `offset` in `text`. O(tag length). */
function indexAfterInlineTags(text: string, offset: number): number {
  let start = offset
  while (start < text.length && text[start] === "<") {
    inlineTagSticky.lastIndex = start
    const match = inlineTagSticky.exec(text)
    if (!match) break
    start = inlineTagSticky.lastIndex
  }
  return start
}

/** Records whether each U+200B in a Slate fragment sits inside a code block, code line, or inline code leaf. */
export function codeZeroWidthFlags(nodes: readonly Descendant[], inCode = false): boolean[] {
  const flags: boolean[] = []
  for (const node of nodes) {
    if (TextApi.isText(node)) {
      const isCode = inCode || Boolean(node.code)
      for (let i = 0; i < node.text.length; i++) {
        if (node.text[i] === "\u200B") flags.push(isCode)
      }
      continue
    }
    const element = node as TElement
    const nextInCode = inCode || element.type === "code_block" || element.type === "code_line"
    flags.push(...codeZeroWidthFlags(element.children as Descendant[], nextInCode))
  }
  return flags
}

export interface CopiedTextOptions {
  /** Parse HTML code/pre and inline formatting tags. Defaults to true when omitted for direct HTML callers; false for plain text. */
  readonly html?: boolean
  /** Per-occurrence flags marking U+200B characters that originated in code leaves/blocks. */
  readonly preserveCodeFlags?: readonly boolean[]
}

/**
 * Returns text for another app. A live document writes a space without width where Markdown needs one
 * between a mark and a letter, and it means nothing elsewhere. One inside code or between letters of a
 * script without spaces (including across inline formatting tags in HTML) stays, because a person put it there.
 */
export function copiedText(text: string, options: CopiedTextOptions = {}): string {
  if (!text.includes("\u200B")) return text
  const parseHtml = options.html ?? true
  const preserveCodeFlags = options.preserveCodeFlags

  // Track <code>/<pre> nesting in HTML mode so U+200B written inside code is preserved.
  const codeSpans: Array<[number, number]> = []
  if (parseHtml) {
    let depth = 0
    let spanStart = 0
    codeTag.lastIndex = 0
    for (const match of text.matchAll(codeTag)) {
      const closing = match[1] === "/"
      if (!closing) {
        if (depth === 0) spanStart = match.index
        depth++
      } else if (depth > 0) {
        depth--
        if (depth === 0) codeSpans.push([spanStart, match.index + match[0].length])
      }
    }
    if (depth > 0) codeSpans.push([spanStart, text.length])
  }

  let codeSpanIndex = 0
  const inCodeSpan = (index: number) => {
    while (codeSpanIndex < codeSpans.length && codeSpans[codeSpanIndex]![1] <= index) {
      codeSpanIndex++
    }
    const span = codeSpans[codeSpanIndex]
    return span !== undefined && index >= span[0] && index < span[1]
  }
  const useFlags =
    preserveCodeFlags !== undefined &&
    preserveCodeFlags.length === (text.match(/\u200B/g)?.length ?? 0)

  let occurrence = 0
  return text.replaceAll("\u200B", (_match, offset: number) => {
    const index = occurrence++
    if (useFlags && preserveCodeFlags[index]) return "\u200B"
    if (parseHtml && inCodeSpan(offset)) return "\u200B"
    const beforeEnd = parseHtml ? indexBeforeInlineTags(text, offset) : offset
    const afterStart = parseHtml ? indexAfterInlineTags(text, offset + 1) : offset + 1
    // Only inspect a small local window around the boundary so each U+200B stays O(1).
    const beforeWindow = text.slice(Math.max(0, beforeEnd - 16), beforeEnd)
    const afterWindow = text.slice(afterStart, afterStart + 4)
    return unspacedBefore.test(beforeWindow) && unspacedAfter.test(afterWindow) ? "\u200B" : ""
  })
}

/** Keeps such spaces out of what is copied, cut or dragged to other apps. The editor's own format still has them. */
export function copyCleanly({
  editor,
  tf: { setFragmentData },
}: {
  editor?: Pick<SlateEditor, "selection" | "api">
  tf: Pick<SlateEditor["tf"], "setFragmentData">
}) {
  return {
    transforms: {
      setFragmentData(data: DataTransfer, origin?: "copy" | "cut" | "drag") {
        setFragmentData(data, origin)
        const codeFlags = editor?.selection ? codeZeroWidthFlags(editor.api.fragment()) : undefined
        for (const type of ["text/plain", "text/html", "text/csv", "text/tsv"]) {
          const text = data.getData(type)
          const copied = copiedText(text, {
            html: type === "text/html",
            preserveCodeFlags: type === "text/plain" ? codeFlags : undefined,
          })
          if (copied !== text) data.setData(type, copied)
        }
      },
    },
  }
}

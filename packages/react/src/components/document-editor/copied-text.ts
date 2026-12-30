import { TextApi, type Descendant, type SlateEditor, type TElement } from "platejs"

/** Scripts written without spaces, in which a space without width tells where a line may break. */
const unspaced = String.raw`[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}\p{Script=Javanese}\p{Script=Balinese}]`
const unspacedBefore = new RegExp(String.raw`${unspaced}\p{M}*$`, "u")
const unspacedAfter = new RegExp(String.raw`^${unspaced}`, "u")
const inlineTag = /<\/?(?:a|abbr|b|bdi|bdo|cite|del|em|font|i|ins|kbd|mark|q|s|samp|small|span|strong|sub|sup|u|var)\b[^>]*>/gi
const codeTag = /<(\/?)(?:code|pre)\b[^>]*>/gi

/** Strips inline formatting tags from the edge of a string when checking adjacent scripts in HTML. */
function stripTrailingInlineTags(text: string): string {
  let end = text.length
  while (end > 0) {
    let matched = false
    inlineTag.lastIndex = 0
    for (const match of text.slice(0, end).matchAll(inlineTag)) {
      if (match.index + match[0].length === end) {
        end = match.index
        matched = true
        break
      }
    }
    if (!matched) break
  }
  return text.slice(0, end)
}

function stripLeadingInlineTags(text: string): string {
  let start = 0
  while (start < text.length) {
    inlineTag.lastIndex = start
    const match = inlineTag.exec(text)
    if (!match || match.index !== start) break
    start = match.index + match[0].length
  }
  return text.slice(start)
}

/** Records whether each U+200B in a Slate fragment sits inside a code block or inline code leaf. */
function codeZeroWidthFlags(nodes: readonly Descendant[], inCode = false): boolean[] {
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
    const nextInCode = inCode || element.type === "code_block"
    flags.push(...codeZeroWidthFlags(element.children as Descendant[], nextInCode))
  }
  return flags
}

/**
 * Returns text for another app. A live document writes a space without width where Markdown needs one
 * between a mark and a letter, and it means nothing elsewhere. One inside code or between letters of a
 * script without spaces (even across inline formatting tags) stays, because a person put it there.
 */
export function copiedText(text: string, preserveCodeFlags?: readonly boolean[]): string {
  if (!text.includes("\u200B")) return text
  // Track <code>/<pre> nesting in HTML so U+200B written inside code is preserved.
  const codeSpans: Array<[number, number]> = []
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

  const inCodeSpan = (index: number) => codeSpans.some(([start, end]) => index >= start && index < end)
  const useFlags =
    preserveCodeFlags !== undefined &&
    preserveCodeFlags.length === (text.match(/\u200B/g)?.length ?? 0)

  let occurrence = 0
  return text.replaceAll("\u200B", (_match, offset: number) => {
    const index = occurrence++
    if (useFlags && preserveCodeFlags[index]) return "\u200B"
    if (inCodeSpan(offset)) return "\u200B"
    const before = stripTrailingInlineTags(text.slice(0, offset))
    const after = stripLeadingInlineTags(text.slice(offset + 1))
    return unspacedBefore.test(before) && unspacedAfter.test(after) ? "\u200B" : ""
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
          const copied = copiedText(text, type === "text/plain" ? codeFlags : undefined)
          if (copied !== text) data.setData(type, copied)
        }
      },
    },
  }
}

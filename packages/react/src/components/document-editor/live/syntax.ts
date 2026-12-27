import { markdownToAstProcessor } from "@platejs/markdown"
import type { SlateEditor } from "platejs"
import remarkGfm from "remark-gfm"

export interface MarkdownNode {
  type: string
  value?: string
  children?: MarkdownNode[]
  position?: { start: { offset?: number }; end: { offset?: number } }
  [key: string]: unknown
}

interface FromMarkdown { transforms?: unknown[] }
interface ParserData { micromarkExtensions?: object[]; fromMarkdownExtensions?: (FromMarkdown | FromMarkdown[])[] }

/** Leaves footnotes, and addresses written so they are no link, as text. */
function remarkAsWritten(this: { data(): object }) {
  const data = this.data() as ParserData
  data.fromMarkdownExtensions = data.fromMarkdownExtensions?.flat().map(extension => ({ ...extension, transforms: [] }))
  data.micromarkExtensions = [
    ...data.micromarkExtensions ?? [],
    { disable: { null: ["gfmFootnoteDefinition", "gfmFootnoteCall", "gfmPotentialFootnoteCall"] } },
  ]
}

/** The Markdown syntax of a live document. */
export const livePlugins = [[remarkGfm, { tablePipeAlign: false }], remarkAsWritten] as never

/** Everything that Markdown reads inside words. */
const insideWords = [
  "attention", "autolink", "characterEscape", "characterReference", "codeText", "hardBreakEscape", "htmlText", "labelEnd", "labelStartImage", "labelStartLink",
  "strikethrough", "emailAutolink", "protocolAutolink", "wwwAutolink",
]

interface Effects {
  enter(type: string): void
  exit(type: string): void
  consume(code: number): void
}
type State = (code: number | null) => State | undefined

/**
 * Takes the words of a line in one piece. The parser cuts words wherever a mark may begin, also one that is turned off,
 * and joining the pieces of many lines takes the square of how many there are.
 */
const wholeLine = {
  name: "wholeLine",
  tokenize(effects: Effects, ok: State): State {
    const words: State = code => {
      if (code === null || code < -2) {
        effects.exit("wholeLine")
        return ok(code)
      }
      effects.consume(code)
      return words
    }
    return code => {
      effects.enter("wholeLine")
      return words(code)
    }
  },
}

function remarkBlocksOnly(this: { data(): object }) {
  const data = this.data() as ParserData
  data.micromarkExtensions = [...data.micromarkExtensions ?? [], { disable: { null: insideWords }, text: { null: wholeLine } }]
}

const holdingWords = ["paragraph", "heading", "tableCell"]

/** Where the words of a document stand, in order: what is no code, no HTML and no definition. The parser says so itself. O(n). */
export function wordsIn(editor: SlateEditor, text: string): { start: number; end: number }[] {
  const tree = markdownToAstProcessor(editor, text, { remarkPlugins: [...livePlugins as [], remarkBlocksOnly] as never }) as unknown as MarkdownNode
  const words: { start: number; end: number }[] = []
  const rest = [tree]
  for (let node = rest.pop(); node; node = rest.pop()) {
    if (holdingWords.includes(node.type)) words.push({ start: node.position?.start.offset ?? 0, end: node.position?.end.offset ?? 0 })
    else for (const child of [...node.children ?? []].reverse()) rest.push(child)
  }
  return words
}

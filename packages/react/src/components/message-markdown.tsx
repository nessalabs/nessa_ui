"use client"

import * as React from "react"
import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"

import { cn } from "@/lib/utils"
import { CodeBlock, CopyButton } from "./code-block"
import { Favicon } from "./favicon"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableShell,
} from "./table"
// Optional renderers load only when their corresponding node is present.
const MathBlock = React.lazy(() =>
  import("./math-block").then((module) => ({ default: module.MathBlock })),
)
const MermaidDiagram = React.lazy(() =>
  import("./mermaid-diagram").then((module) => ({ default: module.MermaidDiagram })),
)

export interface MessageMarkdownProps
  extends Omit<React.ComponentProps<"div">, "children"> {
  /** The markdown source, typically an assistant reply. */
  children: string
  /** Per-element renderer overrides forwarded to react-markdown. */
  components?: Components
  /** Additional Markdown AST transforms, applied after GFM and math parsing. */
  remarkPlugins?: React.ComponentProps<typeof ReactMarkdown>["remarkPlugins"]
  /**
   * While true, newly arrived prose fades in with the same animation
   * MessageStreamText uses, so streamed markdown and streamed plain text
   * feel identical. Code, math, and diagram content is never animated. Flip
   * it off when the reply completes and the animation wrappers disappear,
   * leaving plain DOM.
   */
  streaming?: boolean
}

interface FadeHastNode {
  type: string
  tagName?: string
  value?: string
  children?: FadeHastNode[]
  properties?: Record<string, unknown>
}

/** Content whose internal text must never be split into animation spans. */
const fadeSkipTags = new Set(["code", "pre", "svg", "math", "style", "script"])

/**
 * The same mount-fade MessageStreamText applies per character, at word
 * granularity so long documents stay light: each newly mounted span starts
 * transparent and fades in, and the trailing word keeps filling inside its
 * still-fading span as characters arrive.
 */
const fadeSpanClass =
  "opacity-100 transition-opacity duration-1000 ease-out starting:opacity-0 motion-reduce:transition-none"

/**
 * Rehype plugin that wraps prose text in per-word spans which fade in on
 * mount. React reconciles the growing tree by position, so appended words
 * animate while text already on screen stays untouched; when the streaming
 * tail reparses into a new structure (a word gaining emphasis, a line
 * becoming a list item), that subtree remounts and re-fades once — the same
 * behavior as any mount-animation renderer. Whitespace-only text nodes stay
 * unwrapped: tables in particular are padded with newline nodes between rows
 * and cells, and wrapping those would inject spans directly inside <tr>.
 */
function rehypeStreamFade() {
  const splitTextNodes = (node: FadeHastNode) => {
    if (node.type === "element" && fadeSkipTags.has(node.tagName ?? "")) return
    if (node.children === undefined) return
    const next: FadeHastNode[] = []
    for (const child of node.children) {
      if (
        child.type === "text" &&
        typeof child.value === "string" &&
        child.value.trim() !== ""
      ) {
        const tokens = child.value.match(/\S+\s*|\s+/g) ?? []
        for (const token of tokens) {
          if (token.trim() === "") {
            next.push({ type: "text", value: token })
          } else {
            next.push({
              type: "element",
              tagName: "span",
              properties: { className: fadeSpanClass },
              children: [{ type: "text", value: token }],
            })
          }
        }
      } else {
        splitTextNodes(child)
        next.push(child)
      }
    }
    node.children = next
  }
  return splitTextNodes
}

const streamingRehypePlugins = [rehypeStreamFade]
const staticRehypePlugins: never[] = []

/** Pulls the source text and language out of a fenced code block's <code>. */
function extractFencedCode(
  node: React.ReactNode,
): { code: string; language: string | undefined; isMath: boolean } | null {
  if (!React.isValidElement(node)) return null
  const { className, children } = node.props as {
    className?: string
    children?: React.ReactNode
  }
  if (typeof children !== "string") return null
  const language = /language-(\S+)/.exec(className ?? "")?.[1]
  return {
    code: children.replace(/\n$/, ""),
    language,
    isMath: (className ?? "").includes("math-display"),
  }
}

/**
 * Carries the current markdown source to renderers that need to slice it —
 * the table copy control — without recreating renderer functions per render.
 */
const MarkdownSourceContext = React.createContext("")

/**
 * Whether the surrounding reply is still streaming — MermaidDiagram uses it
 * to keep its generating placeholder up while a fence is still open.
 */
const MarkdownStreamingContext = React.createContext(false)

type MarkdownPosition = {
  position?: { start: { offset?: number }; end: { offset?: number } }
}

type PreProps = React.ComponentProps<"pre"> & { node?: MarkdownPosition }

/**
 * The delimiter run that opened a fenced block. A `code` node's position
 * starts at the delimiter itself — container prefixes (blockquote markers,
 * list markers, indentation) fall outside the slice — so the opener is
 * always at the head of the raw text.
 */
const fenceOpenerPattern = /^(`{3,}|~{3,})/

/**
 * Whether a fenced block's raw markdown is still missing its closing
 * fence, which is how a streaming ```mermaid fence says more source is
 * coming. CommonMark requires the closer to repeat the opener's delimiter
 * at least as many times, and both halves matter: a shorter run, or the
 * other delimiter, is diagram content rather than the end of the block —
 * without the length check a ````-fenced diagram ends at its first ```
 * line. Continuation lines keep their container prefix, and a fence nested
 * two lists deep carries more indentation than CommonMark's three-space
 * limit from that prefix alone, so leading markers and whitespace are
 * matched loosely instead of bounded. Both line terminators are accepted
 * so a CR-only stream cannot pin the diagram open.
 */
function isFenceOpen(raw: string) {
  const opener = fenceOpenerPattern.exec(raw)?.[1]
  // Unreachable for a real fenced node; treating it as closed keeps an
  // unexpected shape from stranding the diagram in its placeholder.
  if (opener === undefined) return false
  const closer = new RegExp(
    `[\\r\\n][\\t >]*${opener[0]}{${opener.length},}$`,
  )
  return !closer.test(raw)
}

/**
 * Routes fenced code to the specialized surfaces: MathBlock for `$$…$$`
 * math, MermaidDiagram for ```mermaid fences (sequence diagrams included),
 * CodeBlock for everything else. Defined at module scope so its identity is
 * stable across renders — while a reply streams, the block components update
 * in place instead of remounting on every chunk, which would flicker between
 * source text and rendered output.
 */
function MarkdownPre({ node, children, ...rest }: PreProps) {
  const source = React.useContext(MarkdownSourceContext)
  const replyStreaming = React.useContext(MarkdownStreamingContext)
  const fenced = extractFencedCode(children)
  if (fenced === null) return <pre {...rest}>{children}</pre>
  if (fenced.isMath) return (
    <React.Suspense
      fallback={
        <pre className="my-3 min-h-12 overflow-x-auto py-2 text-center font-mono text-muted-foreground">
          {fenced.code}
        </pre>
      }
    >
      <MathBlock tex={fenced.code} className="my-3" />
    </React.Suspense>
  )
  if (fenced.language === "mermaid") {
    // While the reply streams, an unclosed fence at the tail parses as a
    // code block running to the end of the source, so "does the block's raw
    // slice end with a closing fence?" tells whether the diagram source is
    // complete. An open fence keeps the diagram's generating placeholder up
    // rather than revealing a half-streamed diagram that reflows on every
    // chunk.
    const start = node?.position?.start.offset
    const end = node?.position?.end.offset
    const raw =
      start !== undefined && end !== undefined
        ? source.slice(start, end).trimEnd()
        : null
    const fenceOpen = replyStreaming && raw !== null && isFenceOpen(raw)
    return (
      <React.Suspense
        fallback={
          <pre className="my-3 min-h-40 overflow-hidden rounded-lg border border-hairline bg-card/50 p-4 font-mono text-muted-foreground">
            {fenced.code}
          </pre>
        }
      >
        <MermaidDiagram chart={fenced.code} streaming={fenceOpen} className="my-3" />
      </React.Suspense>
    )
  }
  return (
    <CodeBlock code={fenced.code} language={fenced.language} className="my-3" />
  )
}

type CodeProps = React.ComponentProps<"code"> & { node?: unknown }

function MarkdownCode({ node: _node, className, children, ...rest }: CodeProps) {
  if ((className ?? "").includes("math-inline") && typeof children === "string") {
    return (
      <React.Suspense fallback={<code>{children}</code>}>
        <MathBlock inline tex={children} />
      </React.Suspense>
    )
  }
  return (
    <code className={className} {...rest}>
      {children}
    </code>
  )
}

type MarkdownNode = {
  position?: { start: { offset?: number }; end: { offset?: number } }
  children?: MarkdownNode[]
  type?: string
  tagName?: string
  value?: string
}
type TableProps = React.ComponentProps<"table"> & { node?: MarkdownNode }

/** The text of a parsed node, its descendants' text joined. */
function nodeText(node: MarkdownNode): string {
  if (node.type === "text") return node.value ?? ""
  return (node.children ?? []).map(nodeText).join("")
}

/**
 * A name for a scrolling table, from its column names: "Table: Film, Venue,
 * Date". A transcript can hold many tables, and landmarks that all share one
 * name cannot be told apart.
 */
function tableLabel(node: MarkdownNode | undefined) {
  const names: string[] = []
  const visit = (each: MarkdownNode) => {
    if (each.tagName === "th") names.push(nodeText(each).trim())
    else if (each.tagName !== "tbody") each.children?.forEach(visit)
  }
  if (node) visit(node)
  const named = names.filter(Boolean)
  return named.length ? `Table: ${named.join(", ")}` : "Table"
}

/**
 * A Markdown table, drawn as the kit's `Table` on a quiet panel: a faint
 * surface lit along its top edge, a header band of smaller medium-weight
 * column names, the first column a step stronger, and hairlines between rows
 * and between columns kept fainter than the panel's own edge so the grid
 * reads as structure, not as a spreadsheet. Its text is sized from the
 * reply's (`em`), a step below the prose, so a table never reads as small
 * print beside the paragraph above it. The panel
 * hugs a small table and takes the full width for a large one; a table whose
 * columns cannot fit even at their narrowest scrolls sideways inside its own
 * panel, fading the side with columns past it, rather than pushing the reply
 * wider. The copy control sits inside the panel, at the end of its header
 * band, and copies the table's Markdown source. The last column keeps room
 * for it, so it covers no text in a table that fits. A table that scrolls
 * sideways cuts a column at the panel's edge; there the control's solid
 * ground covers part of that name while it shows, until the table is
 * scrolled to its end.
 */
function MarkdownTable({ node, children, className, ...rest }: TableProps) {
  const source = React.useContext(MarkdownSourceContext)
  const start = node?.position?.start.offset
  const end = node?.position?.end.offset
  const markdown =
    start !== undefined && end !== undefined ? source.slice(start, end) : null
  return (
    <MarkdownTableFrame
      label={tableLabel(node)}
      markdown={markdown}
      className={className}
      {...rest}
    >
      {children}
    </MarkdownTableFrame>
  )
}

/**
 * The table panel itself, shared with ReplyMarkdown: `label` names the
 * scrolling region and `markdown`, when known, is what the copy control
 * copies.
 */
function MarkdownTableFrame({
  label,
  markdown,
  children,
  className,
  dir,
  ...rest
}: React.ComponentProps<"table"> & { label: string; markdown: string | null }) {
  return (
    <div
      data-slot="markdown-table"
      dir={dir}
      className={cn(
        "group/copy relative my-4 w-fit min-w-0 max-w-full",
      )}
    >
      <TableShell className="border-hairline bg-foreground/[0.018] text-inherit shadow-[inset_0_1px_0_color-mix(in_oklab,var(--foreground)_5%,transparent)]">
        <Table
          containerLabel={label}
          edgeFade
          className={cn(
            // A step below the reply's own size, whatever size the host
            // gives it, rather than the kit's fixed small UI text.
            "text-[0.875em] leading-[1.6] tabular-nums",
            // A hairline between columns, on the side each cell starts, so
            // the rules sit between columns in either text direction. Fainter
            // than the rules between rows: rows are what the eye follows.
            "[&_tr>*+*]:border-s [&_tr>*+*]:border-hairline/50",
            // The first column names the row, so it reads a step stronger.
            "[&_td:first-child]:font-medium",
            // The copy control sits in the header band, so the last column
            // ends short of it and it covers no name in a table that fits.
            markdown !== null && "[&_tr>*:last-child]:pe-10",
            className,
          )}
          {...rest}
        >
          {children}
        </Table>
      </TableShell>
      {markdown === null ? null : (
        <CopyButton
          text={markdown}
          label="Copy table"
          className="top-2 size-6 [&:dir(rtl)]:left-2 [&:dir(rtl)]:right-auto bg-background [&_svg]:size-3"
        />
      )}
    </div>
  )
}

/** The header band: a faint wash under the column names, no hover. */
function MarkdownTableHeader({
  node: _node,
  className,
  ...rest
}: React.ComponentProps<"thead"> & { node?: unknown }) {
  return (
    <TableHeader
      className={cn("bg-foreground/[0.035]", className)}
      {...rest}
    />
  )
}

function MarkdownTableBody({
  node: _node,
  ...rest
}: React.ComponentProps<"tbody"> & { node?: unknown }) {
  return <TableBody {...rest} />
}

/** A row reads as text, so it carries a rule but no hover wash. */
function MarkdownTableRow({
  node: _node,
  className,
  ...rest
}: React.ComponentProps<"tr"> & { node?: unknown }) {
  return (
    <TableRow
      className={cn("border-hairline hover:bg-transparent", className)}
      {...rest}
    />
  )
}

/**
 * A column name stays on one line, so a column is never narrower than its
 * name. It is set smaller than the cells and in a medium weight, muted, so
 * the names label the columns without competing with what is in them. A name
 * written as code (`userId`) keeps its own case. An
 * alignment the Markdown sets (`:---:`, `---:`) arrives as an inline
 * `text-align` and wins over the kit's left default.
 */
function MarkdownTableHead({
  node: _node,
  className,
  ...rest
}: React.ComponentProps<"th"> & { node?: unknown }) {
  return (
    <TableHead
      className={cn(
        "h-10 px-3.5 text-[0.85em] leading-[1.4] font-medium uppercase tracking-[0.06em] text-muted-foreground [&_code]:normal-case [&_code]:tracking-normal",
        className,
      )}
      {...rest}
    />
  )
}

/**
 * Cell text wraps between words and never inside one. The cell sets its own
 * `overflow-wrap` because a host column often sets `anywhere` so a long
 * address cannot widen the pane, and `anywhere` lets a table column shrink to
 * one character: every column would fall to a sliver and its words would
 * split letter by letter. `break-word` still breaks a run too long for any
 * width, but only once it would overflow, so the table's narrowest width
 * keeps every word whole and a table that cannot fit scrolls instead.
 *
 * A cell is also never narrower than about ten characters, so a table with
 * many columns scrolls rather than stacking a date or a name one word per
 * line.
 */
function MarkdownTableCell({
  node: _node,
  className,
  ...rest
}: React.ComponentProps<"td"> & { node?: unknown }) {
  return (
    <TableCell
      className={cn(
        "min-w-[8em] px-3.5 py-3 whitespace-normal align-top [overflow-wrap:break-word] [text-wrap:pretty]",
        className,
      )}
      {...rest}
    />
  )
}

type LinkProps = React.ComponentProps<"a"> & { node?: unknown }

/**
 * A link, led by its site's icon where it goes to a public web page, so a
 * reply's sources read at a glance. A link with no icon to show stays plain
 * text. While the reply streams no icon is asked for: an address still
 * arriving (`https://github.c`) is already a link, and would ask a host the
 * reply never named.
 */
function MarkdownLink({ node: _node, ...rest }: LinkProps) {
  const streaming = React.useContext(MarkdownStreamingContext)
  return <MarkdownSiteLink streaming={streaming} {...rest} />
}

/** The link itself, shared with ReplyMarkdown. */
function MarkdownSiteLink({
  href,
  streaming,
  children,
  ...rest
}: React.ComponentProps<"a"> & { streaming: boolean }) {
  return (
    <a href={href} {...rest}>
      {href && !streaming ? (
        <Favicon href={href} className="mr-[0.3em] align-[-0.125em]" />
      ) : null}
      {children}
    </a>
  )
}

/**
 * The prose styles every Markdown renderer here shares — headings, lists,
 * inline code, quotes, links, rules — so MessageMarkdown and ReplyMarkdown
 * set the same text the same way.
 */
const markdownProseClassName = cn(
  // whitespace-normal guards against inheriting pre-wrap from a
  // MessageBubble, which would render the newlines between markdown
  // blocks as extra blank lines on top of the block margins.
  "min-w-0 max-w-full whitespace-normal nessa-text-4 leading-6 text-foreground [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
  "[&_p]:my-3",
  "[&_h1]:mb-3 [&_h1]:mt-5 [&_h1]:text-[1.428571em] [&_h1]:leading-[1.4] [&_h1]:font-semibold [&_h2]:mb-3 [&_h2]:mt-5 [&_h2]:text-[1.285714em] [&_h2]:leading-[1.555556] [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:mt-4 [&_h3]:text-[1.142857em] [&_h3]:leading-[1.5] [&_h3]:font-semibold [&_h4]:mb-2 [&_h4]:mt-4 [&_h4]:font-semibold",
  "[&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_li]:pl-1",
  // The :not guards keep inline-code and fallback <pre> styling away
  // from the DOM rendered by the code, math, and diagram surfaces.
  "[&_code:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:rounded-md [&_code:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:bg-muted [&_code:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:px-1.5 [&_code:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:py-0.5 [&_code:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:font-mono [&_code:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:text-[0.8125em]",
  "[&_pre:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:my-3 [&_pre:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:overflow-x-auto [&_pre:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:rounded-xl [&_pre:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:bg-muted [&_pre:not([data-slot=code-block]_*,[data-slot=math-block]_*,[data-slot=mermaid-diagram]_*)]:p-3",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
  "[&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-2",
  "[&_hr]:my-4 [&_hr]:border-hairline",
  "[&_img]:max-w-full [&_img]:rounded-xl",
  "[&_.katex-display]:my-0 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-1",
)

/** A container that sets Markdown prose in the shared styles. */
function MarkdownProse({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn(markdownProseClassName, className)} {...props} />
}

/** One streamed word, fading in on mount as MessageMarkdown's do. */
function MarkdownFadeWord({ children }: { children: React.ReactNode }) {
  return <span className={fadeSpanClass}>{children}</span>
}

const defaultComponents: Components = {
  a: MarkdownLink,
  pre: MarkdownPre,
  code: MarkdownCode,
  table: MarkdownTable,
  thead: MarkdownTableHeader,
  tbody: MarkdownTableBody,
  tr: MarkdownTableRow,
  th: MarkdownTableHead,
  td: MarkdownTableCell,
}

/**
 * Renders assistant markdown inside a message: GitHub-flavored markdown plus
 * TeX math (`$…$` inline, `$$…$$` display) rendered through MathBlock,
 * fenced code highlighted through CodeBlock, ```mermaid fences drawn
 * through MermaidDiagram, tables through the kit's Table, and each link
 * to a web page led by its site's Favicon — all styled with Nessa tokens
 * and following the nearest CodeBlockProvider, so the host's code theme and color mode apply
 * app-wide. Code, tables, and display math each carry a copy control that
 * copies their original markdown source. Compose it inside a plain
 * MessageBubble; while a reply streams, keep passing the partial source with
 * `streaming` set and the latest complete blocks render while newly arrived
 * prose fades in with the same animation MessageStreamText uses.
 */
function MessageMarkdown({
  children,
  components,
  remarkPlugins = [],
  streaming = false,
  className,
  ...props
}: MessageMarkdownProps) {
  return (
    <div
      data-slot="message-markdown"
      className={cn(
        markdownProseClassName,
        className,
      )}
      {...props}
    >
      <MarkdownSourceContext.Provider value={children}>
        <MarkdownStreamingContext.Provider value={streaming}>
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath, ...(remarkPlugins ?? [])]}
            rehypePlugins={streaming ? streamingRehypePlugins : staticRehypePlugins}
            components={{ ...defaultComponents, ...components }}
          >
            {children}
          </ReactMarkdown>
        </MarkdownStreamingContext.Provider>
      </MarkdownSourceContext.Provider>
    </div>
  )
}

export {
  MessageMarkdown,
  // Shared with ReplyMarkdown, which draws the same elements from Words' HTML.
  MarkdownSiteLink,
  MarkdownTableBody,
  MarkdownTableCell,
  MarkdownTableFrame,
  MarkdownTableHead,
  MarkdownTableHeader,
  MarkdownTableRow,
  MarkdownFadeWord,
  MarkdownProse,
}

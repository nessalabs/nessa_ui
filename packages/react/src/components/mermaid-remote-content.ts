/** @responsibility Decides whether drawing a Mermaid source would request something without a click. */

const MAX_DECODE_PASSES = 16
const MERMAID_MAX_TEXT_SIZE = 50_000

const MERMAID_DIRECTIVE =
  /%{2}{\s*(?:(\w+)\s*:|(\w+))\s*(?:(\w+)|((?:(?!}%{2}).|\r?\n)*))?\s*(?:}%{2})?/gi

const MERMAID_FRONT_MATTER =
  /^([^\S\n\r]*)-{3}\s*[\n\r](.*?)[\n\r]\1-{3}\s*[\n\r]+/s
const MERMAID_COMMENT = /^\s*%%(?!{)[^\n]+\n?/gm
const COMMENT_IN_DIRECTIVE = /%%}%%.*\n/g
const LAST_SEMICOLON_OF_STYLE = /(style.*:\S*#.*);/g
const LAST_SEMICOLON_OF_CLASS = /(classDef.*:\S*#.*);/g

const ACTOR_METADATA =
  /(?:[\n;]|\bend\b|\bsequenceDiagram\b)[^\S\n]*(?:properties|details)\s+[^\n:]*:/i
const CSS_FETCH =
  /(?:^|[^\w-])(?:url\((?!\s*(["']?)#[\w-]+\1\s*\))|(?:-webkit-)?image-set\()/i
const CSS_FETCH_IN_ESCAPED_SOURCE =
  /url\((?!\s*(["']?)#[\w-]+\1\s*\))|image-set\(/i

const NAMED_CHARACTERS: Record<string, string> = {
  amp: "&",
  apos: "'",
  bsol: "\\",
  hyphen: "-",
  lpar: "(",
  num: "#",
  quot: '"',
  semi: ";",
}

const ESCAPE =
  /\\x([\da-fA-F]{2})|\\u([\da-fA-F]{4})|\\U([\da-fA-F]{8})|\\(\\)|(\\\n[ \t]*)|&#(\d+);?|&#[xX]([\da-fA-F]+);?|#(\d+);|[&#](amp|apos|bsol|hyphen|lpar|num|quot|semi);?/g

function fromCodePoint(code: number) {
  return code <= 0x10ffff ? String.fromCodePoint(code) : ""
}

function decodeSource(source: string) {
  return source
    .replace(/ﬂ°°/g, "&#")
    .replace(/ﬂ°/g, "&")
    .replace(/¶ß/g, ";")
    .replace(
      ESCAPE,
      (_, x, u, wide, backslash, fold, decimal, hex, mermaid, name) => {
        if (backslash) return backslash
        if (fold) return ""
        if (name) return NAMED_CHARACTERS[name]
        const digits = x ?? u ?? wide ?? hex
        return fromCodePoint(
          digits ? parseInt(digits, 16) : parseInt(decimal ?? mermaid, 10),
        )
      },
    )
}

function decodeCss(source: string) {
  return source.replace(
    /\\(?:([\da-f]{1,6})\s?|([^\n]))/gi,
    (_, hex, character) =>
      hex ? fromCodePoint(parseInt(hex, 16)) : character,
  )
}

function namesNodeImage(source: string) {
  const metadata = source.indexOf("@{")
  return metadata !== -1 && /\bimg\b/.test(source.slice(metadata))
}

function namesActorMetadata(source: string) {
  return source.includes("sequenceDiagram") && ACTOR_METADATA.test(source)
}

function* decodings(source: string) {
  let current = source
  for (let pass = 0; pass < MAX_DECODE_PASSES; pass++) {
    yield current
    const decoded = decodeSource(current)
    if (decoded === current) return
    current = decoded
  }
  yield null
}

function withoutCssComments(source: string) {
  let kept = ""
  let position = 0
  for (;;) {
    const start = source.indexOf("/*", position)
    const end = start === -1 ? -1 : source.indexOf("*/", start + 2)
    if (end === -1) return kept + source.slice(position)
    kept += source.slice(position, start)
    position = end + 2
  }
}

function withoutDropped(source: string) {
  return withoutCssComments(source.replace(/;/g, ""))
}

function textFetches(source: string) {
  const cssFetch = source.includes("\\")
    ? CSS_FETCH_IN_ESCAPED_SOURCE
    : CSS_FETCH
  for (const text of decodings(source)) {
    if (
      text === null ||
      namesNodeImage(text) ||
      cssFetch.test(text) ||
      cssFetch.test(decodeCss(text))
    ) {
      return true
    }
  }
  return false
}

function sourceFetches(source: string) {
  if (namesActorMetadata(source) || textFetches(source)) return true
  for (const text of decodings(source)) {
    if (text !== null && textFetches(withoutDropped(text))) return true
  }
  return false
}

function mermaidReadings(source: string) {
  const body = source.replace(MERMAID_FRONT_MATTER, "")
  const undirected = body.replace(MERMAID_DIRECTIVE, "")
  const uncommented = undirected.replace(MERMAID_COMMENT, "")
  const parsed = uncommented
    .replace(LAST_SEMICOLON_OF_STYLE, "$1")
    .replace(LAST_SEMICOLON_OF_CLASS, "$1")
  return new Set([
    source,
    body.replace(COMMENT_IN_DIRECTIVE, ""),
    undirected,
    uncommented,
    parsed,
  ])
}

/**
 * Whether drawing this Mermaid source would make the browser request
 * something nobody clicked: a node image, a CSS `url()` or `image-set()`, or
 * a sequence actor's icon. Sees through the escapes and entities Mermaid
 * resolves and the front matter, directives, comments and semicolons it takes
 * out, and answers true for source it cannot fully decode or that is longer
 * than Mermaid draws.
 */
export function chartFetchesOnDraw(chart: string): boolean {
  if (chart.length > MERMAID_MAX_TEXT_SIZE) return true
  const source = chart.replace(/\r\n?/g, "\n")
  return [...mermaidReadings(source)].some(sourceFetches)
}

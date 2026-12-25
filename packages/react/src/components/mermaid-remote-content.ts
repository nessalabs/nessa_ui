/** @responsibility Decides whether drawing a Mermaid source would request something without a click. */

const MAX_DECODE_PASSES = 16

const MERMAID_DIRECTIVE =
  /%{2}{\s*(?:(\w+)\s*:|(\w+))\s*(?:(\w+)|((?:(?!}%{2}).|\r?\n)*))?\s*(?:}%{2})?/gi

const ACTOR_METADATA =
  /(?:[\n;]|\bend\b|\bsequenceDiagram\b)[^\S\n]*(?:properties|details)\s+[^\n:]*:/i
const CSS_FETCH =
  /(?:^|[^\w-])(?:url\((?!\s*["']?#)|(?:-webkit-)?image-set\()/i
const CSS_FETCH_IN_ESCAPED_SOURCE = /url\((?!\s*["']?#)|image-set\(/i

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

function sourceFetches(source: string) {
  if (namesActorMetadata(source)) return true
  const cssFetch = source.includes("\\")
    ? CSS_FETCH_IN_ESCAPED_SOURCE
    : CSS_FETCH
  let current = source
  for (let pass = 0; pass < MAX_DECODE_PASSES; pass++) {
    if (
      namesNodeImage(current) ||
      cssFetch.test(current) ||
      cssFetch.test(decodeCss(current))
    ) {
      return true
    }
    const decoded = decodeSource(current)
    if (decoded === current) return false
    current = decoded
  }
  return true
}

/**
 * Whether drawing this Mermaid source would make the browser request
 * something nobody clicked: a node image, a CSS `url()` or `image-set()`, or
 * a sequence actor's icon. Sees through the escapes, entities and directives
 * Mermaid resolves, and answers true for source it cannot fully decode.
 */
export function chartFetchesOnDraw(chart: string): boolean {
  const source = chart.replace(/\r\n?/g, "\n")
  return (
    sourceFetches(source) ||
    sourceFetches(source.replace(MERMAID_DIRECTIVE, ""))
  )
}

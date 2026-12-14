import assert from "node:assert/strict"
import { test } from "node:test"
import { BaseBlockquotePlugin, BaseBoldPlugin, BaseCodePlugin, BaseH1Plugin, BaseH2Plugin, BaseItalicPlugin, BaseStrikethroughPlugin } from "@platejs/basic-nodes"
import { BaseCodeBlockPlugin } from "@platejs/code-block"
import { BaseLinkPlugin } from "@platejs/link"
import { BaseListPlugin } from "@platejs/list"
import { MarkdownPlugin, deserializeMd, markdownToAstProcessor } from "@platejs/markdown"
import { BaseTablePlugin } from "@platejs/table"
import { TextApi, createSlateEditor } from "platejs"
import { decodeNamedCharacterReference } from "decode-named-character-reference"
import { documentRemarkPlugins } from "./remark"
import { alignTexts, byteOffset, sourceMapping, shownToSource, sourceText, sourceToShown, unitIndex, type SourceNode } from "./source-map"

const editor = createSlateEditor({ plugins: [MarkdownPlugin.configure({ options: { remarkPlugins: documentRemarkPlugins } })] })

const documents = [
  "# Title\n\nSome *emph* and __strong__ \\*escaped\\* &amp; &copy; &#169; text with `code` and a line  \nbreak.\n",
  "* item one\n+ item two\n\n1) first\n\n```js\nconst a = 1\n  indented()\n```\n\n    indented code\n\n<div>html</div>\n",
  "Text with emoji 😀 é and [link](https://a.b \"t\") ![alt](x.png).\n\n| a | b |\n|:-|-:|\n| x \\| y | z |\n",
  "> quoted **bold _nested_** ~~gone~~\n\n- [x] done\n- [ ] open\n",
  "A paragraph wrapped\nat the edge, with `code span`, a hard  \nbreak and a backslash\\\nbreak.\n\n- a list item\n  wrapped too\n\n```\nkeep\nlines\n```\n",
  "One soft\r\nbreak in CRLF\r\n\r\nNext\r\n",
  "&lpar;x) and (y) &ast;not em&ast; &lowbar;x&lowbar; &num;1 a&Tab;b &#9999999; &#x110000; &#xD800; &#0; &AMP; &notin; &ngE; and ≧ then &nvlt; done\n",
]

/** Decodes the source a parsed character was written with, as the parser does. */
function decode(written: string) {
  if (written.length === 2 && written[0] === "\\") return written[1]
  const numeric = /^&#(?:(\d+)|[xX]([\da-fA-F]+));$/.exec(written)
  if (numeric) {
    const code = numeric[1] ? Number(numeric[1]) : parseInt(numeric[2], 16)
    return String.fromCodePoint(code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? code : 0xfffd)
  }
  const named = /^&([a-zA-Z][a-zA-Z0-9]*);$/.exec(written)
  return named ? decodeNamedCharacterReference(named[1]) || written : written
}

/** Lists the parsed text the way sourceText lists it, from the parser alone. */
function collect(node: SourceNode): string {
  if (node.type === "break") return "\n"
  if (node.type === "html") {
    const value = node.value ?? ""
    const comment = /^<!--([\s\S]*?)-->$/.exec(value)
    return /^<br\s*\/?>$/i.test(value) ? "\n" : comment ? `{/*${comment[1]}*/}` : value
  }
  if (["text", "inlineCode", "code", "inlineMath", "math"].includes(node.type)) return node.type === "text" ? (node.value ?? "").replace(/[\r\n]/g, " ") : (node.value ?? "").replaceAll("\n", "")
  return (node.children ?? []).map(collect).join("")
}

test("every listed character is written by its source slice", () => {
  for (const markdown of documents) {
    const map = sourceText(markdownToAstProcessor(editor, markdown) as SourceNode, markdown)
    assert.equal(map.text.length, map.at.length)
    assert.equal(map.text.length, map.until.length)
    assert.equal(map.text, collect(markdownToAstProcessor(editor, markdown) as SourceNode), "every parsed character is listed")
    for (let index = 0; index < map.text.length;) {
      let end = index + 1
      while (end < map.text.length && map.at[end] === map.at[index] && map.until[end] === map.until[index]) end++
      const shown = map.text.slice(index, end)
      if (shown !== "\n" && !(shown === " " && /^[\r\n]$/.test(markdown.slice(map.at[index], map.until[index])))) assert.equal(decode(markdown.slice(map.at[index], map.until[index])), shown, `${JSON.stringify(markdown)} @${map.at[index]}`)
      if (index > 0) assert.ok(map.at[index] >= map.until[index - 1], "slices rise")
      index = end
    }
  }
})

test("byte offsets and UTF-16 indexes convert both ways", () => {
  const text = "a😀é中z\n"
  const encoder = new TextEncoder()
  for (let index = 0; index <= text.length; index++) {
    const inside = index > 0 && text.charCodeAt(index - 1) >= 0xd800 && text.charCodeAt(index - 1) <= 0xdbff
    if (inside) continue
    const bytes = byteOffset(text, index)
    assert.equal(bytes, encoder.encode(text.slice(0, index)).length)
    assert.equal(unitIndex(text, bytes), index)
  }
  assert.equal(unitIndex(text, 2), undefined)
})

/** Returns the length of the longest common subsequence. */
function lcs(a: string, b: string) {
  const row = new Array<number>(b.length + 1).fill(0)
  for (const char of a) {
    let diagonal = 0
    for (let column = 1; column <= b.length; column++) {
      const above = row[column]
      row[column] = char === b[column - 1] ? diagonal + 1 : Math.max(row[column], row[column - 1])
      diagonal = above
    }
  }
  return row[b.length]
}

test("alignment pairs equal characters in order and keeps the longest common subsequence", () => {
  const alphabet = "ab\n"
  const strings: string[] = [""]
  for (let length = 1; length <= 4; length++) {
    for (let code = 0; code < alphabet.length ** length; code++) {
      let value = ""
      for (let place = 0, rest = code; place < length; place++, rest = Math.floor(rest / alphabet.length)) value += alphabet[rest % alphabet.length]
      strings.push(value)
    }
  }
  for (const left of strings) for (const right of strings) {
    const { leftToRight, rightToLeft } = alignTexts(left, right)
    let previous = -1
    let pairs = 0
    leftToRight.forEach((partner, index) => {
      if (partner < 0) return
      assert.equal(left[index], right[partner])
      assert.equal(rightToLeft[partner], index)
      assert.ok(partner > previous)
      previous = partner
      pairs++
    })
    assert.equal(pairs, lcs(left, right), `${JSON.stringify(left)} vs ${JSON.stringify(right)}`)
  }
})

test("a shown range maps to source bytes and back", () => {
  for (const markdown of documents) {
    const map = sourceText(markdownToAstProcessor(editor, markdown) as SourceNode, markdown)
    const { leftToRight, rightToLeft } = alignTexts(map.text, map.text)
    for (let start = 0; start < map.text.length; start++) {
      for (let end = start + 1; end <= map.text.length; end++) {
        if ([start, end].some(index => index > 0 && index < map.text.length && map.at[index] === map.at[index - 1])) continue
        const span = shownToSource(markdown, map, leftToRight, start, end)
        assert.ok(span && span.start < span.end)
        assert.deepEqual(sourceToShown(markdown, map, rightToLeft, span), { start, end }, `${JSON.stringify(markdown)} ${start}-${end} ${JSON.stringify(span)}`)
      }
    }
  }
})

test("escapes and character references are mapped whole", () => {
  for (const [markdown, char, written] of [["a &amp; b", "&", "&amp;"], ["a &#38; b", "&", "&#38;"], ["a &AMP; b", "&", "&AMP;"], ["a \\\\ b", "\\", "\\\\"], ["a \\* b", "*", "\\*"]]) {
    const map = sourceText(markdownToAstProcessor(editor, markdown) as SourceNode, markdown)
    const index = map.text.indexOf(char)
    assert.equal(markdown.slice(map.at[index], map.until[index]), written, markdown)
  }
})

test("many scattered differences still pair every shared character", () => {
  const shared = Array.from({ length: 3000 }, (_, index) => "abcdefghij"[index % 10]).join("")
  const inserted = shared.replace(/j/g, "j<!>")
  const { leftToRight } = alignTexts(shared, inserted)
  let unpaired = 0
  leftToRight.forEach((partner, index) => {
    if (partner < 0) unpaired++
    else assert.equal(shared[index], inserted[partner])
  })
  assert.equal(unpaired, 0)
})

test("the editor's own text pairs with the Markdown that wrote it", () => {
  const plugins = [BaseH1Plugin, BaseH2Plugin, BaseBlockquotePlugin, BaseBoldPlugin, BaseItalicPlugin, BaseStrikethroughPlugin, BaseCodePlugin,
    BaseCodeBlockPlugin, BaseLinkPlugin, BaseListPlugin, BaseTablePlugin, MarkdownPlugin.configure({ options: { remarkPlugins: documentRemarkPlugins } })]
  const samples = [...documents, "Before <!-- note --> after.\n\nLine<br>two.\n\n1. one\n   - nested **bold**\n"]
  for (const markdown of samples) {
    const rich = createSlateEditor({ plugins })
    rich.children = deserializeMd(rich, markdown)
    const leaves = Array.from(rich.api.nodes({ at: [], match: node => TextApi.isText(node) }), ([node, path]) => ({ path, text: TextApi.isText(node) ? node.text : "" }))
    const shown = leaves.map(leaf => leaf.text).join("")
    const map = sourceMapping(leaves, markdownToAstProcessor(rich, markdown) as SourceNode, markdown)
    for (let index = 0; index < shown.length; index++) {
      const partner = map.shownToSource[index]
      assert.ok(partner >= 0, `${JSON.stringify(markdown)} shown ${index} ${JSON.stringify(shown[index])} is unpaired`)
      const slice = markdown.slice(map.source.at[partner], map.source.until[partner])
      if (/^<(br|!--)/i.test(slice)) assert.ok(map.source.until[partner] > map.source.at[partner])
      else if (shown[index] !== "\n" && !/[\ud800-\udfff]/.test(shown[index])) assert.ok(decode(markdown.slice(map.source.at[partner], map.source.until[partner])).replace(/[\r\n]/g, " ").includes(shown[index]))
      const start = map.pointAt(index, false)!
      assert.equal(map.indexOf(start), index)
      const end = map.pointAt(index + 1, true)!
      assert.equal(map.indexOf(end), index + 1)
    }
  }
})

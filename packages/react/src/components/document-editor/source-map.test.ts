import assert from "node:assert/strict"
import { test } from "node:test"
import { MarkdownPlugin, markdownToAstProcessor } from "@platejs/markdown"
import { createSlateEditor } from "platejs"
import remarkGfm from "remark-gfm"
import { alignTexts, byteOffset, shownToSource, sourceText, sourceToShown, unitIndex, type SourceNode } from "./source-map"

const editor = createSlateEditor({ plugins: [MarkdownPlugin.configure({ options: { remarkPlugins: [remarkGfm] } })] })

const documents = [
  "# Title\n\nSome *emph* and __strong__ \\*escaped\\* &amp; &copy; &#169; text with `code` and a line  \nbreak.\n",
  "* item one\n+ item two\n\n1) first\n\n```js\nconst a = 1\n  indented()\n```\n\n    indented code\n\n<div>html</div>\n",
  "Text with emoji 😀 é and [link](https://a.b \"t\") ![alt](x.png).\n\n| a | b |\n|:-|-:|\n| x \\| y | z |\n",
  "> quoted **bold _nested_** ~~gone~~\n\n- [x] done\n- [ ] open\n",
]

/** Decodes the source a parsed character was written with. */
function decode(written: string) {
  if (written.length === 2 && written[0] === "\\") return written[1]
  const entity = /^&(?:#(\d+)|#x([\da-f]+)|(amp|copy));$/i.exec(written)
  if (!entity) return written
  if (entity[3]) return entity[3] === "amp" ? "&" : "©"
  return String.fromCodePoint(entity[1] ? Number(entity[1]) : parseInt(entity[2], 16))
}

test("every listed character is written by its source slice", () => {
  for (const markdown of documents) {
    const map = sourceText(markdownToAstProcessor(editor, markdown) as SourceNode, markdown)
    assert.equal(map.text.length, map.at.length)
    assert.equal(map.text.length, map.until.length)
    for (let index = 0; index < map.text.length; index++) {
      const char = map.text.codePointAt(index)!
      const shown = String.fromCodePoint(char)
      if (shown !== "\n") assert.equal(decode(markdown.slice(map.at[index], map.until[index])), shown, `${JSON.stringify(markdown)} @${map.at[index]}`)
      if (shown.length === 2) index++
      if (index > 0) assert.ok(map.at[index] >= map.until[index - 1] || map.at[index] === map.at[index - 1], "slices rise")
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
        if ([start, end].some(index => /[\udc00-\udfff]/.test(map.text[index] ?? ""))) continue
        const span = shownToSource(markdown, map, leftToRight, start, end)
        assert.ok(span && span.start < span.end)
        assert.deepEqual(sourceToShown(markdown, map, rightToLeft, span), { start, end }, `${JSON.stringify(markdown)} ${start}-${end} ${JSON.stringify(span)}`)
      }
    }
  }
})

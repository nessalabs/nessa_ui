import assert from "node:assert/strict"
import { test } from "node:test"
import { createSlateEditor, createSlatePlugin } from "platejs"
import { copiedText, copyCleanly } from "./copied-text"

test("copied text has no space without width that Markdown alone needed", () => {
  assert.equal(copiedText("Note:\u200Btext and \u200B"), "Note:text and ")
  assert.equal(copiedText("<b>Note:</b>\u200Btext"), "<b>Note:</b>text")
  assert.equal(copiedText("\u200B"), "")
})

test("copied text keeps the places where a script without spaces may break", () => {
  for (const words of ["ភាសា\u200Bខ្មែរ", "ภาษา\u200Bไทย", "ទី\u200Bក្រុង"]) assert.equal(copiedText(words), words)
  assert.equal(copiedText("ភាសា:\u200Bខ្មែរ"), "ភាសា:ខ្មែរ")
})

test("what is copied for other apps is clean, and the editor's own format is whole", () => {
  const kept = new Map<string, string>()
  const data = { getData: (type: string) => kept.get(type) ?? "", setData: (type: string, text: string) => { kept.set(type, text) } } as DataTransfer
  const fragment = createSlatePlugin({ key: "fragment" }).overrideEditor(() => ({
    transforms: { setFragmentData(to: DataTransfer) { for (const type of ["text/plain", "text/html", "application/x-slate-fragment"]) to.setData(type, "Note:\u200Btext") } },
  }))
  const editor = createSlateEditor({ plugins: [fragment, createSlatePlugin({ key: "copy" }).overrideEditor(copyCleanly)] })
  editor.tf.setFragmentData(data, "copy")
  assert.deepEqual([...kept.values()], ["Note:text", "Note:text", "Note:\u200Btext"])
})

test("copied text keeps zero-width spaces in code and between formatted Khmer or Thai words", () => {
  assert.equal(copiedText("<code>a\u200Bb</code>"), "<code>a\u200Bb</code>")
  assert.equal(copiedText("<pre><code>x\u200By</code></pre>"), "<pre><code>x\u200By</code></pre>")
  assert.equal(copiedText("<b>ភាសា</b>\u200Bខ្មែរ"), "<b>ភាសា</b>\u200Bខ្មែរ")
  assert.equal(copiedText("<b>ភាសា\u200B</b><i>ខ្មែរ</i>"), "<b>ភាសា\u200B</b><i>ខ្មែរ</i>")
  assert.equal(copiedText("<strong>ภาษา</strong>\u200B<em>ไทย</em>"), "<strong>ภาษา</strong>\u200B<em>ไทย</em>")
  // Block boundaries do not bridge unspaced scripts across paragraphs.
  assert.equal(copiedText("<p>ភាសា</p><p>\u200Bខ្មែរ</p>"), "<p>ភាសា</p><p>ខ្មែរ</p>")
})

test("copyCleanly preserves zero-width spaces from inline code and code blocks in text/plain", () => {
  const kept = new Map<string, string>()
  const data = { getData: (type: string) => kept.get(type) ?? "", setData: (type: string, text: string) => { kept.set(type, text) } } as DataTransfer
  const fragment = createSlatePlugin({ key: "fragment" }).overrideEditor(() => ({
    transforms: {
      setFragmentData(to: DataTransfer) {
        to.setData("text/plain", "Note:\u200Btext a\u200Bb")
        to.setData("text/html", "<b>Note:</b>\u200Btext <code>a\u200Bb</code>")
      },
    },
  }))
  const editor = createSlateEditor({
    value: [{ type: "p", children: [{ text: "Note:\u200Btext " }, { text: "a\u200Bb", code: true }] }],
    plugins: [fragment, createSlatePlugin({ key: "copy" }).overrideEditor(copyCleanly)],
  })
  editor.tf.select({ anchor: { path: [0, 0], offset: 0 }, focus: { path: [0, 1], offset: 3 } })
  editor.tf.setFragmentData(data, "copy")
  assert.equal(kept.get("text/plain"), "Note:text a\u200Bb")
  assert.equal(kept.get("text/html"), "<b>Note:</b>text <code>a\u200Bb</code>")
})

test("plain-text mode ignores literal <code> tags and strips stray U+200B outside code flags", () => {
  assert.equal(copiedText("Use <code> here. Note:\u200Btext", { html: false }), "Use <code> here. Note:text")
  assert.equal(copiedText("a\u200Bb and Note:\u200Btext", { html: false, preserveCodeFlags: [true, false] }), "a\u200Bb and Note:text")
})

test("copiedText cleans large HTML with 20,000 U+200B occurrences in linear time", () => {
  const input = `<p>${"Note:\u200Btext ".repeat(20_000)}</p>`
  const start = performance.now()
  const output = copiedText(input, { html: true })
  const elapsed = performance.now() - start
  assert.equal(output, `<p>${"Note:text ".repeat(20_000)}</p>`)
  assert.ok(elapsed < 500, `expected linear-time cleaning (<500ms), got ${elapsed.toFixed(1)}ms`)
})




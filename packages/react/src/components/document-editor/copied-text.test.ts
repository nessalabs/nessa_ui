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

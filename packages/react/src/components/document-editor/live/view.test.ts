import assert from "node:assert/strict"
import { test } from "node:test"
import { toggleList } from "@platejs/list"
import type { Descendant, SlateEditor } from "platejs"
import { keyOf } from "./merge-nodes"
import { readDocument } from "./markdown"
import { spliced, type Splice } from "./splices"
import { chance, headlessEditor, randomEdit, sampleDocuments, seeds, words } from "./testing-editor"
import { LiveView } from "./view"

const letters = (nodes: unknown): string => (nodes as { text?: string; children?: unknown }[]).map(node => node.text ?? letters(node.children)).join("")
const lettersIn = (nodes: unknown) => letters(nodes).match(/[\p{L}\p{N}]/gu)?.join("") ?? ""
const holds = (text: string, letters: string) => {
  let at = 0
  return [...letters].every(letter => (at = text.indexOf(letter, at) + 1) > 0)
}
const visible = (nodes: unknown) => letters(nodes).replace(/\s+/g, "")
const strip = (nodes: unknown) => (nodes as Descendant[]).map(keyOf)

function open(text: string) {
  const editor = headlessEditor()
  const view = new LiveView(editor)
  view.reset(text)
  return { editor, view }
}

test("LIVE-EDIT-005 the editor keeps the nodes a document was read as", () => {
  for (const text of sampleDocuments.filter(Boolean)) {
    const { editor, view } = open(text)
    assert.deepEqual(strip(editor.children), strip(readDocument(editor, text).flatMap(block => block.nodes)))
    assert.deepEqual(view.take(), [])
    assert.equal(view.text, text)
  }
})

test("LIVE-EDIT-006 what a person edits is written, and the editor shows what was written", () => {
  const failures: string[] = []
  const reworded: string[] = []
  let changed = 0
  for (let seed = 1; seed <= seeds; seed++) {
    const random = chance(seed)
    const { editor, view } = open(random.pick(sampleDocuments))
    for (let step = 0; step < 10; step++) {
      const text = view.text
      randomEdit(editor, random)
      const raw = editor.selection && [editor.selection.anchor, editor.selection.focus].some(point => (editor.api.node(point.path)?.[0] as { rawHtml?: boolean })?.rawHtml)
      const shown = strip(editor.children)
      const seen = visible(editor.children)
      const typed = lettersIn(editor.children)
      const splices = view.take()
      assert.equal(spliced(text, splices), view.text)
      const problems = view.problems()
      const now = strip(editor.children)
      if (now.join() !== shown.join()) changed++
      const besideAddress = /https?:\/\/\S*[*_~`[\]]/.test(seen)
      const backslash = seen.includes("\\")
      if (!raw && !besideAddress && !backslash && seen !== visible(editor.children)) reworded.push(`${seed}/${step} ${JSON.stringify(text)} -> ${JSON.stringify(view.text)}\n   shown ${seen}\n   now   ${visible(editor.children)}`)
      if (!raw && !holds(lettersIn(editor.children), typed)) problems.push("letters")
      if (problems.length) {
        failures.push(`${seed}/${step} ${problems} ${JSON.stringify(text)} -> ${JSON.stringify(view.text)}\n   shown ${shown}\n   now ${strip(editor.children)}`)
        break
      }
    }
  }
  assert.equal(failures.length, 0, `${failures.length}\n${failures.slice(0, 4).join("\n")}`)
  assert.equal(reworded.length, 0, `${reworded.length}\n${reworded.slice(0, 12).join("\n")}`)
  assert.ok(changed < seeds * 1.5, `${changed} of ${seeds * 10} edits showed differently once written`)
})

test("LIVE-EDIT-006 a change to one item or word leaves everything beside it as it was", () => {
  const list = "- Pack\n- Book\n  - Line 28\n- [ ] Ask Maya\n"
  const heading = (editor: SlateEditor) => editor.tf.setNodes({ type: "h2" })
  const type = (editor: SlateEditor) => editor.tf.insertText("Q")
  const enter = (editor: SlateEditor) => { editor.tf.collapse({ edge: "end" }); editor.tf.insertBreak() }
  const back = (editor: SlateEditor) => { editor.tf.collapse({ edge: "start" }); editor.tf.deleteBackward("character") }
  const as = (listStyleType: string) => (editor: SlateEditor) => toggleList(editor, { listStyleType })
  const cases: [text: string, chosen: string, change: (editor: SlateEditor) => void, written: string][] = [
    ["- a\n- b\n- [ ] c\n", "b", as("todo"), "- a\n- [ ] b\n- [ ] c\n"],
    ["- a\n- [ ] c\n", "a", as("decimal"), "1. a\n- [ ] c\n"],
    [list, "Line 28", heading, "- Pack\n- Book\n\n## Line 28\n- [ ] Ask Maya\n"],
    [list, "Ask Maya", back, "- Pack\n- Book\n  - Line 28\n\nAsk Maya\n"],
    ["x &amp; y\n", "x &", type, "Q y\n"],
    ["one &amp; two\n", "one &", editor => editor.tf.toggleMark("bold"), "**one &** two\n"],
    ["A&nbsp;b **bold** word\n", "bo", enter, "A&nbsp;b **bo**\n\n**ld** word\n"],
    ["Para &copy; two\nsecond\n", "Para", heading, "## Para © two second\n"],
  ]
  for (const [text, chosen, change, written] of cases) {
    const { editor, view } = open(text)
    const [leaf, path] = [...editor.api.nodes({ at: [], match: node => String((node as { text?: unknown }).text).includes(chosen) })].at(-1)!
    const offset = (leaf as { text: string }).text.indexOf(chosen)
    editor.tf.select({ anchor: { path, offset }, focus: { path, offset: offset + chosen.length } })
    change(editor)
    const seen = visible(editor.children)
    view.take()
    assert.equal(view.text, written)
    assert.equal(visible(editor.children), seen)
    assert.deepEqual(view.problems(), [])
  }
})

test("LIVE-EDIT-006 a new item of a checklist keeps its box before anything is typed in it", () => {
  const { editor, view } = open("- [x] a\n  - [ ] b\n")
  editor.tf.select(editor.api.end([0])!)
  editor.tf.insertBreak()
  view.take()
  assert.equal(view.text, "- [x] a\n- [ ]\n  - [ ] b\n")
  editor.tf.insertText("Q")
  view.take()
  assert.equal(view.text, "- [x] a\n- [ ] Q\n  - [ ] b\n")
  assert.deepEqual(editor.children.map(node => node.listStyleType), ["todo", "todo", "todo"])
})

test("LIVE-EDIT-007 what others write shows as if the document had been opened with it", () => {
  const failures: string[] = []
  for (let seed = 1; seed <= seeds; seed++) {
    const random = chance(seed)
    const { editor, view } = open(random.pick(sampleDocuments))
    for (let step = 0; step < 10; step++) {
      const before = view.text
      const splices: Splice[] = []
      let from = 0
      for (let count = 1 + random.below(3); count && from <= before.length; count--) {
        const at = from + random.below(before.length - from + 1)
        const remove = random.next() < 0.4 ? Math.min(random.below(9), before.length - at) : 0
        splices.push({ at, remove, insert: random.next() < 0.8 ? random.pick([...words, "\n", "\n\n", "> ", "| a | b |\n| - | - |\n"]) : "" })
        from = at + remove + 1
      }
      view.show(splices)
      assert.equal(view.text, spliced(before, splices))
      const problems = view.problems()
      if (problems.length) {
        failures.push(`${seed}/${step} ${problems} ${JSON.stringify(before)} -> ${JSON.stringify(view.text)}\n   now ${strip(editor.children)}`)
        break
      }
    }
  }
  assert.equal(failures.length, 0, `${failures.length}\n${failures.slice(0, 4).join("\n")}`)
})

const textPoints = (editor: SlateEditor) => [...editor.api.nodes({ at: [], match: node => typeof (node as { text?: unknown }).text === "string" })]
  .flatMap(([leaf, path]) => Array.from({ length: (leaf as { text: string }).text.length + 1 }, (_, offset) => ({ path, offset })))

test("LIVE-EDIT-008 a caret keeps its place in the text and comes back to the same words", () => {
  for (const text of sampleDocuments) {
    const { editor, view } = open(text)
    let last = 0
    for (const point of textPoints(editor)) {
      const place = view.placeOf(point)
      assert.ok(place >= last, `${JSON.stringify(point)} stands at ${place}, before ${last} in ${JSON.stringify(text)}`)
      last = place
      const back = view.pointAt(place)
      assert.ok(back, `nothing at ${place}`)
      assert.equal(view.placeOf(back!), place, `${JSON.stringify(point)} -> ${place} -> ${JSON.stringify(back)} in ${JSON.stringify(text)}`)
    }
  }
})

test("LIVE-EDIT-008 a caret stays between its words while others write elsewhere", () => {
  for (let seed = 1; seed <= seeds; seed++) {
    const random = chance(seed)
    const { editor, view } = open(random.pick(sampleDocuments.filter(Boolean)))
    for (let step = 0; step < 6; step++) {
      const point = random.pick(textPoints(editor))
      editor.tf.select(point)
      const place = view.placeOf(point)
      const at = random.pick([0, view.text.length])
      if (at === place) continue
      const line = at ? "\n\nlast line\n" : "first line\n\n"
      view.show([{ at, remove: 0, insert: line }])
      assert.equal(view.placeOf(editor.selection!.anchor), at ? place : place + line.length, `${seed}/${step} ${place} ${JSON.stringify(view.text)}`)
      assert.deepEqual(view.problems(), [])
    }
  }
})

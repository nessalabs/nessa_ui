import assert from "node:assert/strict"
import { test } from "node:test"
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
  let changed = 0
  for (let seed = 1; seed <= seeds; seed++) {
    const random = chance(seed)
    const { editor, view } = open(random.pick(sampleDocuments))
    for (let step = 0; step < 10; step++) {
      const text = view.text
      randomEdit(editor, random)
      const raw = editor.selection && [editor.selection.anchor, editor.selection.focus].some(point => (editor.api.node(point.path)?.[0] as { rawHtml?: boolean })?.rawHtml)
      const shown = strip(editor.children)
      const typed = lettersIn(editor.children)
      const splices = view.take()
      assert.equal(spliced(text, splices), view.text)
      const problems = view.problems()
      const now = strip(editor.children)
      if (now.join() !== shown.join()) changed++
      if (!raw && !holds(lettersIn(editor.children), typed)) problems.push("letters")
      if (problems.length) {
        failures.push(`${seed}/${step} ${problems} ${JSON.stringify(text)} -> ${JSON.stringify(view.text)}\n   shown ${shown}\n   now ${strip(editor.children)}`)
        break
      }
    }
  }
  assert.equal(failures.length, 0, `${failures.length}\n${failures.slice(0, 4).join("\n")}`)
  assert.ok(changed < seeds * 1.5, `${changed} of ${seeds * 10} edits showed differently once written`)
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

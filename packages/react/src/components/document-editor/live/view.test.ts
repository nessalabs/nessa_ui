import assert from "node:assert/strict"
import { test } from "node:test"
import { setIndent } from "@platejs/indent"
import { toggleList } from "@platejs/list"
import type { Descendant, SlateEditor, TElement } from "platejs"
import { keyOf } from "./merge-nodes"
import { isBlank, readDocument } from "./markdown"
import { hung } from "./rewrite"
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
/** What each block is and how deep it hangs, without its words. */
const outline = (nodes: unknown) => (nodes as TElement[]).filter(node => !isBlank(node))
  .map(({ type, listStyleType, checked, indent }) => [type, listStyleType, listStyleType === "todo" && !!checked, indent].join(" "))
/** Lifts each item under the one it can hang from. A quote, table or code may stand in a list or end it. */
const outlines = (nodes: Descendant[]) => {
  const ends = nodes.map((node, index) => ["code_block", "blockquote", "table"].includes((node as TElement).type) ? index + 1 : 0).filter(Boolean)
  return [outline(hung(nodes)), [0, ...ends].flatMap((from, index) => outline(hung(nodes.slice(from, ends[index]))))].map(lines => lines.join("\n"))
}
const strip = (nodes: unknown) => (nodes as Descendant[]).map(keyOf)

const textPoints = (editor: SlateEditor) => [...editor.api.nodes({ at: [], match: node => typeof (node as { text?: unknown }).text === "string" })]
  .flatMap(([leaf, path]) => Array.from({ length: (leaf as { text: string }).text.length + 1 }, (_, offset) => ({ path, offset })))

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
  const reshaped: string[] = []
  let changed = 0
  for (let seed = 1; seed <= seeds; seed++) {
    const random = chance(seed)
    const { editor, view } = open(random.pick(sampleDocuments))
    for (let step = 0; step < 10; step++) {
      const text = view.text
      randomEdit(editor, random)
      const raw = editor.selection && [editor.selection.anchor, editor.selection.focus].some(point => JSON.stringify(editor.children[point.path[0]]).includes("rawHtml"))
      const shown = strip(editor.children)
      const seen = visible(editor.children)
      const planned = outlines(editor.children)
      const typed = lettersIn(editor.children)
      const splices = view.take()
      assert.equal(spliced(text, splices), view.text)
      const problems = view.problems()
      const now = strip(editor.children)
      if (now.join() !== shown.join()) changed++
      if (!raw && now.join() !== shown.join() && !planned.includes(outline(editor.children).join("\n"))) reshaped.push(`${seed}/${step} ${JSON.stringify(text)} -> ${JSON.stringify(view.text)}\n   shown ${planned[0].replaceAll("\n", " | ")}\n   now   ${outline(editor.children).join(" | ")}`)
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
  assert.equal(reshaped.length, 0, `${reshaped.length}\n${reshaped.slice(0, 12).join("\n")}`)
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

test("LIVE-EDIT-006 what is only just started keeps its place in the list or quote", () => {
  const at = (chosen: string) => (editor: SlateEditor) => {
    const [leaf, path] = [...editor.api.nodes({ at: [], match: node => String((node as { text?: unknown }).text).includes(chosen) })].at(-1)!
    editor.tf.select({ path, offset: (leaf as { text: string }).text.indexOf(chosen) + chosen.length })
  }
  const enter = (editor: SlateEditor) => editor.tf.insertBreak()
  const tab = (editor: SlateEditor) => setIndent(editor, { offset: 1 })
  const type = (editor: SlateEditor) => editor.tf.insertText("Q")
  const steps = "1. one\n\n   ```sh\n   run\n   ```\n\n2. two\n3. three\n"
  const stories: [text: string, chosen: string, changes: ((editor: SlateEditor) => void)[], written: string[]][] = [
    ["- a\n- Book\n", "Book", [enter, tab, type], ["- a\n- Book\n-\n", "- a\n- Book\n  - &#8203;\n", "- a\n- Book\n  - Q\n"]],
    ["* a\n* Book\n", "Book", [enter, tab, type], ["* a\n* Book\n*\n", "* a\n* Book\n  * &#8203;\n", "* a\n* Book\n  * Q\n"]],
    ["1. a\n2. Book\n", "Book", [enter, tab, type], ["1. a\n2. Book\n3.\n", "1. a\n2. Book\n   1. &#8203;\n", "1. a\n2. Book\n   1. Q\n"]],
    ["- a\n    - deep\n- b\n", "deep", [enter, type], ["- a\n    - deep\n    -\n- b\n", "- a\n    - deep\n    - Q\n- b\n"]],
    ["> said\n\nafter\n", "said", [enter, type], ["> said\n>\n> &#8203;\n\nafter\n", "> said\n>\n> Q\n\nafter\n"]],
    ["- one\n\n  more\n\n- two\n", "more", [enter, type], ["- one\n\n  more\n\n  &#8203;\n\n- two\n", "- one\n\n  more\n\n  Q\n\n- two\n"]],
    [steps, "two", [type], [steps.replace("two", "twoQ")]],
    [steps, "one", [type], [steps.replace("one", "oneQ")]],
    ["1. one\n   > said\n2. two\n", "two", [tab], ["1. one\n\n   > said\n\n   2. two\n"]],
    ["1. one\n2. two\n3. three\n", "two", [tab, type], ["1. one\n   1. two\n3. three\n", "1. one\n   1. twoQ\n3. three\n"]],
    ["1. one\n1. two\n1. three\n", "two", [type], ["1. one\n1. twoQ\n1. three\n"]],
    ["1. one\n2. two\n3. three\n", "one", [enter, type], ["1. one\n2.\n2. two\n3. three\n", "1. one\n2. Q\n2. two\n3. three\n"]],
    ["text\n", "text", [enter, editor => editor.tf.insertText(" "), type], ["text\n", "text\n", "text\n\n&#x20;Q\n"]],
  ]
  for (const [text, chosen, changes, written] of stories) {
    const { editor, view } = open(text)
    at(chosen)(editor)
    changes.forEach((change, index) => {
      change(editor)
      const planned = outline(editor.children)
      view.take()
      assert.equal(view.text, written[index])
      assert.deepEqual(outline(editor.children), planned)
      assert.deepEqual(view.problems(), [])
    })
  }
})

/** Returns everything that is shown as one text, each block on a line of its own, and where the caret stands in it. */
function whole(editor: SlateEditor) {
  let text = ""
  let caret = -1
  const point = editor.selection!.focus
  const visit = (nodes: readonly Descendant[], path: number[]) => nodes.forEach((node, index) => {
    const at = [...path, index]
    if (typeof node.text === "string") {
      if (at.join() === point.path.join()) caret = text.length + point.offset
      text += node.text
      return
    }
    if (!editor.api.isInline(node as TElement) && text) text += "\n"
    visit(node.children as Descendant[], at)
  })
  visit(editor.children as Descendant[], [])
  return { text, caret }
}

test("LIVE-EDIT-006 words typed key by key stand where they were typed, spaces and line breaks included", () => {
  const more = [
    "a **bold** b _it_ and `npm` ~~gone~~\n\n- **Key:** value\n\n| **a** | `b` |\n| - | - |\n| c d | https://x.y |\n",
    "https://x.y is good, see https://x.y ok\n\n- https://x.y\n\n## See https://x.y\n",
    "Hi there <!-- c --> and <b>raw</b> <kbd>K</kbd>\n\n### Three\n\n> said\n",
    "End\\\nbreak\n\n- one\\\n  two\n\n  more words\n",
  ]
  const failures: string[] = []
  for (let seed = 1; seed <= seeds * 3; seed++) {
    const random = chance(seed)
    const { editor, view } = open(random.pick([...more, ...more, ...sampleDocuments.filter(text => text && !text.includes("<div"))]))
    editor.tf.select(random.pick(textPoints(editor).filter(({ path, offset }) => {
      const leaf = editor.api.node(path)![0] as { rawHtml?: boolean; text: string }
      return !leaf.rawHtml || !offset || offset === leaf.text.length
    })))
    const from = view.text
    for (const key of random.pick(["hello ", " two words", "see  it", "x y", "a\nb", "\n", " \nq r"])) {
      const { text, caret } = whole(editor)
      if (key === "\n") editor.tf.insertSoftBreak()
      else editor.tf.insertText(key)
      const typed = whole(editor)
      view.take()
      const now = whole(editor)
      const problems = view.problems()
      if (now.text === typed.text && now.caret === typed.caret && !problems.length) continue
      failures.push(`${seed} ${problems} ${JSON.stringify(key)} in ${JSON.stringify(text.slice(0, caret) + "|" + text.slice(caret))}\n   from ${JSON.stringify(from)}\n   text ${JSON.stringify(view.text)}\n   now  ${JSON.stringify(now.text.slice(0, now.caret) + "|" + now.text.slice(now.caret))}`)
      break
    }
  }
  assert.equal(failures.length, 0, `${failures.length}\n${failures.slice(0, 12).join("\n")}`)
})

test("LIVE-EDIT-006 a phrase, a line break and code come out as the plainest Markdown that says them", () => {
  const bold = (editor: SlateEditor) => editor.tf.toggleMark("bold")
  const bullet = (editor: SlateEditor) => toggleList(editor, { listStyleType: "disc" })
  const cases: [text: string, chosen: string, keys: (string | ((editor: SlateEditor) => void))[], written: string][] = [
    ["a **bold** b\n", "bold", [" more"], "a **bold more** b\n"],
    ["Use `npm` now\n", "npm", [" i"], "Use `npm i` now\n"],
    ["one\n", "one", [" ", bold, "two three", bold, " five"], "one **two three** five\n"],
    ["one\n", "one", [bold, " two ", bold, "three"], "one **two** three\n"],
    ["- a\n- b\n", "b", ["\ntwo"], "- a\n- b\\\n  two\n"],
    ["# aa\n\nx\n", "aa", ["\ntwo"], "# aa<br />two\n\nx\n"],
    ["one\n", "one", ["\ntwo"], "one\\\ntwo\n"],
    ["End\\\nbreak\n", "End", [bullet], "- End\\\n  break\n"],
    ["x<br>y\n", "x", [bullet], "- x\\\n  y\n"],
    ["Text\n\n    code one\n    code two\n\nmore\n", "Text", [bullet], "- Text\n\n```\ncode one\ncode two\n```\n\nmore\n"],
    ["- a\n\n  ```js\n  x\n  ```\n- b\n", "x", [editor => editor.tf.insertBreak(), "  y"], "- a\n\n  ```js\n  x\n    y\n  ```\n- b\n"],
    ["- a\n\n  ```js\n  x\n  y\n  ```\n- b\n", "y", [editor => editor.tf.move({ distance: 1, reverse: true }), " ", editor => editor.tf.insertBreak()], "- a\n\n  ```js\n  x\n    \n  y\n  ```\n- b\n"],
    ["1. a\n2. b\n\n   ```sh\n   x\n   ```\n\n3. c\n", "b", [bullet], "- a\n- b\n\n   ```sh\n   x\n   ```\n\n3. c\n"],
    ["https://x.y is good.\n", "", ["See "], "See [https://x.y](https://x.y) is good.\n"],
    ["- https://x.y\n", "https://x.y", [" ok"], "- https://x.y ok\n"],
    ["See [docs](https://x.y) now\n", "docs", [" here"], "See [docs here](https://x.y) now\n"],
  ]
  for (const [text, chosen, keys, written] of cases) {
    const { editor, view } = open(text)
    const [leaf, path] = [...editor.api.nodes({ at: [], match: node => !!(node as { text?: string }).text?.includes(chosen) })][0]
    editor.tf.select({ path, offset: (leaf as { text: string }).text.indexOf(chosen) + chosen.length })
    for (const key of keys.flatMap((key): typeof keys => typeof key === "string" ? [...key] : [key])) {
      if (typeof key !== "string") key(editor)
      else if (key === "\n") editor.tf.insertSoftBreak()
      else editor.tf.insertText(key)
      view.take()
      assert.deepEqual(view.problems(), [])
    }
    assert.equal(view.text, written)
  }
})

test("LIVE-EDIT-020 what is only just started stays around the caret, whatever Markdown can say of it", () => {
  const bold = (editor: SlateEditor) => editor.tf.toggleMark("bold")
  const italic = (editor: SlateEditor) => editor.tf.toggleMark("italic")
  const enter = (editor: SlateEditor) => editor.tf.insertBreak()
  const back = (editor: SlateEditor) => editor.tf.deleteBackward("character")
  const deeper = (editor: SlateEditor) => setIndent(editor, { offset: 1 })
  const cases: [text: string, chosen: string, keys: (string | ((editor: SlateEditor) => void))[], written: string][] = [
    ["abc\n", "abc", [enter, deeper, "hello"], "abc\n\nhello\n"],
    ["abc\n\nnext\n", "abc", [enter, deeper, "hello"], "abc\n\nhello\n\nnext\n"],
    ["first para\n\n- item\n", "first para", [enter, deeper, "hi"], "first para\n\nhi\n\n- item\n"],
    ["- abc\n", "abc", [enter, enter, deeper, "hello"], "- abc\n\nhello\n"],
    ["> a\n>\n> b\n", "a", [enter, deeper, "x"], "> a\n>\n> x\n>\n> b\n"],
    ["- a\n  - b\n", "a", [enter, enter, "xy"], "- a\n\nxy\n\n- b\n"],
    ["- a\n  - b\n  - c\n- d\n", "b", [enter, enter, enter, "new"], "- a\n  - b\n\nnew\n\n- c\n- d\n"],
    ["1. a\n   - b\n2. c\n", "a", [enter, enter, "x"], "1. a\n\nx\n\n- b\n\n2. c\n"],
    ["- a\n\n  second\n- b\n", "a", [enter, enter, "x"], "- a\n\nx\n\nsecond\n\n- b\n"],
    ["- [ ] a\n  - [ ] b\n", "a", [enter, back, "x"], "- [ ] a\n\nx\n\n- [ ] b\n"],
    ["one\n", "one", ["\n", " x"], "one\\\n&#x20;x\n"],
    ["one\n\nnext\n", "one", ["\n", "  in"], "one\\\n&#x20; in\n\nnext\n"],
    ["- one\n", "one", ["\n", " z"], "- one\\\n  &#x20;z\n"],
    ["see\n", "see", [" ", bold, "bold", italic, " both"], "see **bold *both***\n"],
    ["one\n", "one", [bold, "\n", "word"], "one\\\n**word**\n"],
    ["one two\n", "one ", [bold, "very big"], "one **very big**two\n"],
  ]
  const failures: string[] = []
  for (const [text, chosen, keys, written] of cases) {
    const { editor, view } = open(text)
    const [leaf, path] = [...editor.api.nodes({ at: [], match: node => !!(node as { text?: string }).text?.includes(chosen) })][0]
    editor.tf.select({ path, offset: (leaf as { text: string }).text.indexOf(chosen) + chosen.length })
    for (const key of keys.flatMap((key): typeof keys => typeof key === "string" ? [...key] : [key])) {
      if (typeof key !== "string") key(editor)
      else if (key === "\n") editor.tf.insertSoftBreak()
      else editor.tf.insertText(key)
      const planned = whole(editor)
      view.take()
      if (JSON.stringify(whole(editor)) !== JSON.stringify(planned) || view.problems().length || lettersIn(readDocument(editor, view.text).flatMap(block => block.nodes)) !== lettersIn(editor.children))
        failures.push(`${JSON.stringify(text)} ${JSON.stringify(planned)} is ${JSON.stringify(whole(editor))} from ${JSON.stringify(view.text)} ${view.problems()}`)
    }
    if (view.text !== written) failures.push(`${JSON.stringify(text)}\n  wants ${JSON.stringify(written)}\n  is    ${JSON.stringify(view.text)}`)
  }
  assert.equal(failures.length, 0, failures.join("\n"))
})

test("LIVE-EDIT-020 a mark that could not close by itself is written, and none after it is lost", () => {
  const bold = (editor: SlateEditor) => editor.tf.toggleMark("bold")
  const enter = (editor: SlateEditor) => editor.tf.insertBreak()
  const { editor, view } = open("Intro\n")
  editor.tf.select(editor.api.end([0])!)
  for (const key of [enter, bold, "Note:", bold, "text here", enter, "Next ", bold, "bold", bold, " words", enter, bold, "注意：", bold, "文字"]) {
    if (typeof key === "string") editor.tf.insertText(key)
    else key(editor)
    view.take()
    assert.deepEqual(view.problems(), [])
  }
  assert.equal(view.text, "Intro\n\n**Note:**&#8203;text here\n\nNext **bold** words\n\n**注意：**&#8203;文字\n")
  assert.ok(!letters(editor.children).includes("\u200b"))
  editor.tf.select({ path: [1, 1], offset: 0 })
  editor.tf.insertText(" ")
  view.take()
  assert.equal(view.text, "Intro\n\n**Note:** text here\n\nNext **bold** words\n\n**注意：**&#8203;文字\n")
})

test("LIVE-EDIT-020 what is put into the empty last paragraph is written, whatever it holds", () => {
  const random = chance(9)
  const words = ["a", "a:", "(a", "C:\\", "🎉", "\u200btext", "a\u200bb", " a", "a ", "*", "&#8203;", "<b>"]
  const marks = [{}, { bold: true }, { italic: true }, { bold: true, strikethrough: true }, { bold: true, code: true }, { code: true }]
  for (let round = 0; round < seeds * 3; round++) {
    const { editor, view } = open("x\n")
    editor.tf.select(editor.api.end([0])!)
    editor.tf.insertBreak()
    view.take()
    const put = { type: "p", children: Array.from({ length: 1 + random.below(3) }, () => ({ text: random.pick(words), ...random.pick(marks) })) }
    editor.tf.withoutNormalizing(() => {
      editor.tf.removeNodes({ at: [1] })
      editor.tf.insertNodes(put, { at: [1] })
    })
    const wanted = letters(editor.children).replace(/\s/g, "")
    view.take()
    assert.equal(letters(editor.children).replace(/\s/g, ""), wanted, JSON.stringify(put))
    assert.deepEqual(view.problems(), [])
  }
})

test("LIVE-EDIT-020 whatever keys are pressed, the screen keeps what they made and the text has every letter", () => {
  const failures: string[] = []
  for (let seed = 1; seed <= seeds * 3; seed++) {
    const random = chance(seed)
    const { editor, view } = open(random.pick(sampleDocuments.filter(text => text && !text.includes("<div"))))
    editor.tf.select(random.pick(textPoints(editor)))
    const from = view.text
    const pressed: string[] = []
    for (let step = 0; step < 12; step++) {
      const key = random.pick(["x", "yz", " ", " ", "enter", "enter", "break", "tab", "tab", "untab", "back", "bold", "italic", "code", "others"])
      pressed.push(key)
      if (key === "others") {
        const place = view.placeOf(editor.selection!.focus)
        const at = random.pick([0, view.text.length])
        const before = whole(editor)
        view.show([{ at, remove: 0, insert: at ? "\n\nlast\n" : "first\n\n" }])
        const now = whole(editor)
        if (Math.abs(at - place) > 200 && (!(at ? now.text.startsWith(before.text) : now.text.endsWith(before.text)) || now.text.slice(now.caret, now.caret + 9) !== before.text.slice(before.caret, before.caret + 9)))
          failures.push(`${seed}/${step} others ${pressed}\n   from ${JSON.stringify(from)}\n   had  ${JSON.stringify(before)}\n   now  ${JSON.stringify(now)}`)
      } else {
        if (key === "enter") editor.tf.insertBreak()
        else if (key === "break") editor.tf.insertSoftBreak()
        else if (key === "tab" || key === "untab") setIndent(editor, { offset: key === "tab" ? 1 : -1 })
        else if (key === "back") editor.tf.deleteBackward("character")
        else if (key === "bold" || key === "italic" || key === "code") editor.tf.toggleMark(key)
        else editor.tf.insertText(key)
        const planned = whole(editor)
        view.take()
        const now = whole(editor)
        if (now.text !== planned.text || now.caret !== planned.caret) {
          failures.push(`${seed}/${step} ${pressed}\n   from ${JSON.stringify(from)}\n   text ${JSON.stringify(view.text)}\n   made ${JSON.stringify(planned)}\n   now  ${JSON.stringify(now)}`)
          break
        }
      }
      const read = readDocument(editor, view.text).flatMap(block => block.nodes)
      const problems = view.problems()
      if (visible(read) !== visible(editor.children)) problems.push("letters")
      if (problems.length) {
        failures.push(`${seed}/${step} ${problems} ${pressed}\n   from ${JSON.stringify(from)}\n   text ${JSON.stringify(view.text)}\n   shown ${strip(editor.children)}\n   read  ${strip(read)}`)
        break
      }
    }
  }
  assert.equal(failures.length, 0, `${failures.length}\n${failures.slice(0, 8).join("\n")}`)
})

test("LIVE-EDIT-006 a list of some hundred numbered items is counted, written and kept like a short one", () => {
  const items = Array.from({ length: 700 }, (_, index) => `${index + 1}. item ${index + 1}`)
  const { editor, view } = open(`${items.join("\n")}\n`)
  editor.tf.select(editor.api.end([1])!)
  view.show([{ at: 0, remove: 0, insert: "1. first\n" }])
  assert.deepEqual(editor.selection!.focus, editor.api.end([2]))
  assert.equal((editor.children[700] as TElement).listStart, 701)
  editor.tf.insertBreak()
  editor.tf.insertText("Q")
  view.take()
  assert.match(view.text, /^1\. first\n1\. item 1\n2\. item 2\n3\. Q\n3\. item 3\n/)
  assert.deepEqual(editor.selection!.focus, editor.api.end([3]))
  assert.deepEqual(view.problems(), [])
})

test("LIVE-EDIT-006 a whole numbered list moves in as one change, however long it is", () => {
  const { editor, view } = open(Array.from({ length: 1_000 }, (_, index) => `${index + 1}. item\n`).join(""))
  let operations = 0
  const target = editor as unknown as { apply: (operation: unknown) => void }
  const { apply } = target
  target.apply = operation => { operations++; apply(operation) }
  editor.tf.select({ anchor: editor.api.start([])!, focus: editor.api.end([])! })
  setIndent(editor, { offset: 1 })
  view.take()
  assert.ok(operations > 1_000 && operations < 5_000, `${operations} operations`)
  assert.deepEqual([0, 1, 999].map(index => (editor.children[index] as TElement).listStart), [undefined, 2, 1_000])
  assert.deepEqual(view.problems(), [])
})

test("LIVE-EDIT-008 a text that is shown anew leaves the caret between the same letters", () => {
  const { editor, view } = open("# Plan\n\nBuy bread and milk\n")
  editor.tf.select({ path: [1, 0], offset: 9 })
  view.reset("Intro\n\n# Plan\n\nBuy **bread** and milk\n")
  assert.deepEqual(whole(editor), { text: "Intro\nPlan\nBuy bread and milk", caret: 20 })
  view.reset("")
  assert.equal(whole(editor).caret, 0)
})

test("LIVE-EDIT-006 an item hangs one step under the item it belongs to, and a paragraph under none stands by itself", () => {
  const item = (indent: number) => ({ type: "p", indent, listStyleType: "disc", children: [{ text: "x" }] })
  const paragraph = (indent?: number) => ({ type: "p", ...indent && { indent }, children: [{ text: "x" }] })
  const depths = (nodes: TElement[]) => hung(nodes).map(node => (node as TElement).indent ?? 0)
  assert.deepEqual(depths([item(1), item(2), item(4), item(2), item(1)]), [1, 2, 3, 2, 1])
  assert.deepEqual(depths([item(3), item(3), item(2)]), [1, 1, 1])
  assert.deepEqual(depths([item(1), paragraph(2), item(2), paragraph(1), item(2)]), [1, 2, 2, 0, 1])
  assert.deepEqual(depths([paragraph(1), paragraph(), item(1)]), [0, 0, 1])
})

test("LIVE-EDIT-006 items under one that leaves its list hang from what is above them", () => {
  const { editor, view } = open("1. First\n   - under\n     - deeper\n2. Second\n")
  editor.tf.select(editor.api.start([0])!)
  editor.tf.deleteBackward("character")
  view.take()
  assert.deepEqual(outline(editor.children), ["p  false ", "p disc false 1", "p disc false 2", "p decimal false 1"])
  assert.match(view.text, /^First\n\n *- under\n *- deeper\n[^]*2\. Second\n$/)
  assert.deepEqual(view.problems(), [])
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

test("LIVE-EDIT-008 code block carets distinguish end of one line from start of the next", () => {
  const fenced = "```js\nfoo\n\nbar\n```\n"
  const { view } = open(fenced)
  const endOfFoo = view.placeOf({ path: [0, 0, 0], offset: 3 })
  const emptyLine = view.placeOf({ path: [0, 1, 0], offset: 0 })
  const startOfBar = view.placeOf({ path: [0, 2, 0], offset: 0 })
  assert.ok(endOfFoo < emptyLine, `expected endOfFoo (${endOfFoo}) < emptyLine (${emptyLine})`)
  assert.ok(emptyLine < startOfBar, `expected emptyLine (${emptyLine}) < startOfBar (${startOfBar})`)
  assert.deepEqual(view.pointAt(endOfFoo), { path: [0, 0, 0], offset: 3 })
  assert.deepEqual(view.pointAt(emptyLine), { path: [0, 1, 0], offset: 0 })
  assert.deepEqual(view.pointAt(startOfBar), { path: [0, 2, 0], offset: 0 })

  const indented = "    alpha\n    beta\n"
  const { view: indentedView } = open(indented)
  const endAlpha = indentedView.placeOf({ path: [0, 0, 0], offset: 5 })
  const startBeta = indentedView.placeOf({ path: [0, 1, 0], offset: 0 })
  assert.ok(endAlpha < startBeta, `expected endAlpha (${endAlpha}) < startBeta (${startBeta})`)
  assert.deepEqual(indentedView.pointAt(endAlpha), { path: [0, 0, 0], offset: 5 })
  assert.deepEqual(indentedView.pointAt(startBeta), { path: [0, 1, 0], offset: 0 })
})

test("LIVE-EDIT-008 link definition carets map to exact offsets instead of line start", () => {
  const text = "[r]: https://a.b\n"
  const { view } = open(text)
  for (const offset of [0, 4, 8, 16]) {
    const place = view.placeOf({ path: [0, 0], offset })
    assert.equal(place, offset)
    assert.deepEqual(view.pointAt(place), { path: [0, 0], offset })
  }
})

test("LIVE-EDIT-006 editing a paragraph with a bare URL and a described link to the same URL leaves the described link intact", () => {
  const text = "https://a.b and [visit https://a.b now](https://a.b)\n"
  const { editor, view } = open(text)
  // Edit inside the described link label — must not strip words out of it.
  const [leaf, path] = [...editor.api.nodes({ at: [], match: node => String((node as { text?: unknown }).text).includes("visit https://a.b now") })].at(-1)!
  const offset = (leaf as { text: string }).text.length
  editor.tf.select({ path, offset })
  editor.tf.insertText("!")
  view.take()
  assert.equal(view.text, "https://a.b and [visit https://a.b now!](https://a.b)\n")
  assert.deepEqual(view.problems(), [])
})

test("LIVE-EDIT-006 typing at the edge of a link whose URL label is partly bold keeps the bold mark", () => {
  const text = "[https://**a.b**](https://a.b)\n"
  const { editor, view } = open(text)
  const [leaf, path] = [...editor.api.nodes({ at: [], match: node => String((node as { text?: unknown }).text) === "https://" })].at(-1)!
  assert.ok(leaf)
  editor.tf.select({ path, offset: 0 })
  editor.tf.insertText("see ")
  view.take()
  assert.equal(view.text, "see [https://**a.b**](https://a.b)\n")
  assert.deepEqual(view.problems(), [])
})


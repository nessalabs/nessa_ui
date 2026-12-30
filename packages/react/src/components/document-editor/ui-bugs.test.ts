import assert from "node:assert/strict"
import { test } from "node:test"
import { upsertLink } from "@platejs/link"
import { createSlateEditor } from "platejs"
import type { PlateEditor } from "platejs/react"
import * as Y from "yjs"
import { applyTextStyle, bindToolbarPanelDismiss, isAllowedLinkUrl, listedPlugins, parseEditableLinkUrl } from "../document-editor"
import { LiveBinding } from "../live-document-editor"
import { liveStart, liveStep } from "./live/live-state"
import { livePlugins } from "./live/syntax"
import { markdownRoot, type DocSession, type DocSessionListener } from "./live/session"
import { activeCellIndex, activeRowIndex } from "./table"

test("parseEditableLinkUrl accepts http, https, mailto, and tel URLs and rejects unsafe or empty values", () => {
  assert.equal(parseEditableLinkUrl("https://example.com/docs"), "https://example.com/docs")
  assert.equal(parseEditableLinkUrl("  http://example.com  "), "http://example.com/")
  assert.equal(parseEditableLinkUrl("mailto:team@example.com"), "mailto:team@example.com")
  assert.equal(parseEditableLinkUrl("tel:+15551234567"), "tel:+15551234567")

  assert.equal(parseEditableLinkUrl(""), undefined)
  assert.equal(parseEditableLinkUrl("   "), undefined)
  assert.equal(parseEditableLinkUrl("javascript:alert(1)"), undefined)
  assert.equal(parseEditableLinkUrl("data:text/html,hi"), undefined)
  assert.equal(parseEditableLinkUrl("mailto:"), undefined)
  assert.equal(parseEditableLinkUrl("tel:   "), undefined)
  assert.equal(parseEditableLinkUrl("not a url"), undefined)
})

test("applyTextStyle strips list attributes when converting a list item to heading, quote, or paragraph", () => {
  const editor = createSlateEditor({
    plugins: listedPlugins(livePlugins) as never,
    value: [
      {
        type: "p",
        listStyleType: "todo",
        indent: 2,
        checked: true,
        listStart: 3,
        listRestart: 5,
        listRestartPolite: 7,
        children: [{ text: "Item" }],
      },
    ],
  }) as unknown as PlateEditor

  editor.tf.select(editor.api.start([0]))
  applyTextStyle(editor, "h2")

  const block = editor.children[0] as Record<string, unknown>
  assert.equal(block.type, "h2")
  assert.equal(block.listStyleType, undefined)
  assert.equal(block.indent, undefined)
  assert.equal(block.checked, undefined)
  assert.equal(block.listStart, undefined)
  assert.equal(block.listRestart, undefined)
  assert.equal(block.listRestartPolite, undefined)
})

test("activeCellIndex and activeRowIndex guard against disconnected or invalid table cells", () => {
  assert.equal(activeCellIndex({ isConnected: true, cellIndex: 2 }), 2)
  assert.equal(activeCellIndex({ isConnected: false, cellIndex: 2 }), undefined)
  assert.equal(activeCellIndex({ isConnected: true, cellIndex: -1 }), undefined)
  assert.equal(activeCellIndex(undefined), undefined)

  assert.equal(activeRowIndex({ isConnected: true, parentElement: { rowIndex: 1 } }), 1)
  assert.equal(activeRowIndex({ isConnected: false, parentElement: { rowIndex: 1 } }), undefined)
  assert.equal(activeRowIndex({ isConnected: true, parentElement: { rowIndex: -1 } }), undefined)
  assert.equal(activeRowIndex({ isConnected: true, parentElement: null }), undefined)
  assert.equal(activeRowIndex(undefined), undefined)
})

test("liveStep treats redundant composing=false as a no-op and schedules waiting updates when composing ends", () => {
  const [opened] = liveStep(liveStart, {
    type: "joined",
    joined: { writer: 1, canWrite: true, startOver: false, update: new Uint8Array() },
  })
  const [same, noEffects] = liveStep(opened, { type: "composing", composing: false })
  assert.equal(same, opened)
  assert.deepEqual(noEffects, [])

  const [composing] = liveStep(opened, { type: "composing", composing: true })
  const [queued] = liveStep(composing, { type: "changed", update: new Uint8Array([1]) })
  assert.equal(queued.waiting.length, 1)

  const [resumed, effects] = liveStep(queued, { type: "composing", composing: false })
  assert.equal(resumed.composing, false)
  assert.deepEqual(effects, [{ do: "schedule" }])
})

function makeLiveEditorWithDom() {
  const listeners = new Map<string, Set<(event: Event) => void>>()
  const page = {
    addEventListener(type: string, fn: (event: Event) => void) {
      let set = listeners.get(type)
      if (!set) {
        set = new Set()
        listeners.set(type, set)
      }
      set.add(fn)
    },
    removeEventListener(type: string, fn: (event: Event) => void) {
      listeners.get(type)?.delete(fn)
    },
    dispatch(type: string) {
      for (const fn of listeners.get(type) ?? []) fn({ type } as Event)
    },
    ownerDocument: { activeElement: null, getSelection: () => null },
  }
  const editor = createSlateEditor({
    plugins: listedPlugins(livePlugins) as never,
    value: [{ type: "p", children: [{ text: "hello" }] }],
  }) as unknown as PlateEditor
  ;(editor.api as unknown as { toDOMNode: () => unknown }).toDOMNode = () => page
  return { editor, page, listeners }
}

function makeFakeSession() {
  let activeListener: DocSessionListener | undefined
  const session: DocSession = {
    open(listener) {
      activeListener = listener
      return {
        change() {},
        presence() {},
        leave() {
          activeListener = undefined
        },
      }
    },
  }
  return {
    session,
    listener: () => activeListener,
  }
}

test("LiveBinding.open restores editor transforms on cleanup so StrictMode remounts never double-wrap insertFragment", () => {
  const { editor } = makeLiveEditorWithDom()
  const { session } = makeFakeSession()
  const origUndo = editor.undo
  const origRedo = editor.redo
  const origTfUndo = editor.tf.undo
  const origTfRedo = editor.tf.redo
  const origWithNewBatch = editor.tf.withNewBatch
  const origInsertFragment = editor.tf.insertFragment

  const binding = new LiveBinding(session, "hello")
  let firstCalls = 0
  const close1 = binding.open(editor, {
    pictureLeftOut: () => { firstCalls += 1 },
    markdownChanged: () => {},
  })
  close1()

  assert.equal(editor.undo, origUndo)
  assert.equal(editor.redo, origRedo)
  assert.equal(editor.tf.undo, origTfUndo)
  assert.equal(editor.tf.redo, origTfRedo)
  assert.equal(editor.tf.withNewBatch, origWithNewBatch)
  assert.equal(editor.tf.insertFragment, origInsertFragment)

  let secondCalls = 0
  const close2 = binding.open(editor, {
    pictureLeftOut: () => { secondCalls += 1 },
    markdownChanged: () => {},
  })
  editor.tf.insertFragment([{ type: "img", url: "data:image/png;base64,AAAA", children: [{ text: "" }] }] as never)
  assert.equal(firstCalls, 0)
  assert.equal(secondCalls, 1)

  close2()
  assert.equal(editor.tf.insertFragment, origInsertFragment)
})

test("LiveBinding.open clears composing on compositioncancel and blur so remote updates are not stuck", () => {
  const { editor, page } = makeLiveEditorWithDom()
  const { session, listener } = makeFakeSession()
  const binding = new LiveBinding(session, "hello")
  const close = binding.open(editor, {
    pictureLeftOut: () => {},
    markdownChanged: () => {},
  })

  const doc = new Y.Doc()
  doc.getText(markdownRoot).insert(0, "hello")
  listener()!.joined({
    writer: 1,
    canWrite: true,
    startOver: false,
    update: Y.encodeStateAsUpdate(doc),
  })

  const prevRaf = globalThis.requestAnimationFrame
  const prevCancel = globalThis.cancelAnimationFrame
  const frames: FrameRequestCallback[] = []
  globalThis.requestAnimationFrame = (cb) => {
    frames.push(cb)
    return frames.length
  }
  globalThis.cancelAnimationFrame = () => {}

  try {
    // compositionstart -> remote change waits -> compositioncancel schedules frame and applies update
    page.dispatch("compositionstart")
    const update1 = new Y.Doc()
    Y.applyUpdate(update1, Y.encodeStateAsUpdate(doc))
    update1.getText(markdownRoot).insert(5, " world")
    listener()!.changed(Y.encodeStateAsUpdate(update1, Y.encodeStateVector(doc)))
    assert.equal(frames.length, 0)

    page.dispatch("compositioncancel")
    assert.equal(frames.length, 1)
    frames.shift()!(0)
    assert.equal(binding.markdown, "hello world")

    // compositionstart -> remote change waits -> blur schedules frame and applies update
    page.dispatch("compositionstart")
    const update2 = new Y.Doc()
    Y.applyUpdate(update2, Y.encodeStateAsUpdate(update1))
    update2.getText(markdownRoot).insert(11, "!")
    listener()!.changed(Y.encodeStateAsUpdate(update2, Y.encodeStateVector(update1)))
    assert.equal(frames.length, 0)

    page.dispatch("blur")
    assert.equal(frames.length, 1)
    frames.shift()!(0)
    assert.equal(binding.markdown, "hello world!")
  } finally {
    globalThis.requestAnimationFrame = prevRaf
    globalThis.cancelAnimationFrame = prevCancel
    close()
  }
})

test("bindToolbarPanelDismiss closes on outside pointerdown and non-composing Escape and cleans up listeners", () => {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>()
  const owner = {
    addEventListener(type: string, fn: EventListenerOrEventListenerObject) {
      let set = listeners.get(type)
      if (!set) {
        set = new Set()
        listeners.set(type, set)
      }
      set.add(fn)
    },
    removeEventListener(type: string, fn: EventListenerOrEventListenerObject) {
      listeners.get(type)?.delete(fn)
    },
  }
  const insideNode = {} as Node
  const outsideNode = {} as Node
  const toolbar = { contains: (target: Node | null) => target === insideNode }

  let escaped = 0
  let outside = 0
  const unbind = bindToolbarPanelDismiss(owner, () => toolbar, () => { escaped += 1 }, () => { outside += 1 })

  const dispatch = (type: string, event: object) => {
    for (const fn of listeners.get(type) ?? []) {
      if (typeof fn === "function") fn(event as Event)
    }
  }

  // Click inside toolbar does not dismiss
  dispatch("pointerdown", { target: insideNode })
  assert.equal(outside, 0)

  // Click outside toolbar dismisses
  dispatch("pointerdown", { target: outsideNode })
  assert.equal(outside, 1)

  // Escape while composing does not dismiss
  let prevented = 0
  let stopped = 0
  dispatch("keydown", {
    key: "Escape",
    isComposing: true,
    preventDefault: () => { prevented += 1 },
    stopPropagation: () => { stopped += 1 },
  })
  assert.equal(escaped, 0)
  assert.equal(prevented, 0)
  assert.equal(stopped, 0)

  // Escape outside composing dismisses and stops propagation
  dispatch("keydown", {
    key: "Escape",
    isComposing: false,
    preventDefault: () => { prevented += 1 },
    stopPropagation: () => { stopped += 1 },
  })
  assert.equal(escaped, 1)
  assert.equal(prevented, 1)
  assert.equal(stopped, 1)

  // Cleanup removes listeners
  unbind()
  dispatch("pointerdown", { target: outsideNode })
  dispatch("keydown", { key: "Escape", isComposing: false, preventDefault() {}, stopPropagation() {} })
  assert.equal(outside, 1)
  assert.equal(escaped, 1)
})

test("listedPlugins LinkPlugin accepts tel: and mailto: URLs via upsertLink", () => {
  const editor = createSlateEditor({
    plugins: listedPlugins(livePlugins) as never,
    value: [{ type: "p", children: [{ text: "Call us" }] }],
  }) as unknown as PlateEditor

  editor.tf.select({ anchor: { path: [0, 0], offset: 0 }, focus: { path: [0, 0], offset: 7 } })
  assert.equal(upsertLink(editor, { url: "tel:+15551234567" }), true)
  const linkNode = (editor.children[0] as { children: { type?: string; url?: string }[] }).children.find(
    (child) => child.type === "a",
  )
  assert.equal(linkNode?.url, "tel:+15551234567")

  assert.equal(upsertLink(editor, { url: "mailto:team@example.com" }), true)
  const mailNode = (editor.children[0] as { children: { type?: string; url?: string }[] }).children.find(
    (child) => child.type === "a",
  )
  assert.equal(mailNode?.url, "mailto:team@example.com")

  assert.equal(isAllowedLinkUrl("/docs"), true)
  assert.equal(isAllowedLinkUrl("#section"), true)
  assert.equal(isAllowedLinkUrl("./guide"), true)
  assert.equal(isAllowedLinkUrl("../parent"), true)
  assert.equal(isAllowedLinkUrl("tel:+15551234567"), true)
  assert.equal(isAllowedLinkUrl("//evil.example/x"), false)
  assert.equal(isAllowedLinkUrl("javascript:alert(1)"), false)
})

/** @responsibility Verifies that observeSize reports every way an element's size can change, once per frame, and stops cleanly. */

import assert from "node:assert/strict"
import test from "node:test"

import {
  changesOnlyStyle,
  laysOut,
  observeSize,
  type SizeChanges,
} from "./size-observer"

/**
 * A window with hand-driven observers, fonts and frames, so each trigger can
 * be fired on its own and the frame it lands in run on demand.
 */
function fakeWindow() {
  const resizeObservers: FakeResizeObserver[] = []
  const mutationObservers: FakeMutationObserver[] = []
  let frames = new Map<number, () => void>()
  let nextFrame = 1

  class FakeResizeObserver {
    observed = new Set<unknown>()
    disconnected = false
    constructor(readonly callback: () => void) {
      resizeObservers.push(this)
    }
    observe(target: unknown) {
      this.observed.add(target)
    }
    unobserve(target: unknown) {
      this.observed.delete(target)
    }
    disconnect() {
      this.observed.clear()
      this.disconnected = true
    }
  }

  class FakeMutationObserver {
    target: unknown = null
    init: MutationObserverInit | null = null
    pending = 0
    /** Typed records queued besides the `pending` untyped ones. */
    queued: Partial<MutationRecord>[] = []
    disconnected = false
    constructor(readonly callback: (records: MutationRecord[]) => void) {
      mutationObservers.push(this)
    }
    trigger(records: Partial<MutationRecord>[] = [{ type: "childList" }]) {
      this.callback(records as MutationRecord[])
    }
    observe(target: unknown, init: MutationObserverInit) {
      this.target = target
      this.init = init
    }
    takeRecords() {
      const taken = this.pending
      this.pending = 0
      return [...this.queued.splice(0), ...Array.from({ length: taken })]
    }
    disconnect() {
      this.disconnected = true
    }
  }

  let resolveReady: () => void = () => {}
  const fonts = Object.assign(new EventTarget(), {
    status: "loading" as FontFaceSetLoadStatus,
    ready: new Promise<void>((resolve) => {
      resolveReady = resolve
    }),
  })

  const view = {
    ResizeObserver: FakeResizeObserver,
    MutationObserver: FakeMutationObserver,
    requestAnimationFrame(callback: () => void) {
      const id = nextFrame++
      frames.set(id, callback)
      return id
    },
    cancelAnimationFrame(id: number) {
      frames.delete(id)
    },
    setTimeout,
    clearTimeout,
  }
  const document = { defaultView: view, fonts }
  const element = Object.assign(new EventTarget(), {
    ownerDocument: document,
  }) as unknown as Element

  return {
    element,
    fonts,
    resolveReady: () => resolveReady(),
    resizeObserver: () => resizeObservers[0]!,
    mutationObserver: () => mutationObservers[0]!,
    pendingFrames: () => frames.size,
    /** Runs every frame scheduled so far, as the browser would next frame. */
    runFrame() {
      const due = frames
      frames = new Map()
      for (const callback of due.values()) callback()
    },
  }
}

/** Each report's causes, sorted and joined: "content+fonts". */
function label(changes: SizeChanges) {
  return [...changes].sort().join("+")
}

function record() {
  const causes: string[] = []
  return { causes, onChange: (changes: SizeChanges) => causes.push(label(changes)) }
}

test("a box resize is reported at once, in the frame it is laid out", () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  observeSize(env.element, onChange)

  assert.ok(env.resizeObserver().observed.has(env.element))
  env.resizeObserver().callback()

  assert.deepEqual(causes, ["resize"])
  assert.equal(env.pendingFrames(), 0)
})

test("a content change is reported on the next frame", () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  observeSize(env.element, onChange)

  const mutations = env.mutationObserver()
  assert.equal(mutations.target, env.element)
  assert.equal(mutations.init?.childList, true)
  assert.equal(mutations.init?.subtree, true)
  assert.equal(mutations.init?.characterData, true)
  assert.equal(mutations.init?.attributes, true)
  assert.equal(mutations.init?.attributeFilter, undefined)

  mutations.trigger()
  assert.deepEqual(causes, [])
  env.runFrame()
  assert.deepEqual(causes, ["content"])
})

test("a web font finishing its load is reported", () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  observeSize(env.element, onChange)

  env.fonts.dispatchEvent(new Event("loadingdone"))
  env.runFrame()

  assert.deepEqual(causes, ["fonts"])
})

test("the document's fonts settling is reported once", async () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  observeSize(env.element, onChange)

  env.resolveReady()
  await Promise.resolve()
  env.runFrame()

  assert.deepEqual(causes, ["fonts"])
})

test("a burst of changes in one frame is measured once, with every cause it held", () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  observeSize(env.element, onChange)

  env.mutationObserver().trigger()
  env.mutationObserver().trigger()
  env.fonts.dispatchEvent(new Event("loadingdone"))
  env.mutationObserver().trigger()
  assert.equal(env.pendingFrames(), 1)

  env.runFrame()
  // A font landing beside a content change is not folded into it: a caller
  // that rewraps text for fonts still sees it.
  assert.deepEqual(causes, ["content+fonts"])

  env.fonts.dispatchEvent(new Event("loadingdone"))
  env.runFrame()
  assert.deepEqual(causes, ["content+fonts", "fonts"])
})

test("what the measurement writes into the subtree is not reported back", () => {
  const env = fakeWindow()
  const mutations = () => env.mutationObserver()
  const causes: string[] = []
  observeSize(env.element, (changes) => {
    causes.push(label(changes))
    // The measurement moves something inside the element.
    mutations().pending += 1
  })

  env.resizeObserver().callback()
  assert.equal(mutations().pending, 0)

  mutations().trigger()
  env.runFrame()
  assert.equal(mutations().pending, 0)
  assert.deepEqual(causes, ["resize", "content"])
})

test("further boxes are followed, and collected again after content changes", () => {
  const env = fakeWindow()
  const first = { name: "first" }
  const second = { name: "second" }
  let rows: object[] = [first]
  observeSize(env.element, () => {}, {
    boxes: () => rows as unknown as Element[],
  })
  const observed = () => env.resizeObserver().observed

  assert.deepEqual([...observed()], [env.element, first])

  rows = [second]
  env.mutationObserver().trigger()
  env.runFrame()
  assert.deepEqual([...observed()], [env.element, second])
})

test("an element can be left out while its boxes, content and fonts are followed", () => {
  const env = fakeWindow()
  const row = { name: "row" }
  const { causes, onChange } = record()
  observeSize(env.element, onChange, {
    observeElement: false,
    boxes: () => [row] as unknown as Element[],
  })

  assert.deepEqual([...env.resizeObserver().observed], [row])
  env.mutationObserver().trigger()
  env.runFrame()
  env.fonts.dispatchEvent(new Event("loadingdone"))
  env.runFrame()
  assert.deepEqual(causes, ["content", "fonts"])
})

test("a box the report adds itself is followed from the next frame, never inside the report", () => {
  const env = fakeWindow()
  const first = { name: "first" }
  const added = { name: "added" }
  let rows: object[] = [first]
  const causes: string[] = []
  observeSize(
    env.element,
    (changes) => {
      causes.push(label(changes))
      // The measurement draws a row: its own insertion, not a change to report.
      rows = [first, added]
      env.mutationObserver().queued.push({ type: "childList" })
    },
    { observeElement: false, boxes: () => rows as unknown as Element[] },
  )
  const observed = () => [...env.resizeObserver().observed]

  env.resizeObserver().callback()
  assert.deepEqual(observed(), [first])
  env.runFrame()
  assert.deepEqual(observed(), [first, added])
  // Collecting the boxes is not a report: the new box reports for itself.
  assert.deepEqual(causes, ["resize"])
})

test("stopping tears everything down and reports nothing after", async () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  const stop = observeSize(env.element, onChange)

  env.mutationObserver().trigger()
  assert.equal(env.pendingFrames(), 1)
  stop()

  assert.equal(env.pendingFrames(), 0)
  assert.equal(env.resizeObserver().disconnected, true)
  assert.equal(env.mutationObserver().disconnected, true)
  assert.equal(env.resizeObserver().observed.size, 0)

  env.fonts.dispatchEvent(new Event("loadingdone"))
  env.resolveReady()
  await Promise.resolve()
  env.resizeObserver().callback()
  env.runFrame()
  // Past the fallback timer too: nothing reports after stopping.
  await new Promise((resolve) => setTimeout(resolve, 150))
  assert.deepEqual(causes, [])
  assert.doesNotThrow(stop)
})

test("without a window, as on a server, nothing is observed and stopping is safe", () => {
  const { causes, onChange } = record()
  const detached = { ownerDocument: { defaultView: null } } as unknown as Element
  const bare = {} as unknown as Element

  const stopDetached = observeSize(detached, onChange)
  const stopBare = observeSize(bare, onChange)

  assert.doesNotThrow(stopDetached)
  assert.doesNotThrow(stopBare)
  assert.deepEqual(causes, [])
})

test("a window missing one API still uses the others", () => {
  const env = fakeWindow()
  const view = env.element.ownerDocument.defaultView as unknown as Record<string, unknown>
  delete view.ResizeObserver
  const { causes, onChange } = record()
  const stop = observeSize(env.element, onChange)

  env.mutationObserver().trigger()
  env.runFrame()
  assert.deepEqual(causes, ["content"])
  stop()
})

test("a font set that has already settled schedules nothing on subscribing", async () => {
  const env = fakeWindow()
  env.fonts.status = "loaded"
  env.resolveReady()
  const { causes, onChange } = record()
  observeSize(env.element, onChange)

  await Promise.resolve()
  await Promise.resolve()
  assert.equal(env.pendingFrames(), 0)
  assert.deepEqual(causes, [])
})

test("a batch of only ignored mutations is not reported", () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  observeSize(env.element, onChange, {
    ignoreMutation: (record) => record.attributeName === "style",
  })

  env.mutationObserver().trigger([{ type: "attributes", attributeName: "style" }])
  assert.equal(env.pendingFrames(), 0)

  env.mutationObserver().trigger([
    { type: "attributes", attributeName: "style" },
    { type: "childList" },
  ])
  env.runFrame()
  assert.deepEqual(causes, ["content"])
})

test("a style change counts as positioning only when nothing else changed", () => {
  const styled = (style: string) =>
    ({ getAttribute: (name: string) => (name === "style" ? style : null) }) as Element
  const change = (oldValue: string, now: string, attributeName = "style") =>
    ({
      type: "attributes",
      attributeName,
      oldValue,
      target: styled(now),
    }) as unknown as MutationRecord

  const moved = change(
    "font-size: 14px; transform: translate(0px, 0px);",
    "font-size: 14px; transform: translate(4px, 8px);",
  )
  assert.equal(changesOnlyStyle(moved, ["transform"]), true)

  const resized = change(
    "font-size: 14px; transform: translate(0px, 0px);",
    "font-size: 18px; transform: translate(4px, 8px);",
  )
  assert.equal(changesOnlyStyle(resized, ["transform"]), false)

  assert.equal(changesOnlyStyle(change("", "", "class"), ["transform"]), false)
})

test("a style change is split into declarations the way CSS reads them", () => {
  const change = (oldValue: string, now: string) =>
    ({
      type: "attributes",
      attributeName: "style",
      oldValue,
      target: { getAttribute: () => now },
    }) as unknown as MutationRecord

  // A semicolon inside a quoted value or a function does not end it.
  assert.equal(
    changesOnlyStyle(
      change('content: "a;left: 1px"; left: 0px;', 'content: "b;left: 1px"; left: 4px;'),
      ["left"],
    ),
    false,
  )
  assert.equal(
    changesOnlyStyle(
      change('background: url("x;y"); left: 0px;', 'background: url("x;y"); left: 4px;'),
      ["left"],
    ),
    true,
  )
  // Standard names ignore case; custom properties do not.
  assert.equal(changesOnlyStyle(change("LEFT: 0px;", "left: 4px;"), ["left"]), true)
  assert.equal(changesOnlyStyle(change("--X: 0;", "--X: 1;"), ["--x"]), false)
})

test("any attribute change is reported, accessibility state included", () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  observeSize(env.element, onChange)

  // A variant can lay out on `aria-pressed` as readily as on `data-state`.
  env.mutationObserver().trigger([{ type: "attributes", attributeName: "aria-pressed" }])
  env.runFrame()
  env.mutationObserver().trigger([{ type: "attributes", attributeName: "data-state" }])
  env.runFrame()
  assert.deepEqual(causes, ["content", "content"])
})

test("content settling with no DOM change is reported, until stopped", () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  const stop = observeSize(env.element, onChange)

  env.element.dispatchEvent(new Event("load"))
  env.runFrame()
  env.element.dispatchEvent(new Event("transitionend"))
  env.element.dispatchEvent(new Event("animationend"))
  env.runFrame()
  assert.deepEqual(causes, ["content", "content"])

  stop()
  env.element.dispatchEvent(new Event("transitionend"))
  assert.equal(env.pendingFrames(), 0)
})

test("a transition that only repaints is not reported", () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  observeSize(env.element, onChange)
  const ended = (propertyName: string) =>
    Object.assign(new Event("transitionend"), { propertyName })

  env.element.dispatchEvent(ended("background-color"))
  env.element.dispatchEvent(ended("opacity"))
  assert.equal(env.pendingFrames(), 0)

  env.element.dispatchEvent(ended("height"))
  env.runFrame()
  assert.deepEqual(causes, ["content"])
})

test("a report is flushed without a frame when none comes", async () => {
  const env = fakeWindow()
  const { causes, onChange } = record()
  observeSize(env.element, onChange)

  env.mutationObserver().trigger()
  // No frame is ever run here: the fallback timer flushes on its own.
  await new Promise((resolve) => setTimeout(resolve, 150))
  assert.deepEqual(causes, ["content"])
  // The frame it was also waiting on was cancelled, not left to run.
  assert.equal(env.pendingFrames(), 0)
  env.runFrame()
  assert.deepEqual(causes, ["content"])
})

test("only a window with ResizeObserver counts as laying boxes out", () => {
  const element = (view: object | null) =>
    ({ ownerDocument: { defaultView: view } }) as unknown as Element
  assert.equal(laysOut(element({ ResizeObserver: class {} })), true)
  // jsdom: a window and a DOM, but every box reads as zero.
  assert.equal(laysOut(element({ MutationObserver: class {} })), false)
  // A document without a view, as from a server render or a template.
  assert.equal(laysOut(element(null)), false)
})

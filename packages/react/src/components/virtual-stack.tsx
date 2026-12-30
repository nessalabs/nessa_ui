"use client"

import * as React from "react"
import { flushSync } from "react-dom"

import { KeptRow, keptStore, pruneKept } from "@/lib/kept-state"
import { NearScreenRoot } from "@/lib/near-screen"
import { holdSizes, releaseSizes, sizeHolders } from "@/lib/size-holders"
import { observeSize } from "@/lib/size-observer"
import { cn } from "@/lib/utils"
import {
  anchorAt,
  estimateFrom,
  growWindow,
  layoutWindow,
  settleWindow,
  spaceFor,
  type WindowAnchor,
  type WindowLayout,
  type WindowRange,
} from "@/lib/virtual-window"

export interface VirtualStackProps<T> {
  items: readonly T[]
  /** A key that stays with the item when items are added before or after it. */
  getKey: (item: T) => string
  children: (item: T, index: number) => React.ReactNode
  /**
   * The element that scrolls. The stack sits anywhere inside it, with other
   * content above and below.
   */
  scrollRef: React.RefObject<HTMLElement | null>
  /** Space between rows, in CSS pixels. Defaults to 0. */
  gap?: number
  /**
   * Height assumed for a row not drawn yet. Defaults to the mean of the rows
   * measured so far, or 120 before any.
   */
  estimate?: number
  /** How far past each edge of the screen rows are drawn, in CSS pixels. Defaults to one screen. */
  overscan?: number
  /**
   * How close to the scroller's end, in CSS pixels, a reader must stop to
   * follow it: while following, rows growing or arriving keep the end shown.
   * Defaults to 24.
   */
  followWithin?: number
  /** Asked before keeping the end shown: true holds the reader's place instead, for now. */
  holdEnd?: () => boolean
  /** Told when the reader starts or stops following the end. */
  onFollowingChange?: (following: boolean) => void
  /**
   * Told after each pass that settles the rows: the stack's height, and so how
   * far the end is, may have changed. It can be called inside a resize report,
   * so it only schedules work; changing layout there is what WebKit reports as
   * a ResizeObserver loop.
   */
  onLayout?: () => void
  /** Commands for the host: whether the reader follows the end, and taking them there. */
  handleRef?: React.Ref<VirtualStackHandle>
  /**
   * The key of a row getting longer at its top: its own earlier part is being
   * read in above what is shown. While set, that row is held by its bottom
   * when it is what the reader is looking at.
   */
  growsUp?: string | null
  /**
   * Rows that stand for the same thing share a group: a stand-in for
   * something not read yet, and the rows drawn once it is. When the row the
   * reader is looking at leaves, the first row of its group takes its place.
   */
  getGroup?: (item: T) => string | undefined
  /** Keys that stay drawn wherever the reader scrolls. */
  keep?: readonly string[]
  /** Draw every row; the same surface, for full browser find or printing. */
  virtualize?: boolean
  className?: string
  rowClassName?: string
  /**
   * Where measured row heights are kept, by key. Pass one that outlives the
   * stack (per list, such as per conversation) so opening the list again
   * places every row at its real height at once. The stack adds and
   * replaces sizes and clears them when the width changes; the host bounds it.
   * One mounted stack writes a store at a time: a stack given a store another
   * mounted stack holds (the same list open twice, at two widths) measures
   * into its own store for as long as it is mounted.
   */
  sizes?: Map<string, number>
  /** Development-only bounded trace at window.__nessaVirtualStack, removed on unmount. */
  debug?: boolean
}

/** What a host can ask of a VirtualStack. */
export interface VirtualStackHandle {
  /** Whether the reader is following the end of the scroller. */
  following(): boolean
  /**
   * Runs a layout pass now: notes a reader's move the scroll event has not
   * reported yet, and keeps the end shown when following.
   */
  settle(): void
  /** Makes the reader follow the end again, as a return to the latest does once it lands. */
  follow(): void
  /**
   * Decides from where the reader is now whether they follow the end,
   * without moving: after something the host held still has finished.
   */
  recheck(): void
}

const fallbackEstimate = 120
/**
 * A row read again within this many pixels keeps its size. Far down a long
 * list the browser's box reads round differently as the rows above move,
 * and a size that changes on every read would lay the stack out forever.
 */
const sizeTolerance = 0.5
/** Rows drawn from the end before there is a screen to draw for. */
const tailRows = 24
/** The most rows a selection keeps drawn between its two ends. */
const selectionSpan = 400
/** Most rows drawn looking for the next control Tab can reach. */
const tabReach = 512

interface Drawn {
  readonly first: string | null
  readonly last: string | null
}

type TraceEvent = Record<string, number | string | boolean>

interface Held {
  /** The row holding keyboard focus. */
  readonly focus: string | null
  /** The rows a text selection spans. */
  readonly selection: readonly string[]
  /** Rows drawn past the range so Tab can reach their controls. */
  readonly extra: readonly string[]
}

const tabCandidates =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

/** The controls under `root` that Tab actually stops on: not disabled, not taken out with a negative tabindex (a roving group's other options), and shown. */
function tabStops(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(tabCandidates)].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.closest("[inert]") &&
      element.getClientRects().length > 0,
  )
}

/**
 * Screen pixels per layout pixel inside `element`: 1 unless an ancestor is
 * transformed (scaled), as an opening dialog is for a moment.
 */
function paintScale(element: HTMLElement): number {
  const painted = element.getBoundingClientRect().height
  if (element.offsetHeight === 0 || painted === 0) return 1
  const scale = painted / element.offsetHeight
  // offsetHeight is whole pixels: within a percent is rounding, not a scale.
  return Math.abs(scale - 1) < 0.01 ? 1 : scale
}

function rowKey(node: Node | null, stack: HTMLElement): string | null {
  let at: Node | null = node
  while (at && at !== stack) {
    if (at instanceof HTMLElement && at.parentElement === stack && at.dataset.virtualRow !== undefined)
      return at.dataset.key ?? null
    at = at.parentNode
  }
  return null
}

/** Whether a layout pass must reset the virtual floor to 0 before measuring scrollHeight. */
export function shouldResetVirtualFloor(cause: string, changed: boolean, floorTop: number): boolean {
  return floorTop !== 0 && (changed || cause !== "scroll")
}

/** The one mounted stack writing each host size store. */
const heldSizes = sizeHolders<Map<string, number>, object>()

/**
 * A column of rows of any height inside a scroller that draws only the rows
 * near the screen. Rows are measured as they are drawn and stand-in space
 * keeps the scroll height for the rest.
 *
 * Whatever changes (rows measured, rows added above, a row growing), the row
 * the reader is looking at stays where it was on screen, unless the host says
 * the reader is following the end, which then stays shown. A focused row, the
 * rows a text selection spans, and any `keep` keys stay drawn.
 *
 * Offscreen rows are unmounted. What the reader chose inside a row (a trace
 * opened, a page turned) survives that when the row's components hold it
 * with `useKeptState`: the stack keeps it by row key while the row is listed.
 * Anything else durable belongs to the host. The browser's own find only sees
 * drawn rows; pass `virtualize={false}` where that matters more than the cost
 * of drawing everything.
 */
export function VirtualStack<T>({
  items,
  getKey,
  children,
  scrollRef,
  gap = 0,
  estimate,
  overscan,
  followWithin = 24,
  holdEnd,
  onFollowingChange,
  onLayout,
  handleRef,
  growsUp = null,
  getGroup,
  keep,
  sizes,
  virtualize = true,
  className,
  rowClassName,
  debug = false,
}: VirtualStackProps<T>) {
  const stackRef = React.useRef<HTMLDivElement | null>(null)
  const floorRef = React.useRef<HTMLDivElement | null>(null)
  const floorTopRef = React.useRef(0)
  const ownSizes = React.useRef(new Map<string, number>())
  // The host's store when it keeps one, so the same rows drawn again later
  // (the list opened again) start at their real heights. A render reads it;
  // passes write only the store set when a commit holds it, never one a
  // render that may yet be thrown away chose. A store found held by another
  // mounted stack is declined for this stack's life before its first pass,
  // which then measures into its own store.
  const [me] = React.useState(() => ({}))
  const [declined, setDeclined] = React.useState<Map<string, number> | null>(null)
  const hostSizes = sizes !== undefined && sizes !== declined ? sizes : undefined
  const store = hostSizes ?? ownSizes.current
  const measured = React.useRef(ownSizes.current)
  /** The stack width the measured sizes were taken at. */
  const measuredWidth = React.useRef<number | null>(null)
  React.useLayoutEffect(() => {
    if (sizes === undefined || sizes === declined) {
      measured.current = ownSizes.current
      return
    }
    if (!holdSizes(heldSizes, sizes, me)) {
      measured.current = ownSizes.current
      setDeclined(sizes)
      return
    }
    measured.current = sizes
    return () => {
      releaseSizes(heldSizes, sizes, me)
      measured.current = ownSizes.current
    }
  }, [sizes, declined, me])
  const [, setRendered] = React.useState(0)
  const keys = React.useMemo(() => items.map(getKey), [items, getKey])
  const groups = React.useMemo(
    () => (getGroup ? items.map(getGroup) : undefined),
    [items, getGroup],
  )
  // The layout is owned by whoever last changed its inputs: a render with new
  // keys, or a pass that measured. Both write it here, so neither draws from
  // a copy the other has moved past.
  const layoutRef = React.useRef<WindowLayout | null>(null)
  const assumed = estimate ?? estimateFrom(store, fallbackEstimate)
  // Its own store forgets rows no longer listed; a host's store is the
  // host's to bound, since a row unlisted now (a page not read again yet) may
  // be listed later.
  const [kept] = React.useState(keptStore)
  if (layoutRef.current !== null && layoutRef.current.keys !== keys) pruneKept(kept, keys)
  if (hostSizes === undefined && layoutRef.current !== null && layoutRef.current.keys !== keys) {
    const listed = new Set(keys)
    for (const key of store.keys()) if (!listed.has(key)) store.delete(key)
  }
  if (
    layoutRef.current === null ||
    layoutRef.current.keys !== keys ||
    layoutRef.current.gap !== gap ||
    (estimate !== undefined && layoutRef.current.estimate !== estimate)
  )
    layoutRef.current = layoutWindow(keys, store, assumed, gap, groups)
  const layout = layoutRef.current
  // The layout the last commit drew its stand-ins from. Set when a render
  // commits, never while rendering: a render drawing rows ahead can be
  // thrown away, and what it drew is then not on the page.
  const drawnLayout = React.useRef(layout)

  // Null ends draw the last rows: before the first pass, and while the
  // scroller has no height.
  const [drawn, setDrawn] = React.useState<Drawn>({ first: null, last: null })
  const drawnRef = React.useRef(drawn)
  // The rows the last pass wants drawn once there is time, and the drawn
  // rows a step toward them is already on its way from.
  const goalRef = React.useRef<WindowRange | null>(null)
  const growing = React.useRef<Drawn | null>(null)
  const [held, setHeld] = React.useState<Held>({ focus: null, selection: [], extra: [] })

  const anchor = React.useRef<WindowAnchor | null>(null)
  // The scroller's scrollTop the last pass left, so a pass can tell the reader moved.
  const settledTop = React.useRef<number | null>(null)
  const settledReach = React.useRef<number | null>(null)
  const settledOrigin = React.useRef(0)
  const following = React.useRef(true)
  const holdEndRef = React.useRef(holdEnd)
  holdEndRef.current = holdEnd
  const followChange = React.useRef(onFollowingChange)
  followChange.current = onFollowingChange
  const layoutChange = React.useRef(onLayout)
  layoutChange.current = onLayout
  const growsUpRef = React.useRef(growsUp)
  growsUpRef.current = growsUp
  const overscanRef = React.useRef(overscan)
  overscanRef.current = overscan

  const trace = React.useRef<{ events: TraceEvent[] } | null>(null)
  const traceId = React.useId()
  const note = (event: TraceEvent) => {
    const buffer = trace.current
    if (!buffer) return
    buffer.events.push({ ...event, time: performance.now() })
    if (buffer.events.length > 4000) buffer.events.splice(0, buffer.events.length - 4000)
  }
  React.useEffect(() => {
    if (!debug) return
    const data = { events: [] as TraceEvent[] }
    trace.current = data
    const host = window as typeof window & { __nessaVirtualStack?: Record<string, unknown> }
    host.__nessaVirtualStack ??= {}
    host.__nessaVirtualStack[traceId] = {
      ...data,
      snapshot: () => ({
        top: scrollRef.current?.scrollTop,
        anchor: anchor.current,
        drawn: drawnRef.current,
        rows: layoutRef.current?.keys.length ?? 0,
        measured: measured.current.size,
      }),
    }
    return () => {
      delete host.__nessaVirtualStack?.[traceId]
      trace.current = null
    }
  }, [debug, traceId, scrollRef])

  /** Where the stack's top sits in the scroller's content. */
  const stackTop = (scroller: HTMLElement, stack: HTMLElement, scale = paintScale(scroller)) =>
    (stack.getBoundingClientRect().top - scroller.getBoundingClientRect().top) / scale +
    scroller.scrollTop

  /**
   * One layout pass: note a reader's move, measure what is drawn, put the
   * reader back (the end, or the held place), then choose what that position
   * needs drawn. Returns the rows to draw when they differ from what is
   * drawn; the caller renders them and the pass runs again.
   */
  const pass = React.useCallback((cause: string): Drawn | null => {
    const scroller = scrollRef.current
    const stack = stackRef.current
    if (!scroller || !stack) return null
    // A scroller with no height (hidden, or not laid out) has no screen to
    // draw for: the last rows are drawn until it has one.
    if (scroller.clientHeight === 0) {
      goalRef.current = null
      const current = drawnRef.current
      return current.first === null && current.last === null ? null : { first: null, last: null }
    }
    const before = layoutRef.current!
    // Painted sizes are in screen pixels, which a scaled ancestor (a dialog
    // opening) changes; spacers, scrollTop and clientHeight are layout pixels.
    const scale = paintScale(scroller)
    const origin = stackTop(scroller, stack, scale)
    const top = scroller.scrollTop - origin
    let changed = false
    // Rows wrap at the stack's width: sizes measured at another one are stale,
    // drawn or not. Checked here, on every pass, because what narrows it (a
    // classic scrollbar coming or going) need not resize any box watched.
    if (stack.clientWidth !== measuredWidth.current) {
      if (measuredWidth.current !== null) measured.current.clear()
      measuredWidth.current = stack.clientWidth
      changed = true
    }
    for (const row of stack.children) {
      if (!(row instanceof HTMLElement) || row.dataset.virtualRow === undefined) continue
      const key = row.dataset.key
      if (key === undefined) continue
      const height = row.getBoundingClientRect().height / scale
      const known = measured.current.get(key)
      if (known === undefined || Math.abs(known - height) >= sizeTolerance) {
        measured.current.set(key, height)
        changed = true
      }
    }
    let layout = before
    if (changed) {
      layout = layoutWindow(
        before.keys,
        measured.current,
        estimate ?? estimateFrom(measured.current, fallbackEstimate),
        gap,
        before.groups,
      )
      layoutRef.current = layout
      // The stand-ins take their new heights now, so what is read below is
      // what the next render draws.
      for (const space of stack.children) {
        if (!(space instanceof HTMLElement) || space.dataset.virtualSpace === undefined) continue
        space.style.height = `${spaceFor(layout, Number(space.dataset.from), Number(space.dataset.to))}px`
      }
    }

    const floor = floorRef.current
    if (floor && shouldResetVirtualFloor(cause, changed, floorTopRef.current)) {
      floor.style.top = "0px"
      floorTopRef.current = 0
    }
    const current = drawnRef.current
    const first = current.first === null ? undefined : layout.index.get(current.first)
    const last = current.last === null ? undefined : layout.index.get(current.last)
    const settled = settleWindow({
      layout,
      before,
      anchor: anchor.current,
      top,
      settledTop: settledTop.current === null ? null : settledTop.current - origin,
      settledEnd: settledReach.current === null ? null : settledReach.current - scroller.clientHeight - Math.max(origin, settledOrigin.current),
      following: following.current,
      threshold: followWithin,
      holdEnd: holdEndRef.current?.() ?? false,
      endTop: () => scroller.scrollHeight - scroller.clientHeight - origin,
      growsUp: growsUpRef.current,
      height: scroller.clientHeight,
      reach: overscanRef.current ?? scroller.clientHeight,
      drawn: first === undefined || last === undefined ? null : { start: first, end: last + 1 },
    })
    if (Math.abs(origin + settled.top - scroller.scrollTop) > 0.5) scroller.scrollTop = origin + settled.top
    settledTop.current = scroller.scrollTop
    settledReach.current = scroller.scrollHeight
    settledOrigin.current = origin
    if (floor) {
      const nextFloorTop = Math.max(0, settledReach.current - origin + scroller.clientTop - stack.clientTop - 1)
      if (nextFloorTop !== floorTopRef.current) {
        floor.style.top = `${nextFloorTop}px`
        floorTopRef.current = nextFloorTop
      }
    }
    anchor.current = settled.anchor
    if (settled.following !== following.current) {
      following.current = settled.following
      followChange.current?.(settled.following)
    }
    goalRef.current = settled.goal
    layoutChange.current?.()
    note({ ev: "pass", cause, changed, top: Math.round(top), to: Math.round(settled.top), first: first ?? -1, last: last ?? -1, draw: settled.draw ? `${settled.draw.start}-${settled.draw.end}` : "" })
    if (settled.draw === null) return null
    if (settled.draw.end <= settled.draw.start) return { first: null, last: null }
    return { first: layout.keys[settled.draw.start]!, last: layout.keys[settled.draw.end - 1]! }
  }, [scrollRef, estimate, gap, followWithin])

  /** The reader follows the end, or not, from where they are now. */
  const setFollowing = React.useCallback(
    (value: boolean) => {
      const scroller = scrollRef.current
      if (scroller) settledTop.current = scroller.scrollTop
      if (following.current === value) return
      following.current = value
      followChange.current?.(value)
    },
    [scrollRef],
  )
  /**
   * Draws the next few rows toward the goal as a transition: React renders
   * them in slices between frames, and a pass the reader's scroll runs in the
   * meantime goes first. A step is made from the drawn rows it was planned
   * against and is dropped if those have changed since; the commit that
   * changed them plans the next one.
   */
  const drawAhead = React.useCallback(() => {
    const scroller = scrollRef.current
    const layout = layoutRef.current
    const goal = goalRef.current
    const current = drawnRef.current
    if (!virtualize || !scroller || !layout || !goal || growing.current === current) return
    const first = current.first === null ? undefined : layout.index.get(current.first)
    const last = current.last === null ? undefined : layout.index.get(current.last)
    if (first === undefined || last === undefined) return
    const step = growWindow(layout, { start: first, end: last + 1 }, goal, scroller.clientHeight / 4)
    if (step === null) return
    const next = { first: layout.keys[step.start]!, last: layout.keys[step.end - 1]! }
    growing.current = current
    React.startTransition(() => setDrawn((now) => (now === current ? next : now)))
  }, [scrollRef, virtualize])
  const run = React.useCallback(
    (cause: string) => {
      const next = pass(cause)
      if (next) flushSync(() => setDrawn(next))
      else if (layoutRef.current !== drawnLayout.current)
        flushSync(() => setRendered((count) => count + 1))
      else drawAhead()
    },
    [pass, drawAhead],
  )
  React.useImperativeHandle(
    handleRef,
    () => ({
      following: () => following.current,
      settle: () => run("host"),
      follow: () => setFollowing(true),
      recheck: () => {
        const scroller = scrollRef.current
        if (!scroller) return
        setFollowing(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < followWithin)
      },
    }),
    [run, scrollRef, followWithin],
  )

  // Every commit: measure and settle before paint. A new range renders again
  // synchronously (an update from a layout effect) and comes back here; once
  // settled, the next rows ahead are planned.
  React.useLayoutEffect(() => {
    drawnRef.current = drawn
    drawnLayout.current = layout
    growing.current = null
    const next = pass("commit")
    if (next) setDrawn(next)
    else if (layoutRef.current !== drawnLayout.current) setRendered((count) => count + 1)
    else drawAhead()
  })

  // A row starting or stopping growing at its top changes how the reader's
  // place is held, not where it is.
  React.useLayoutEffect(() => {
    const scroller = scrollRef.current
    const stack = stackRef.current
    if (!scroller || !stack) return
    anchor.current = anchorAt(
      layoutRef.current!,
      scroller.scrollTop - stackTop(scroller, stack),
      growsUp,
    )
  }, [growsUp, scrollRef])

  // Rows growing or shrinking on their own (a reply streaming, an image
  // loading, a tool opening) and the reader scrolling run the same pass.
  React.useEffect(() => {
    const scroller = scrollRef.current
    const stack = stackRef.current
    if (!scroller || !stack) return
    // The drawn rows' boxes, not the stack's own or its stand-ins': the pass
    // sets the stand-ins' heights, and so the stack's, and a box changed
    // inside its own resize report is one the browser has to report again in
    // the same frame, which WebKit flags as a ResizeObserver loop.
    const view = scroller.ownerDocument.defaultView ?? window
    let drawFrame = 0
    const reported = () => {
      const next = pass("size")
      if (!next && layoutRef.current === drawnLayout.current) return drawAhead()
      if (drawFrame) return
      drawFrame = view.requestAnimationFrame(() => {
        drawFrame = 0
        run("size")
      })
    }
    const stop = observeSize(stack, reported, {
      observeElement: false,
      ignoreMutation: (record) => record.target === floorRef.current,
      boxes: (element) =>
        Array.from(element.children).filter(
          (child) => child instanceof HTMLElement && child.dataset.virtualRow !== undefined,
        ),
    })
    // The stack is the one owner of where the screen is. The browser's own
    // scroll anchoring would pick something outside the stack (a card below
    // it) and move the scroller under a growing row, which reads as the reader.
    const anchoring = scroller.style.overflowAnchor
    scroller.style.overflowAnchor = "none"
    const onScroll = () => run("scroll")
    // The pass runs in the next frame, as the size pass does, never inside the
    // observer's own callback: a pass there redraws rows, which can bring the
    // scroller's scrollbar in or out and resize it again before the observer
    // has delivered, and WebKit reports that as a ResizeObserver loop error.
    let viewportFrame = 0
    const onViewport = new ResizeObserver(() => {
      if (viewportFrame) return
      viewportFrame = view.requestAnimationFrame(() => {
        viewportFrame = 0
        run("viewport")
      })
    })
    // Its border box, not its content box: the size pass runs inside the rows'
    // resize report, and rows drawn there can bring a classic scrollbar in or
    // out, which narrows the content box (never the border box) shallower
    // than the rows just reported. WebKit reports that as a loop too. Rows
    // that reflow at the new width report themselves, and the pass they run
    // notices the new width.
    onViewport.observe(scroller, { box: "border-box" })
    const beside = new Set<Element>()
    const watchBeside = () => {
      const now = new Set<Element>()
      for (const child of stack.parentElement?.children ?? []) if (child !== stack) now.add(child)
      for (const box of beside) if (!now.has(box)) onViewport.unobserve(box)
      for (const box of now) if (!beside.has(box)) onViewport.observe(box)
      beside.clear()
      for (const box of now) beside.add(box)
    }
    watchBeside()
    const arrivals = new MutationObserver(watchBeside)
    if (stack.parentElement) arrivals.observe(stack.parentElement, { childList: true })
    scroller.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      scroller.style.overflowAnchor = anchoring
      stop()
      onViewport.disconnect()
      arrivals.disconnect()
      if (viewportFrame) view.cancelAnimationFrame(viewportFrame)
      if (drawFrame) view.cancelAnimationFrame(drawFrame)
      scroller.removeEventListener("scroll", onScroll)
    }
  }, [scrollRef, run, pass, drawAhead])

  // A selection keeps the rows it spans drawn, so copying gets all of it.
  React.useEffect(() => {
    const stack = stackRef.current
    if (!virtualize || !stack) return
    const document = stack.ownerDocument
    const onSelection = () => {
      const selection = document.getSelection()
      let next: readonly string[] = []
      if (selection && !selection.isCollapsed) {
        const layout = layoutRef.current!
        // An end outside the stack (in content before or after it) counts as
        // the stack's own first or last row, so the rows between stay drawn.
        const endIndex = (node: Node | null): number | undefined => {
          if (node === null) return undefined
          const key = rowKey(node, stack)
          if (key !== null) return layout.index.get(key)
          if (stack.contains(node) || layout.keys.length === 0) return undefined
          return stack.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING ? 0 : layout.keys.length - 1
        }
        const ends = [endIndex(selection.anchorNode), endIndex(selection.focusNode)].filter(
          (index): index is number => index !== undefined,
        )
        if (ends.length > 0) {
          const keys = layoutRef.current!.keys
          const from = Math.min(...ends)
          const to = Math.max(...ends)
          // Both ends always stay drawn, so the selection itself survives;
          // only the rows kept between them are capped.
          next = [...keys.slice(from, Math.min(to, from + selectionSpan) + 1), ...(to > from + selectionSpan ? [keys[to]!] : [])]
        }
      }
      setHeld((current) =>
        current.selection.length === next.length &&
        current.selection.every((key, index) => key === next[index])
          ? current
          : { ...current, selection: next },
      )
    }
    document.addEventListener("selectionchange", onSelection)
    return () => document.removeEventListener("selectionchange", onSelection)
  }, [virtualize])

  const shown = React.useMemo(() => {
    if (!virtualize) return keys.map((_, index) => index)
    const indices = new Set<number>()
    const first = drawn.first === null ? undefined : layout.index.get(drawn.first)
    const last = drawn.last === null ? undefined : layout.index.get(drawn.last)
    if (first !== undefined && last !== undefined)
      for (let index = first; index <= last; index += 1) indices.add(index)
    else
      for (let index = Math.max(0, keys.length - tailRows); index < keys.length; index += 1) indices.add(index)
    for (const key of [held.focus, ...held.selection, ...held.extra, ...(keep ?? [])]) {
      if (key === null) continue
      const index = layout.index.get(key)
      if (index !== undefined) indices.add(index)
    }
    return [...indices].sort((a, b) => a - b)
  }, [virtualize, keys, drawn, layout, held, keep])

  /**
   * Tab moves focus to the next control in the page, and a row not drawn has
   * none, so Tab would pass over every stand-in between the focused element
   * and that control: from a row inside the stack, from the scroller or a
   * control before or after it, in either direction. Before the browser
   * moves focus, the stand-in it would pass over is drawn from its near end
   * until a control appears in it, so Tab lands where it would with every row
   * drawn.
   */
  const reachNextTabStop = (direction: 1 | -1) => {
    const stack = stackRef.current
    const layout = layoutRef.current
    if (!virtualize || !stack || !layout) return
    const page = stack.ownerDocument
    /** Whether `to` comes after `from` in the order Tab moves in. */
    const beyond = (from: Element, to: Node) => {
      // Focus on the page itself: Tab starts at its first control and
      // Shift+Tab at its last, so everything is ahead either way.
      if (from.localName === "body") return true
      const position = from.compareDocumentPosition(to)
      if (position & Node.DOCUMENT_POSITION_CONTAINED_BY) return direction === 1
      return (position & (direction === 1 ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING)) !== 0
    }
    /** The stand-in Tab would pass over on its way to the next control. */
    const passed = (): HTMLElement | undefined => {
      const active = page.activeElement
      if (active === null) return undefined
      // Read only: the page's controls, to know where Tab goes next.
      const stops = tabStops(page)
      const ordered = direction === 1 ? stops : stops.reverse()
      const next = ordered.find((stop) => stop !== active && beyond(active, stop) && !stop.contains(active))
      const spaces = [...stack.children].filter(
        (child): child is HTMLElement => child instanceof HTMLElement && child.dataset.virtualSpace !== undefined,
      )
      if (direction === -1) spaces.reverse()
      return spaces.find((space) => beyond(active, space) && (next === undefined || beyond(space, next)))
    }
    // Rows are drawn in growing batches, so a control far away costs a few
    // renders, not one per row.
    const extra: string[] = []
    for (let batch = 1; extra.length < tabReach; batch *= 2) {
      const space = passed()
      if (space === undefined) return
      const from = Number(space.dataset.from)
      const to = Number(space.dataset.to)
      const added =
        direction === 1
          ? layout.keys.slice(from, Math.min(to, from + batch))
          : layout.keys.slice(Math.max(from, to - batch), to)
      if (added.length === 0) return
      extra.push(...added)
      flushSync(() => setHeld((current) => ({ ...current, extra: [...extra] })))
    }
  }
  const reachRef = React.useRef(reachNextTabStop)
  reachRef.current = reachNextTabStop

  React.useEffect(() => {
    const stack = stackRef.current
    if (!virtualize || !stack) return
    const document = stack.ownerDocument
    // Captured on the document: Tab can come from outside the stack and
    // still pass over its stand-ins.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return
      reachRef.current(event.shiftKey ? -1 : 1)
    }
    document.addEventListener("keydown", onKeyDown, true)
    return () => document.removeEventListener("keydown", onKeyDown, true)
  }, [virtualize])

  const parts: React.ReactNode[] = []
  let next = 0
  for (const index of shown) {
    if (index > next)
      parts.push(
        <div
          key={`space:${keys[next]}`}
          aria-hidden="true"
          data-virtual-space=""
          data-from={next}
          data-to={index}
          style={{ height: spaceFor(layout, next, index), flexShrink: 0 }}
        />,
      )
    const key = keys[index]!
    parts.push(
      <div key={key} data-virtual-row="" data-key={key} className={rowClassName}>
        <KeptRow store={kept} row={key}>
          {children(items[index]!, index)}
        </KeptRow>
      </div>,
    )
    next = index + 1
  }
  if (next < keys.length)
    parts.push(
      <div
        key={`space:${keys[next]}`}
        aria-hidden="true"
        data-virtual-space=""
        data-from={next}
        data-to={keys.length}
        style={{ height: spaceFor(layout, next, keys.length), flexShrink: 0 }}
      />,
    )

  return (
    <div
      ref={stackRef}
      data-slot="virtual-stack"
      className={cn("relative flex flex-col gap-(--virtual-stack-gap)", className)}
      style={{ "--virtual-stack-gap": `${gap}px` } as React.CSSProperties}
      onFocus={(event) => {
        const key = stackRef.current ? rowKey(event.target, stackRef.current) : null
        if (key !== null)
          setHeld((current) =>
            current.focus === key && current.extra.length === 0 ? current : { ...current, focus: key, extra: [] },
          )
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return
        // The window losing focus (another app in front) leaves the row
        // focused for when it comes back, so it stays drawn.
        if (event.relatedTarget === null && !event.currentTarget.ownerDocument.hasFocus()) return
        setHeld((current) => (current.focus === null ? current : { ...current, focus: null }))
      }}
    >
      {/* Rows look for their scroller to know when they near the screen; it is this one. */}
      <NearScreenRoot.Provider value={scrollRef}>{parts}</NearScreenRoot.Provider>
      <div
        ref={floorRef}
        aria-hidden="true"
        data-virtual-floor=""
        className="pointer-events-none invisible absolute left-0 size-px"
        style={{ top: 0 }}
      />
    </div>
  )
}

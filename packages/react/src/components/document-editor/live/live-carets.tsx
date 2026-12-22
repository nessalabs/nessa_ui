"use client"

import * as React from "react"
import type { Point } from "platejs"
import { useEditorVersion, type PlateEditor } from "platejs/react"
import type { LiveDocument } from "./live-document"
import { personColors } from "./people"

/** Asks for one person's caret to be brought into view. Each ask is a new object. */
export interface Reveal {
  readonly key: string
}

interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const mostBoxes = 200
const labelRoom = 150
const talkingFor = 2_000

interface LiveCaretsProps {
  live: LiveDocument
  editor: PlateEditor
  reveal?: Reveal
  /** Runs each time the text was drawn. */
  onDrawn: () => void
}

/**
 * Draws where everyone else stands, over the document text.
 * React draws who there is. Their places are written straight to the elements, since they change with every key.
 */
export function LiveCarets({ live, editor, reveal, onDrawn }: LiveCaretsProps) {
  const layer = React.useRef<HTMLDivElement>(null)
  const people = React.useSyncExternalStore(live.subscribe, () => live.people, () => live.people)
  const colors = React.useMemo(() => personColors(people), [people])
  const edits = useEditorVersion()
  const placer = React.useMemo(() => new CaretPlacer(live, editor), [live, editor])

  React.useLayoutEffect(() => layer.current ? placer.follow(layer.current) : undefined, [placer])
  React.useLayoutEffect(onDrawn, [onDrawn, edits])
  React.useLayoutEffect(() => placer.place(), [placer, people, edits])
  React.useEffect(() => { if (reveal) placer.reveal(reveal.key) }, [placer, reveal])

  return <div ref={layer} className="nessa-live-carets" aria-hidden="true">
    {people.filter(person => person.at).map(person => <div key={person.key} data-live-key={person.key} data-live-person={person.name} hidden
      style={{ "--nessa-live-color": `var(--nessa-chart-series-${colors.get(person.id)})` } as React.CSSProperties}>
      <div className="nessa-live-selection" />
      <div className="nessa-live-caret"><span className="nessa-live-name">{person.name}</span></div>
    </div>)}
  </div>
}

/** Puts the drawn carets where the live document says they are. */
class CaretPlacer {
  private layer?: HTMLElement
  private frame = 0
  private readonly said = new Map<string, { at: string; timer: ReturnType<typeof setTimeout> }>()

  constructor(private readonly live: LiveDocument, private readonly editor: PlateEditor) {}

  /** Follows the document, the size of its page and its fonts. Returns how to stop. */
  follow(layer: HTMLElement) {
    this.layer = layer
    const soon = () => { this.frame ||= requestAnimationFrame(() => this.place()) }
    const stop = this.live.subscribe(soon)
    const observer = new ResizeObserver(soon)
    observer.observe(layer)
    const { fonts } = layer.ownerDocument
    fonts?.addEventListener("loadingdone", soon)
    return () => {
      stop()
      observer.disconnect()
      fonts?.removeEventListener("loadingdone", soon)
      cancelAnimationFrame(this.frame)
      this.frame = 0
      for (const { timer } of this.said.values()) clearTimeout(timer)
      this.said.clear()
      this.layer = undefined
    }
  }

  /** Measures every caret first and then moves them, so the page is laid out once. */
  place() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    const { layer, live, editor } = this
    if (!layer || live.view.stale) return
    const origin = layer.getBoundingClientRect()
    const places = new Map(live.carets().map(({ person, anchor, head }) => {
      const [caret] = boxesOf(editor, origin, head, head)
      return [person.key, caret && { caret, at: person.at!.join(), selected: samePoint(anchor, head) ? [] : boxesOf(editor, origin, anchor, head) }]
    }))
    for (const element of layer.children as Iterable<Element> & HTMLCollectionOf<HTMLElement>) {
      const key = element.dataset.liveKey!
      const place = places.get(key)
      element.hidden = !place
      if (!place) continue
      const [selection, mark] = element.children as unknown as HTMLElement[]
      mark.style.transform = `translate(${place.caret.x}px, ${place.caret.y}px)`
      mark.style.blockSize = `${place.caret.height}px`
      mark.toggleAttribute("data-near-end", place.caret.x > origin.width - labelRoom)
      if (place.selected.length || selection.firstChild) selection.replaceChildren(...place.selected.map(box => {
        const span = element.ownerDocument.createElement("span")
        span.style.transform = `translate(${box.x}px, ${box.y}px)`
        span.style.inlineSize = `${box.width}px`
        span.style.blockSize = `${box.height}px`
        return span
      }))
      if (this.said.get(key)?.at !== place.at) this.talk(key, mark, place.at)
    }
  }

  reveal(key: string) {
    const mark = this.layer?.querySelector<HTMLElement>(`[data-live-key="${CSS.escape(key)}"] > .nessa-live-caret`)
    if (!mark) return
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    mark.scrollIntoView({ block: "center", inline: "nearest", behavior: still ? "auto" : "smooth" })
    this.talk(key, mark, this.said.get(key)?.at ?? "")
  }

  /** Shows a person's name, which shrinks into the ball once they rest. */
  private talk(key: string, mark: HTMLElement, at: string) {
    clearTimeout(this.said.get(key)?.timer)
    mark.setAttribute("data-talking", "")
    this.said.set(key, { at, timer: setTimeout(() => mark.removeAttribute("data-talking"), talkingFor) })
  }
}

const samePoint = (left: Point, right: Point) => left.offset === right.offset && left.path.join() === right.path.join()

function boxesOf(editor: PlateEditor, origin: DOMRect, anchor: Point, focus: Point): Box[] {
  let range: Range | undefined
  try {
    range = editor.api.toDOMRange({ anchor, focus })
  } catch {
    return []
  }
  if (!range) return []
  const rects = [...range.getClientRects()]
  const holder = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
  if (!rects.length && holder) rects.push(holder.getBoundingClientRect())
  const seen = new Set<string>()
  const boxes: Box[] = []
  for (const rect of rects) {
    const box = { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height }
    const key = Object.values(box).map(Math.round).join()
    if (!rect.height || seen.has(key)) continue
    seen.add(key)
    boxes.push(box)
    if (boxes.length === mostBoxes) break
  }
  return boxes
}

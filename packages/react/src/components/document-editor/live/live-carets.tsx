"use client"

import * as React from "react"
import type { Point } from "platejs"
import { useEditorVersion, type PlateEditor } from "platejs/react"
import type { LiveDocument } from "./live-document"
import { personColors } from "./people"
import type { DocPerson } from "./session"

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

interface PlacedCaret {
  readonly person: DocPerson
  readonly color: number
  readonly caret: Box
  readonly selected: readonly Box[]
  readonly nearEnd: boolean
}

const mostBoxes = 200
const labelRoom = 150

/** Draws where everyone else stands, over the document text. */
export function LiveCarets({ live, editor, reveal }: { live: LiveDocument; editor: PlateEditor; reveal?: Reveal }) {
  const layer = React.useRef<HTMLDivElement>(null)
  const version = React.useSyncExternalStore(live.subscribe, () => live.version, () => 0)
  const edits = useEditorVersion()
  const [size, setSize] = React.useState(0)
  const [placed, setPlaced] = React.useState<readonly PlacedCaret[]>([])

  React.useLayoutEffect(() => {
    const element = layer.current?.parentElement
    if (!element) return
    const observer = new ResizeObserver(() => setSize(current => current + 1))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  React.useLayoutEffect(() => {
    const element = layer.current
    if (!element || live.view.stale) return
    const carets = live.carets()
    setPlaced(current => {
      if (!carets.length) return current.length ? [] : current
      const origin = element.getBoundingClientRect()
      const colors = personColors(live.people)
      return carets.flatMap(({ person, anchor, head }) => {
        const caret = boxesOf(editor, origin, head, head)[0]
        if (!caret) return []
        const selected = samePoint(anchor, head) ? [] : boxesOf(editor, origin, anchor, head)
        return [{ person, color: colors.get(person.id) ?? 1, caret, selected, nearEnd: caret.x > origin.width - labelRoom }]
      })
    })
  }, [live, editor, version, edits, size])

  return <div ref={layer} className="nessa-live-carets" aria-hidden="true">
    {placed.map(each => <LiveCaret key={each.person.key} {...each} reveal={reveal?.key === each.person.key ? reveal : undefined} />)}
  </div>
}

/** Draws one person's caret. Their name shows while they move, then shrinks into the ball. */
function LiveCaret({ person, color, caret, selected, nearEnd, reveal }: PlacedCaret & { reveal?: Reveal }) {
  const element = React.useRef<HTMLDivElement>(null)
  const [talking, setTalking] = React.useState(true)
  const at = person.at?.join()

  React.useEffect(() => {
    setTalking(true)
    const timer = setTimeout(() => setTalking(false), 2_000)
    return () => clearTimeout(timer)
  }, [at, reveal])

  React.useEffect(() => {
    if (!reveal) return
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    element.current?.scrollIntoView({ block: "center", inline: "nearest", behavior: still ? "auto" : "smooth" })
  }, [reveal])

  return <div data-live-person={person.name} style={{ "--nessa-live-color": `var(--nessa-chart-series-${color})` } as React.CSSProperties}>
    {selected.length > 0 && <div className="nessa-live-selection">
      {selected.map((box, index) => <span key={index} style={{ transform: `translate(${box.x}px, ${box.y}px)`, inlineSize: box.width, blockSize: box.height }} />)}
    </div>}
    <div ref={element} className="nessa-live-caret" data-talking={talking || undefined} data-near-end={nearEnd || undefined}
      style={{ transform: `translate(${caret.x}px, ${caret.y}px)`, blockSize: caret.height }}>
      <span className="nessa-live-name">{person.name}</span>
    </div>
  </div>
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
  const seen = new Set<string>()
  const boxes: Box[] = []
  const rects = [...range.getClientRects()]
  const holder = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
  if (!rects.length && holder) rects.push(holder.getBoundingClientRect())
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

import * as React from "react"

import { cn } from "@/lib/utils"

type Point = readonly [number, number]
type Tone = "base" | "raised"

/** The scenes an empty page can draw: a place for something, with the first one arriving. */
export type EmptyArtScene = "chats" | "files" | "tasks" | "handoffs"

/** Every scene. */
export const emptyArtScenes: readonly EmptyArtScene[] = Object.freeze([
  "chats",
  "files",
  "tasks",
  "handoffs",
])

const UNIT = 10
const CORNER_STEPS = 4
const PAD = 3
const INK: Readonly<Record<Tone, string>> = {
  base: "currentColor",
  raised: "var(--foreground)",
}

function project([x, y]: Point, z: number): Point {
  return [(x - y) * UNIT, ((x + y) * UNIT) / 2 - z * UNIT]
}

function join(points: readonly Point[]): string {
  return points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")
}

/** A rounded rectangle on the ground plane, clockwise from its front corner. */
function plate(x: number, y: number, width: number, depth: number, radius: number): Point[] {
  const corners: readonly (readonly [number, number, number])[] = [
    [x + width - radius, y + depth - radius, 0],
    [x + radius, y + depth - radius, 90],
    [x + radius, y + radius, 180],
    [x + width - radius, y + radius, 270],
  ]
  return corners.flatMap(([cx, cy, from]) =>
    Array.from({ length: CORNER_STEPS + 1 }, (_, step): Point => {
      const angle = ((from + (90 * step) / CORNER_STEPS) * Math.PI) / 180
      return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]
    }),
  )
}

/** A message bubble: a plate whose front edge carries a tail near one end. */
function bubble(x: number, y: number, width: number, depth: number, tail: "start" | "end"): Point[] {
  const outline = plate(x, y, width, depth, 0.45)
  const front = y + depth
  const points: Point[] =
    tail === "start"
      ? [
          [x + 1.5, front],
          [x + 0.55, front + 0.8],
          [x + 0.6, front],
        ]
      : [
          [x + width - 0.6, front],
          [x + width - 0.55, front + 0.8],
          [x + width - 1.5, front],
        ]
  outline.splice(CORNER_STEPS + 1, 0, ...points)
  return outline
}

type Piece =
  | { kind: "slab"; outline: readonly Point[]; z: number; height: number; tone?: Tone }
  | { kind: "gap"; outline: readonly Point[]; z: number }
  | { kind: "shade"; outline: readonly Point[]; z: number }
  | { kind: "stroke"; points: readonly Point[]; z: number; tone?: Tone }

function row(y: number): Piece[] {
  const outline = plate(0.7, y, 5.2, 1.3, 0.3)
  return [
    { kind: "shade", outline, z: 0.45 },
    { kind: "slab", outline, z: 0.75, height: 0.35 },
    { kind: "stroke", points: [[2.5, y + 0.65], [5.1, y + 0.65]], z: 1.1 },
    { kind: "gap", outline: plate(1.15, y + 0.3, 0.7, 0.7, 0.15), z: 1.1 },
  ]
}

const reply = bubble(1, 0.7, 4.8, 2.1, "start")
const message = bubble(2.4, 3.9, 3.7, 1.9, "end")
const sheet = plate(0.9, 0.9, 4.6, 4.6, 0.25)
const newRow = plate(0.7, 2.6, 5.2, 1.3, 0.3)

/** Drawn back to front, so a nearer piece covers the one behind it. */
const SCENES: Readonly<Record<EmptyArtScene, readonly Piece[]>> = {
  chats: [
    { kind: "slab", outline: plate(0, 0, 7, 7, 0.5), z: 0, height: 0.45 },
    { kind: "shade", outline: reply, z: 0.45 },
    { kind: "shade", outline: message, z: 0.45 },
    { kind: "gap", outline: message, z: 0.45 },
    { kind: "slab", outline: reply, z: 0.75, height: 0.45 },
    { kind: "stroke", points: [[1.8, 1.4], [5, 1.4]], z: 1.2 },
    { kind: "stroke", points: [[1.8, 2.1], [3.8, 2.1]], z: 1.2 },
    { kind: "slab", outline: message, z: 1.5, height: 0.45, tone: "raised" },
    { kind: "stroke", points: [[3.1, 4.5], [5.4, 4.5]], z: 1.95, tone: "raised" },
    { kind: "stroke", points: [[3.1, 5.15], [4.4, 5.15]], z: 1.95, tone: "raised" },
  ],
  files: [
    { kind: "slab", outline: plate(0, 0, 6.4, 6.4, 0.5), z: 0, height: 0.45 },
    { kind: "slab", outline: sheet, z: 0.45, height: 0.28 },
    { kind: "slab", outline: sheet, z: 1, height: 0.28 },
    { kind: "shade", outline: sheet, z: 1.28 },
    { kind: "slab", outline: sheet, z: 2.9, height: 0.28, tone: "raised" },
    { kind: "stroke", points: [[1.6, 1.7], [3.4, 1.7]], z: 3.18, tone: "raised" },
    { kind: "stroke", points: [[1.6, 2.6], [4.8, 2.6]], z: 3.18, tone: "raised" },
    { kind: "stroke", points: [[1.6, 3.4], [4.8, 3.4]], z: 3.18, tone: "raised" },
    { kind: "stroke", points: [[1.6, 4.2], [3.9, 4.2]], z: 3.18, tone: "raised" },
  ],
  tasks: [
    { kind: "slab", outline: plate(0, 0, 6.6, 6.6, 0.5), z: 0, height: 0.45 },
    ...row(0.6),
    { kind: "gap", outline: newRow, z: 0.45 },
    ...row(4.6),
    { kind: "slab", outline: newRow, z: 2.4, height: 0.35, tone: "raised" },
    { kind: "stroke", points: [[2.5, 3.25], [5.1, 3.25]], z: 2.75, tone: "raised" },
    { kind: "stroke", points: [[1.15, 3.2], [1.4, 3.6], [2, 2.95]], z: 2.75, tone: "raised" },
  ],
  handoffs: [
    { kind: "slab", outline: plate(4.6, -4.6, 3.4, 3.4, 0.5), z: 0, height: 0.8 },
    { kind: "gap", outline: plate(5.1, -4.1, 2.4, 2.4, 0.3), z: 0.8 },
    { kind: "slab", outline: plate(0, 0, 3.4, 3.4, 0.5), z: 0, height: 0.8 },
    { kind: "gap", outline: plate(0.5, 0.5, 2.4, 2.4, 0.3), z: 0.8 },
    { kind: "slab", outline: plate(2.55, -2.05, 2.4, 2.4, 0.3), z: 2.6, height: 0.4, tone: "raised" },
    { kind: "stroke", points: [[3.1, -1.35], [4.4, -1.35]], z: 3, tone: "raised" },
    { kind: "stroke", points: [[3.1, -0.65], [4, -0.65]], z: 3, tone: "raised" },
  ],
}

function slabFaces(outline: readonly Point[], z: number, height: number) {
  const bottom = outline.map((point) => project(point, z))
  const top = outline.map((point) => project(point, z + height))
  const across = outline.map(([x, y]) => x - y)
  const start = across.indexOf(Math.min(...across))
  const end = across.indexOf(Math.max(...across))
  const base: Point[] = []
  for (let index = end; index !== start; index = (index + 1) % outline.length)
    base.push(bottom[index])
  base.push(bottom[start])
  const sides = outline.flatMap((from, index) => {
    const next = (index + 1) % outline.length
    const right = outline[next][1] - from[1]
    const left = from[0] - outline[next][0]
    if (right + left <= 1e-6) return []
    return [
      {
        points: [bottom[index], bottom[next], top[next], top[index]],
        opacity: right > left ? 0.07 : 0.16,
      },
    ]
  })
  return { top, bottom, sides, edge: [top[end], ...base, top[start]] }
}

function bounds(pieces: readonly Piece[]): string {
  const points = pieces.flatMap((piece) =>
    piece.kind === "slab"
      ? [
          ...piece.outline.map((point) => project(point, piece.z)),
          ...piece.outline.map((point) => project(point, piece.z + piece.height)),
        ]
      : [],
  )
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const x = Math.min(...xs) - PAD
  const y = Math.min(...ys) - PAD
  return [x, y, Math.max(...xs) + PAD - x, Math.max(...ys) + PAD - y]
    .map((value) => value.toFixed(1))
    .join(" ")
}

function PieceShape({ piece }: { piece: Piece }) {
  if (piece.kind === "stroke") {
    return (
      <polyline
        points={join(piece.points.map((point) => project(point, piece.z)))}
        fill="none"
        stroke={INK[piece.tone ?? "base"]}
        strokeOpacity={piece.tone === "raised" ? 0.7 : 0.55}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    )
  }
  if (piece.kind !== "slab") {
    const points = join(piece.outline.map((point) => project(point, piece.z)))
    return piece.kind === "shade" ? (
      <polygon points={points} fill="currentColor" fillOpacity={0.1} />
    ) : (
      <polygon
        points={points}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.45}
        strokeDasharray="3 3"
        strokeLinejoin="round"
      />
    )
  }
  const ink = INK[piece.tone ?? "base"]
  const { top, bottom, sides, edge } = slabFaces(piece.outline, piece.z, piece.height)
  return (
    <>
      <polygon points={join(edge)} fill="var(--nessa-art-ground,var(--background))" />
      <polygon points={join(bottom)} fill="var(--nessa-art-ground,var(--background))" />
      <polygon points={join(top)} fill="var(--nessa-art-ground,var(--background))" />
      {sides.map((side, index) => (
        <polygon key={index} points={join(side.points)} fill={ink} fillOpacity={side.opacity} />
      ))}
      <g stroke={ink} strokeOpacity={0.5} strokeWidth={0.9} strokeLinejoin="round">
        <polyline points={join(edge)} fill="none" />
        <polygon points={join(top)} fill={ink} fillOpacity={0.2} />
      </g>
    </>
  )
}

export interface EmptyArtProps extends Omit<React.ComponentProps<"svg">, "children"> {
  /** Which place is empty. */
  scene: EmptyArtScene
}

/**
 * A small isometric picture for an empty page: the place its things go, with
 * the first one arriving. It is decoration only, hidden from assistive
 * technology, and drawn in the current text colour with the foreground colour
 * on the piece that arrives, so it follows the theme. Give it to
 * `EmptyState` as `media`; FailureArt is its counterpart for failures.
 *
 * Pieces cover what is behind them with the page's background. On another
 * surface, set `--nessa-art-ground` to that surface's colour.
 */
function EmptyArt({ scene, className, ...props }: EmptyArtProps) {
  const pieces = SCENES[scene]
  return (
    <svg
      data-slot="empty-art"
      data-scene={scene}
      viewBox={bounds(pieces)}
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      focusable="false"
      className={cn("block h-28 w-42 text-muted-foreground", className)}
      {...props}
    >
      {pieces.map((piece, index) => (
        <PieceShape key={index} piece={piece} />
      ))}
    </svg>
  )
}

export { EmptyArt }

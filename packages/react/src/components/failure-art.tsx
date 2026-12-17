import * as React from "react"

import { cn } from "@/lib/utils"

import { EmptyState } from "./empty-state"

/** One block of a scene, on the isometric grid: its corner, size and height. */
interface Block {
  i: number
  j: number
  k: number
  size?: number
  height?: number
  tone?: "base" | "loose" | "gap"
}

/** The scenes a failure can draw: something built, with one piece out of place. */
export type FailureArtScene = "stack" | "floor" | "stairs" | "bridge"

/** Every scene, in the order a seed picks from. */
export const failureArtScenes: readonly FailureArtScene[] = Object.freeze([
  "stack",
  "floor",
  "stairs",
  "bridge",
])

const SCENES: Readonly<Record<FailureArtScene, readonly Block[]>> = {
  stack: [
    { i: 0, j: 0, k: 0 },
    { i: 1, j: 0, k: 0 },
    { i: 0, j: 1, k: 0 },
    { i: 0, j: 0, k: 1 },
    { i: 1, j: 1, k: 0, tone: "gap" },
    { i: 1.55, j: 1.55, k: 1.7, tone: "loose" },
  ],
  floor: [
    ...[0, 1, 2].flatMap((i) =>
      [0, 1, 2].map(
        (j): Block =>
          i === 1 && j === 2
            ? { i, j, k: 0, height: 0.3, tone: "gap" }
            : { i, j, k: 0, height: 0.3 },
      ),
    ),
    { i: 1.2, j: 2.6, k: 1.3, height: 0.3, tone: "loose" },
  ],
  stairs: [
    { i: 0, j: 0, k: 0 },
    { i: 0, j: 1, k: 0 },
    { i: 0, j: 1, k: 1 },
    { i: 0, j: 2, k: 0 },
    { i: 0, j: 2, k: 1 },
    { i: 0, j: 2, k: 2, tone: "gap" },
    { i: 0.6, j: 2.7, k: 2.9, tone: "loose" },
  ],
  bridge: [
    { i: 0, j: 0, k: 0, size: 0.8, height: 1.6 },
    { i: 0, j: 2.2, k: 0, size: 0.8, height: 1.6 },
    { i: 0, j: 0, k: 1.6, size: 0.8, height: 0.35 },
    { i: 0, j: 0.8, k: 1.6, size: 0.8, height: 0.35, tone: "gap" },
    { i: 0, j: 2.2, k: 1.6, size: 0.8, height: 0.35 },
    { i: 0.5, j: 1.1, k: 2.6, size: 0.8, height: 0.35, tone: "loose" },
  ],
}

const UNIT = 18
const ORIGIN = { x: 80, y: 40 }

function point(i: number, j: number, k: number): string {
  const x = ORIGIN.x + (i - j) * UNIT
  const y = ORIGIN.y + ((i + j) * UNIT) / 2 - k * UNIT
  return `${x.toFixed(1)},${y.toFixed(1)}`
}

function faces({ i, j, k, size = 1, height = 1 }: Block) {
  const top = k + height
  return {
    top: [point(i, j, top), point(i + size, j, top), point(i + size, j + size, top), point(i, j + size, top)],
    right: [point(i + size, j, k), point(i + size, j + size, k), point(i + size, j + size, top), point(i + size, j, top)],
    left: [point(i, j + size, k), point(i + size, j + size, k), point(i + size, j + size, top), point(i, j + size, top)],
  }
}

/** A stable scene for a seed, so a failure keeps its picture between renders. */
export function failureArtScene(seed: string): FailureArtScene {
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return failureArtScenes[hash % failureArtScenes.length]
}

export interface FailureArtProps extends Omit<React.ComponentProps<"svg">, "children"> {
  /** Which scene to draw. Without it, `seed` picks one. */
  scene?: FailureArtScene
  /** Any text that names the failure, such as its title; the same seed draws the same scene. */
  seed?: string
}

/**
 * A small isometric picture for a failure screen: something built, with one
 * block lifted out of its place. It is decoration only, hidden from
 * assistive technology, and drawn in the current text colour with the
 * primary colour on the loose block, so it follows the theme.
 */
function FailureArt({ scene, seed = "", className, ...props }: FailureArtProps) {
  const chosen = scene ?? failureArtScene(seed)
  const blocks = [...SCENES[chosen]].sort((a, b) => a.i + a.j + a.k - (b.i + b.j + b.k))
  const loose = blocks.find((block) => block.tone === "loose")
  const shadow = loose
    ? {
        cx: ORIGIN.x + (loose.i - loose.j) * UNIT,
        cy: ORIGIN.y + ((loose.i + loose.j + (loose.size ?? 1)) * UNIT) / 2 + 2,
      }
    : null
  const points = blocks.flatMap((block) => {
    const { top, right, left } = faces(block)
    return [...top, ...right, ...left].map((pair) => pair.split(",").map(Number))
  })
  if (shadow) points.push([shadow.cx - UNIT, shadow.cy + UNIT * 0.4], [shadow.cx + UNIT, shadow.cy])
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const pad = 4
  const minX = Math.min(...xs) - pad
  const minY = Math.min(...ys) - pad
  const width = Math.max(...xs) + pad - minX
  const height = Math.max(...ys) + pad - minY
  return (
    <svg
      data-slot="failure-art"
      data-scene={chosen}
      viewBox={`${minX.toFixed(1)} ${minY.toFixed(1)} ${width.toFixed(1)} ${height.toFixed(1)}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
      className={cn("block h-24 w-32 text-muted-foreground", className)}
      {...props}
    >
      {shadow ? (
        <ellipse
          cx={shadow.cx}
          cy={shadow.cy}
          rx={UNIT * 0.9}
          ry={UNIT * 0.35}
          fill="currentColor"
          opacity={0.1}
        />
      ) : null}
      {blocks.map((block, index) => {
        const { top, right, left } = faces(block)
        const tone = block.tone ?? "base"
        if (tone === "gap") {
          return (
            <polygon
              key={index}
              points={faces({ ...block, height: 0 }).top.join(" ")}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.45}
              strokeDasharray="3 3"
              strokeLinejoin="round"
            />
          )
        }
        const paint = tone === "loose" ? "var(--primary)" : "currentColor"
        return (
          <g key={index} stroke={paint} strokeOpacity={0.5} strokeLinejoin="round">
            <polygon points={left.join(" ")} fill={paint} fillOpacity={0.14} />
            <polygon points={right.join(" ")} fill={paint} fillOpacity={0.07} />
            <polygon points={top.join(" ")} fill={paint} fillOpacity={0.22} />
          </g>
        )
      })}
    </svg>
  )
}

export interface FailureStateProps
  extends Omit<React.ComponentProps<"div">, "title" | "children"> {
  /** What failed, in a few words: "This page didn’t load". It also picks the art. */
  title: string
  /** One short line on what to do, if anything. */
  description?: React.ReactNode
  /** A control beside the title that copies the full error, such as a copy icon button. */
  copy?: React.ReactNode
  /** The ways forward, usually one `Button`. */
  action?: React.ReactNode
}

/**
 * The one failure screen: FailureArt over a short title, an optional line and
 * the ways forward, centred where the content would be. The raw error never
 * shows in the text; the caller puts it behind `copy`, beside the title.
 */
function FailureState({ title, description, copy, action, className, ...props }: FailureStateProps) {
  return (
    <EmptyState
      data-failure-state=""
      className={className}
      media={<FailureArt seed={title} />}
      title={
        copy ? (
          <span className="relative inline-block max-w-full px-8">
            {title}
            <span className="absolute end-0 top-[0.5lh] flex -translate-y-1/2 items-center">
              {copy}
            </span>
          </span>
        ) : (
          title
        )
      }
      description={description}
      action={action}
      {...props}
    />
  )
}

export { FailureArt, FailureState }

"use client"

/** @responsibility A before-or-after sequence diagram: actors as labelled boxes over dashed lifelines, steps as arrows, replies dashed, new actors edged green and removed ones struck out. */

import * as React from "react"

import type { Sequence } from "@/lib/change-types"
import { cn } from "@/lib/utils"
import { layoutSequence, sequenceMetrics } from "./sequence-layout"

export interface SequenceDiagramProps
  extends Omit<React.ComponentProps<"svg">, "children" | "viewBox"> {
  sequence: Sequence
  /** Names the diagram for assistive technology, e.g. "How a drop works after the change". */
  label: string
}

/** Draws a sequence as an SVG that keeps its natural size and shrinks to fit a narrower column. */
function SequenceDiagram({ sequence, label, className, ...props }: SequenceDiagramProps) {
  const layout = React.useMemo(() => layoutSequence(sequence), [sequence])
  const marker = React.useId().replace(/:/g, "")
  const described = `${marker}-steps`
  const names = new Map(sequence.actors.map((actor) => [actor.id, actor.label]))
  const description = [
    `Actors: ${sequence.actors.map((actor) => (actor.mark ? `${actor.label} (${actor.mark})` : actor.label)).join(", ")}.`,
    ...sequence.steps.filter((step) => names.has(step.from) && names.has(step.to)).map(
      (step, index) =>
        `${index + 1}. ${names.get(step.from)} ${step.reply ? "replies to" : "to"} ${names.get(step.to)}: ${step.label}.`,
    ),
  ].join(" ")
  const { actorWidth, actorHeight, loop, labelGap } = sequenceMetrics
  return (
    <svg
      role="img"
      aria-label={label}
      aria-describedby={described}
      data-slot="sequence-diagram"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      width={layout.width}
      height={layout.height}
      className={cn("mx-auto block h-auto max-w-full font-sans text-foreground/70", className)}
      {...props}
    >
      <desc id={described}>{description}</desc>
      <defs>
        <marker
          id={marker}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 0L8 4L0 8z" className="fill-current" />
        </marker>
      </defs>
      {layout.actors.map((actor, index) => (
        <g key={index} data-slot="sequence-actor" data-mark={actor.mark ?? undefined}>
          <line
            x1={actor.x}
            y1={sequenceMetrics.top}
            x2={actor.x}
            y2={layout.height - 6}
            strokeDasharray="2 4"
            className="stroke-foreground/12"
          />
          <rect
            x={actor.x - actorWidth / 2}
            y={4}
            width={actorWidth}
            height={actorHeight}
            rx={8}
            strokeDasharray={actor.mark === "removed" ? "3 3" : undefined}
            className={cn(
              "fill-[var(--nessa-diff-file-surface,var(--card))] stroke-foreground/14",
              actor.mark === "new" && "stroke-[color-mix(in_oklab,var(--nessa-diff-addition)_55%,transparent)]",
              actor.mark === "removed" && "stroke-[color-mix(in_oklab,var(--nessa-diff-deletion)_50%,transparent)]",
            )}
          />
          <text
            x={actor.x}
            y={22.5}
            textAnchor="middle"
            className={cn(
              "nessa-text-2 font-medium",
              actor.mark === "removed" ? "fill-muted-foreground line-through" : "fill-foreground",
            )}
          >
            {actor.label}
          </text>
        </g>
      ))}
      {layout.arrows.map((arrow, k) => (
        <g key={k} data-slot="sequence-step" data-reply={arrow.reply || undefined}>
          <text
            x={arrow.self ? arrow.x1 + loop + labelGap : (arrow.x1 + arrow.x2) / 2}
            y={arrow.self ? arrow.y + 4 : arrow.y - 7}
            textAnchor={arrow.self ? "start" : "middle"}
            className="fill-foreground/78 nessa-text-1"
          >
            {arrow.label}
          </text>
          {arrow.self ? (
            <path
              d={`M${arrow.x1 + 3} ${arrow.y - 8}h${loop}v14h-${loop - 4}`}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.2}
              strokeDasharray={arrow.reply ? "4 3" : undefined}
              opacity={arrow.reply ? 0.7 : undefined}
              markerEnd={`url(#${marker})`}
            />
          ) : (
            <line
              x1={arrow.x1}
              y1={arrow.y}
              x2={arrow.x2}
              y2={arrow.y}
              stroke="currentColor"
              strokeWidth={1.2}
              strokeDasharray={arrow.reply ? "4 3" : undefined}
              opacity={arrow.reply ? 0.7 : undefined}
              markerEnd={`url(#${marker})`}
            />
          )}
        </g>
      ))}
    </svg>
  )
}

export { SequenceDiagram }

"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

export interface ProgressRingProps extends Omit<React.ComponentProps<"svg">, "children"> {
  /** How much is done: steps settled, files reviewed. */
  value: number
  /** How much there is. A ring with nothing to count draws empty. */
  max: number
  /**
   * Something is being worked on now: a short arc turns on the ring. Off
   * under reduced motion, where the arc stays still.
   */
  live?: boolean
  /** `failed`: the work stopped on a failure, and the ring says so in red. */
  tone?: "default" | "failed"
}

const RADIUS = 5.5
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/**
 * A small ring that fills as work finishes, for a pill or a row: a faint
 * track, a done-coloured sweep, a live arc while something runs, and a
 * check once all of it is done. Decorative — the host says the numbers in
 * words beside it.
 */
function ProgressRing({
  value,
  max,
  live = false,
  tone = "default",
  className,
  ...props
}: ProgressRingProps) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
  const complete = max > 0 && value >= max
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 14 14"
      data-slot="progress-ring"
      data-complete={complete || undefined}
      data-tone={tone}
      className={cn("size-3.5 shrink-0", className)}
      {...props}
    >
      {complete && tone !== "failed" ? (
        <>
          <circle cx={7} cy={7} r={6.5} className="fill-(--nessa-step-done) opacity-20" />
          <path
            d="M4.3 7.2l1.8 1.8 3.6-3.9"
            fill="none"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="stroke-(--nessa-step-done)"
          />
        </>
      ) : (
        <g className="origin-center -rotate-90">
          <circle
            cx={7}
            cy={7}
            r={RADIUS}
            fill="none"
            strokeWidth={1.6}
            className={cn(
              "opacity-35",
              tone === "failed" ? "stroke-destructive" : "stroke-muted-foreground",
            )}
          />
          <circle
            cx={7}
            cy={7}
            r={RADIUS}
            fill="none"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - share)}
            data-slot="progress-ring-sweep"
            className={cn(
              tone === "failed" ? "stroke-destructive" : "stroke-(--nessa-step-done)",
              "transition-[stroke-dashoffset] duration-(--nessa-motion-duration-slow) ease-(--nessa-motion-easing-standard)",
              share === 0 && "opacity-0",
            )}
          />
          {live && (
            <path
              d="M7 1.5a5.5 5.5 0 0 1 5.5 5.5"
              fill="none"
              strokeWidth={1.6}
              strokeLinecap="round"
              data-slot="progress-ring-live"
              className="origin-center animate-spin stroke-(--nessa-step-live) [animation-duration:700ms] motion-reduce:animate-none"
            />
          )}
        </g>
      )}
    </svg>
  )
}

export { ProgressRing }

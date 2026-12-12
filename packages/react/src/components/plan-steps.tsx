"use client"

import * as React from "react"

import { useComposedRefs } from "@/lib/compose"
import { cn } from "@/lib/utils"

import {
  foldedRange,
  newlyDone,
  planProgress,
  shownStatus,
  type PlanEntry,
  type PlanEntryStatus,
} from "./plan-steps-model"

export type { PlanEntry, PlanEntryStatus, PlanProgress } from "./plan-steps-model"
export { planProgress, planStatus, shownStatus, newlyDone, foldedRange } from "./plan-steps-model"

/** What each step's status is announced as, so a host can re-voice it. */
export type PlanStepsLabels = Record<PlanEntryStatus, string>

export const planStepsDefaultLabels: PlanStepsLabels = Object.freeze({
  pending: "Not started",
  in_progress: "In progress",
  done: "Done",
  failed: "Failed",
  skipped: "Skipped",
})

export interface PlanStepsProps extends Omit<React.ComponentProps<"ol">, "children"> {
  steps: readonly PlanEntry[]
  /**
   * The agent is still working. When it is not, a step left in progress is
   * drawn as waiting, so nothing spins for work nobody is doing.
   */
  running?: boolean
  labels?: Partial<PlanStepsLabels>
  /**
   * Show at most this many steps, the one that matters now among them, with
   * a button under the list that shows the rest and folds them again. Unset,
   * every step shows and a long list scrolls inside its own height.
   */
  fold?: number
  /** The fold button's words, from how many steps it would show. */
  moreLabel?: (hidden: number) => string
  /** The fold button's words while every step shows. */
  lessLabel?: string
}

export interface PlanStepGlyphProps extends Omit<React.ComponentProps<"svg">, "children"> {
  status: PlanEntryStatus
  /** The step just became done: its check draws itself in once. */
  fresh?: boolean
}

/**
 * The mark for where a step, or a whole plan, stands: a dotted ring waits, a
 * yellow arc turns while work runs, a check is done, a red cross failed and a
 * dash was dropped on purpose. Decorative: the host says the status in words.
 * 16px by default; pass a size class to change it.
 */
function PlanStepGlyph({ status, fresh = false, className, ...props }: PlanStepGlyphProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      data-slot="plan-step-glyph"
      data-status={status}
      className={cn("size-4 shrink-0 overflow-visible", className)}
      {...props}
    >
      {status === "pending" && (
        <circle
          cx={8}
          cy={8}
          r={6.25}
          fill="none"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeDasharray="0.01 3.27"
          className="stroke-muted-foreground opacity-70"
        />
      )}
      {status === "in_progress" && (
        <path
          d="M8 1.75a6.25 6.25 0 1 1 -6.25 6.25"
          fill="none"
          strokeWidth={1.6}
          strokeLinecap="round"
          className="origin-center animate-spin stroke-(--nessa-step-live) [animation-duration:700ms] motion-reduce:animate-none"
        />
      )}
      {status === "done" && (
        <path
          d="M4.6 8.3l2.2 2.2 4.6-4.8"
          fill="none"
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={14}
          className={cn("stroke-muted-foreground", fresh && "animate-nessa-check-draw")}
        />
      )}
      {status === "failed" && (
        <>
          <circle cx={8} cy={8} r={7} className="fill-destructive opacity-20" />
          <path
            d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"
            strokeWidth={1.6}
            strokeLinecap="round"
            className="stroke-destructive"
          />
        </>
      )}
      {status === "skipped" && (
        <>
          <circle
            cx={8}
            cy={8}
            r={6.25}
            fill="none"
            strokeWidth={1.5}
            className="stroke-muted-foreground opacity-50"
          />
          <path
            d="M5.5 8h5"
            strokeWidth={1.5}
            strokeLinecap="round"
            className="stroke-muted-foreground opacity-70"
          />
        </>
      )}
    </svg>
  )
}

/**
 * An agent's plan as a list of steps, each with its mark (`PlanStepGlyph`)
 * and, under it, the step's note (why it failed or was dropped). Unfolded, a
 * long plan scrolls inside its own height and opens scrolled to the step that
 * matters now, so finishing steps never moves what is above. With `fold`, it
 * shows that many steps around the one that matters now and, after the list,
 * a button for the rest. The list owns only whether it is unfolded: the host
 * passes the steps.
 */
function PlanSteps({
  steps,
  running = true,
  labels: labelsProp,
  fold,
  moreLabel = (hidden) => `Show ${hidden} more`,
  lessLabel = "Show less",
  className,
  ref: forwardedRef,
  ...props
}: PlanStepsProps) {
  const labels = { ...planStepsDefaultLabels, ...labelsProp }
  const listRef = React.useRef<HTMLOListElement>(null)
  const composed = useComposedRefs(listRef, forwardedRef)
  const before = React.useRef<readonly PlanEntry[] | undefined>(undefined)
  const fresh = newlyDone(before.current, steps)
  const progress = planProgress(steps, running)
  const [overflowing, setOverflowing] = React.useState(false)
  const [unfolded, setUnfolded] = React.useState(false)
  const ownId = React.useId()
  const listId = props.id ?? ownId
  const folds = fold !== undefined && steps.length > fold
  const folded = folds ? foldedRange(progress, fold) : { start: 0, end: steps.length }
  const range = unfolded ? { start: 0, end: steps.length } : folded
  const hidden = steps.length - (range.end - range.start)

  React.useEffect(() => {
    before.current = steps
  }, [steps])

  React.useLayoutEffect(() => {
    const list = listRef.current
    if (!list || fold !== undefined) return
    const measure = () => setOverflowing(list.scrollHeight > list.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [steps.length, fold])

  React.useLayoutEffect(() => {
    const list = listRef.current
    const row = list?.children[progress.focus]
    if (!list || fold !== undefined || !(row instanceof HTMLElement)) return
    list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 2 + row.offsetHeight / 2)
    // Only when the list first shows: a later step finishing never scrolls
    // what the reader is looking at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <ol
        {...props}
        ref={composed}
        id={listId}
        role="list"
        data-slot="plan-steps"
        data-overflowing={overflowing || undefined}
        className={cn(
          "relative m-0 list-none p-0 font-sans nessa-text-4",
          fold === undefined &&
            "max-h-80 overflow-y-auto overscroll-contain [scrollbar-width:thin] data-[overflowing]:[mask-image:linear-gradient(#000_calc(100%-14px),transparent)]",
          className,
        )}
      >
        {steps.map((step, index) => {
          if (index < range.start || index >= range.end) return null
          const status = shownStatus(step.status, running)
          return (
            <li
              key={index}
              data-slot="plan-step"
              data-status={status}
              aria-current={status === "in_progress" ? "step" : undefined}
              className={cn(
                "grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-2.5 rounded-md px-2 py-1.25",
                unfolded &&
                  (index < folded.start || index >= folded.end) &&
                  "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-(--nessa-motion-duration-fast)",
              )}
            >
              <PlanStepGlyph status={status} fresh={fresh.has(index)} className="mt-0.75" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span
                  className={cn(
                    "text-muted-foreground transition-colors duration-(--nessa-motion-duration-normal)",
                    (status === "in_progress" || status === "failed") && "text-foreground",
                    status === "skipped" && "line-through decoration-muted-foreground/60",
                  )}
                >
                  {step.text}
                </span>
                <span className="sr-only">, {labels[status]}</span>
                {step.note && (
                  <span
                    data-slot="plan-step-note"
                    className={cn(
                      "block nessa-text-2 text-muted-foreground",
                      status === "failed" && "text-destructive",
                    )}
                  >
                    {step.note}
                  </span>
                )}
              </span>
            </li>
          )
        })}
      </ol>
      {folds && (
        <button
          type="button"
          data-slot="plan-steps-more"
          aria-expanded={unfolded}
          aria-controls={listId}
          onClick={() => setUnfolded((was) => !was)}
          className="ml-[calc(--spacing(4.5)+1rem)] rounded-sm py-1 font-sans nessa-text-3 text-muted-foreground outline-none transition-colors duration-(--nessa-motion-duration-fast) hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {unfolded ? lessLabel : moreLabel(hidden)}
        </button>
      )}
    </>
  )
}

export { PlanSteps, PlanStepGlyph }

"use client"

import * as React from "react"

import { useComposedRefs } from "@/lib/compose"
import { cn } from "@/lib/utils"

import {
  newlyDone,
  planProgress,
  shownStatus,
  type PlanEntry,
  type PlanEntryStatus,
} from "./plan-steps-model"

export type { PlanEntry, PlanEntryStatus, PlanProgress } from "./plan-steps-model"
export { planProgress, shownStatus, newlyDone } from "./plan-steps-model"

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
}

function StepGlyph({ status, fresh }: { status: PlanEntryStatus; fresh: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      data-slot="plan-step-glyph"
      className="mt-0.75 size-4 shrink-0 overflow-visible"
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
        <>
          <circle
            cx={8}
            cy={8}
            r={6.25}
            fill="none"
            strokeWidth={1.5}
            className="stroke-muted-foreground opacity-30"
          />
          <path
            d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25"
            fill="none"
            strokeWidth={1.6}
            strokeLinecap="round"
            className="origin-center animate-spin stroke-(--nessa-step-live) [animation-duration:700ms] motion-reduce:animate-none"
          />
        </>
      )}
      {status === "done" && (
        <>
          <circle
            cx={8}
            cy={8}
            r={7}
            className={cn(
              "origin-center fill-(--nessa-step-done) opacity-20",
              fresh && "animate-nessa-enter",
            )}
          />
          <path
            d="M5 8.3l2 2 4-4.3"
            fill="none"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={14}
            className={cn("stroke-(--nessa-step-done)", fresh && "animate-nessa-check-draw")}
          />
        </>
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
 * An agent's plan as a list of steps: a dotted ring waits, a turning arc is
 * worked on, a check is done, a cross failed and a struck-through step was
 * dropped on purpose; a step's note (why it failed or was dropped) sits
 * under it. A long plan scrolls inside its own height and opens scrolled to
 * the step that matters now, so finishing steps never moves what is above.
 * The list owns no plan state: the host passes the steps it has.
 */
function PlanSteps({
  steps,
  running = true,
  labels: labelsProp,
  className,
  ref: forwardedRef,
  ...props
}: PlanStepsProps) {
  const labels = { ...planStepsDefaultLabels, ...labelsProp }
  const listRef = React.useRef<HTMLOListElement>(null)
  const composed = useComposedRefs(listRef, forwardedRef)
  const before = React.useRef<readonly PlanEntry[] | undefined>(undefined)
  const fresh = newlyDone(before.current, steps)
  const { focus } = planProgress(steps, running)
  const [overflowing, setOverflowing] = React.useState(false)

  React.useEffect(() => {
    before.current = steps
  }, [steps])

  React.useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => setOverflowing(list.scrollHeight > list.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [steps.length])

  React.useLayoutEffect(() => {
    const list = listRef.current
    const row = list?.children[focus]
    if (!list || !(row instanceof HTMLElement)) return
    list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 2 + row.offsetHeight / 2)
    // Only when the list first shows: a later step finishing never scrolls
    // what the reader is looking at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <ol
      {...props}
      ref={composed}
      role="list"
      data-slot="plan-steps"
      data-overflowing={overflowing || undefined}
      className={cn(
        "relative m-0 max-h-80 list-none overflow-y-auto overscroll-contain p-0 font-sans nessa-text-4 [scrollbar-width:thin]",
        "data-[overflowing]:[mask-image:linear-gradient(#000_calc(100%-14px),transparent)]",
        className,
      )}
    >
      {steps.map((step, index) => {
        const status = shownStatus(step.status, running)
        return (
          <li
            key={index}
            data-slot="plan-step"
            data-status={status}
            aria-current={status === "in_progress" ? "step" : undefined}
            className="grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-2.5 rounded-md px-2 py-1.25"
          >
            <StepGlyph status={status} fresh={fresh.has(index)} />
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
  )
}

export { PlanSteps }

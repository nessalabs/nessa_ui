"use client"

/** @responsibility Renders how much of an allowance is used: a named figure, its limit, and a meter when there is a limit. */

import * as React from "react"
import { ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"

import { Meter, type MeterTone } from "./meter"
import { Stat } from "./stat"

/** Properties accepted by the UsageMeter. */
export interface UsageMeterProps
  extends Omit<React.ComponentProps<"div">, "children"> {
  /** What is counted: "Published", "Live time". */
  label: string
  /** How much is used, in the same unit as `limit`. */
  used: number
  /** How much is allowed, or `null` when there is no limit, which draws no meter. */
  limit: number | null
  /** The unit after the figures: "hours", "MB". Leave it out for a plain count. */
  unit?: string
  /** Writes both numbers. Defaults to the plain number; grouping and locale are the host's. */
  formatValue?: (value: number) => string
  /** Writes the limit after the figure. Defaults to "of 50". */
  formatLimit?: (limit: string) => string
  /** The meter's colour. The host decides when usage is worth a warning. */
  tone?: MeterTone
  /**
   * Opens what the figure counts. With it the whole meter is a button named by
   * the label, which gains a chevron; the figure and meter stay readable
   * beside it.
   */
  onOpen?: () => void
}

const plainValue = (value: number) => String(value)
const plainLimit = (limit: string) => `of ${limit}`

/** How much of the limit is gone; a limit of zero is used up from the start. */
function usedShare(used: number, limit: number) {
  if (limit <= 0) return 1
  return used / limit
}

/**
 * How much of an allowance is used: "2 of 3" under its name, over a thin
 * meter. Going past the limit fills the meter and keeps the true figure. With
 * no limit, only the figure is drawn. It stretches to its container, so a host
 * sets several side by side in a grid.
 */
function UsageMeter({
  label,
  used,
  limit,
  unit,
  formatValue = plainValue,
  formatLimit = plainLimit,
  tone,
  onOpen,
  className,
  ...props
}: UsageMeterProps) {
  const after = [limit === null ? null : formatLimit(formatValue(limit)), unit]
    .filter(Boolean)
    .join(" ")
  const figure = formatValue(used)
  return (
    <Stat
      data-slot="usage-meter"
      className={cn("group/usage relative isolate gap-1.5 [&_[data-slot=stat-figure]]:whitespace-normal", className)}
      caption={
        onOpen ? (
          <span className="flex min-w-0 items-center gap-0.5 transition-colors duration-(--nessa-motion-duration-fast) group-hover/usage:text-foreground motion-reduce:transition-none">
            <span className="min-w-0 truncate">{label}</span>
            <ChevronRight aria-hidden="true" className="size-3 shrink-0 rtl:-scale-x-100" />
          </span>
        ) : (
          label
        )
      }
      value={figure}
      of={after === "" ? undefined : ` ${after}`}
      {...props}
    >
      {limit === null ? null : (
        <Meter
          value={usedShare(used, limit)}
          label={label}
          valueText={`${figure} ${after}`}
          tone={tone}
          className="mt-0.5 h-1"
        />
      )}
      {onOpen ? (
        <button
          type="button"
          data-slot="usage-meter-open"
          aria-label={label}
          onClick={onOpen}
          className="absolute -inset-1.5 z-10 cursor-pointer rounded-md border-0 bg-transparent p-0 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
        />
      ) : null}
    </Stat>
  )
}

export { UsageMeter }

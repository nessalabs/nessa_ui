"use client"

/** @responsibility Renders one series of values as bars along a baseline, with one cursor that shows a bar's value by pointer or keyboard. */

import * as React from "react"

import { useMeasuredSize } from "@/lib/size-observer"
import { cn } from "@/lib/utils"

import { barAfterKey, barAt, barShares } from "./bar-chart-model"
import { ChartTooltip } from "./chart-tooltip"

/** One bar. */
export interface BarChartBar {
  /** Unique within the chart. */
  id: string
  /** What the bar stands for, such as a day: "22 Dec". */
  label: string
  /** The bar's magnitude. Zero, negative and non-finite values draw no bar. */
  value: number
}

/** Properties accepted by the BarChart. */
export interface BarChartProps
  extends Omit<React.ComponentProps<"div">, "children" | "role"> {
  /** The bars, in reading order; for days, oldest first. */
  bars: readonly BarChartBar[]
  /** The accessible name: what the bars count, such as "Opens per day". */
  "aria-label": string
  /**
   * Writes a bar's value in the card and for screen readers: "12 opens".
   * Units, plurals and grouping are the host's. Defaults to the plain number.
   */
  formatValue?: (value: number, bar: BarChartBar) => string
  /** The words under the first bar. Defaults to its label. A lone bar draws only `endLabel`. */
  startLabel?: string
  /** The words under the last bar, such as "Today". Defaults to its label. */
  endLabel?: string
  /** What is said in place of the bars when there are none. */
  emptyLabel?: string
}

const plainValue = (value: number) => String(value)

/**
 * One series of values as bars on a shared baseline, measured against the
 * largest: visits per day, runs per hour. Only the first and last bars are
 * named under the axis; pointing at a bar, or moving to one with the arrow
 * keys, Home and End, shows its label and value in a card. A click or tap keeps
 * the card until focus leaves the chart or Escape puts it away. A dialog around
 * the chart hears that Escape first.
 *
 * The chart is one stop in the tab order however many bars it holds, and is
 * read as a slider that walks them. It fills its container's width, and a host
 * sets its height through `className` (176px by default). The card keeps
 * within the chart's sides and rises up to 48px above it, so a host that
 * clips leaves that room. Bars
 * stop widening at 24px and thin to a hairline as they multiply, so a host
 * with more bars than pixels should group them first. Values above zero always
 * draw at least 2px, so a small one beside a huge one is still seen.
 */
function BarChart({
  bars,
  "aria-label": ariaLabel,
  formatValue = plainValue,
  startLabel,
  endLabel,
  emptyLabel = "Nothing yet",
  className,
  ...props
}: BarChartProps) {
  const plotRef = React.useRef<HTMLDivElement>(null)
  const cardRoomRef = React.useRef<HTMLSpanElement>(null)
  const plot = useMeasuredSize(plotRef)
  const [pointed, setPointed] = React.useState<number | null>(null)
  const [chosen, setChosen] = React.useState<string | null>(null)
  const [rtl, setRtl] = React.useState(false)
  const shares = React.useMemo(() => barShares(bars.map((bar) => bar.value)), [bars])

  const indexOf = (id: string | null) => {
    const index = id === null ? -1 : bars.findIndex((bar) => bar.id === id)
    return index === -1 ? null : index
  }
  const chosenIndex = indexOf(chosen)
  const shown = (pointed === null ? null : barAt(pointed, bars.length)) ?? chosenIndex
  const announced = chosenIndex ?? bars.length - 1
  const announcedBar = bars[announced]
  const shownBar = shown === null ? undefined : bars[shown]

  const readDirection = (element: Element) => {
    const next = getComputedStyle(element).direction === "rtl"
    setRtl(next)
    return next
  }
  const idAt = (index: number | null) =>
    index === null ? null : (bars[index]?.id ?? null)
  const alongAt = (event: React.MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const along = (event.clientX - box.left) / box.width
    return readDirection(event.currentTarget) ? 1 - along : along
  }
  const point = (event: React.PointerEvent<HTMLDivElement>) => setPointed(alongAt(event))

  const first = bars[0]
  const last = bars[bars.length - 1]

  return (
    <div
      data-slot="bar-chart"
      className={cn("flex h-44 min-w-0 flex-col gap-2 font-sans", className)}
      {...props}
    >
      <div
        ref={plotRef}
        data-slot="bar-chart-plot"
        role={bars.length > 0 ? "slider" : "img"}
        tabIndex={bars.length > 0 ? 0 : undefined}
        aria-label={announcedBar ? ariaLabel : `${ariaLabel}: ${emptyLabel}`}
        aria-valuemin={announcedBar ? 1 : undefined}
        aria-valuemax={announcedBar ? bars.length : undefined}
        aria-valuenow={announcedBar ? announced + 1 : undefined}
        aria-valuetext={
          announcedBar
            ? `${announcedBar.label}, ${formatValue(announcedBar.value, announcedBar)}`
            : undefined
        }
        className="relative flex min-h-0 flex-1 touch-pan-y items-end border-b border-foreground/12 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-4 focus-visible:outline-ring"
        onPointerDown={point}
        onPointerMove={point}
        onPointerLeave={() => setPointed(null)}
        onPointerCancel={() => setPointed(null)}
        onClick={(event) => {
          if (bars.length === 0) return
          event.currentTarget.focus({ preventScroll: true })
          setChosen(idAt(barAt(alongAt(event), bars.length)))
        }}
        onFocus={(event) => {
          if (!event.currentTarget.matches(":focus-visible")) return
          readDirection(event.currentTarget)
          setChosen(idAt(bars.length - 1))
        }}
        onBlur={() => setChosen(null)}
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey) return
          const next = barAfterKey(
            event.key,
            shown,
            bars.length,
            readDirection(event.currentTarget),
          )
          if (next === undefined) return
          event.preventDefault()
          if (event.key === "Escape") event.stopPropagation()
          setPointed(null)
          setChosen(idAt(next))
        }}
      >
        {bars.length === 0 ? (
          <span
            aria-hidden="true"
            className="m-auto px-4 text-center nessa-text-3 text-muted-foreground"
          >
            {emptyLabel}
          </span>
        ) : (
          bars.map((bar, index) => (
            <span
              key={bar.id}
              data-slot="bar-chart-column"
              data-shown={index === shown || undefined}
              className="group/column flex h-full min-w-0 flex-1 items-end justify-center"
            >
              {shares[index]! > 0 ? (
                <span
                  data-slot="bar-chart-bar"
                  className="min-h-[2px] w-[max(1px,min(24px,100%-2px))] shrink-0 rounded-t-[4px] bg-foreground/46 transition-colors duration-(--nessa-motion-duration-fast) group-data-shown/column:bg-foreground motion-reduce:transition-none forced-colors:border forced-colors:border-solid group-data-shown/column:forced-colors:border-4"
                  style={{ height: `${shares[index]! * 100}%` }}
                />
              ) : null}
            </span>
          ))
        )}
        <span
          ref={cardRoomRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-[48px] bottom-0"
        />
        {shown !== null && shownBar && plot ? (
          <ChartTooltip
            aria-hidden="true"
            boundary={cardRoomRef}
            side="top"
            offset={8}
            padding={0}
            anchor={{
              x:
                (plot.width * ((rtl ? bars.length - 1 - shown : shown) + 0.5)) /
                bars.length,
              y: plot.height * (1 - shares[shown]!),
            }}
            className="flex flex-wrap gap-x-1.5 px-2.5 py-1.5"
            style={{ maxWidth: `min(288px, ${plot.width}px)` }}
          >
            <span className="min-w-0 wrap-anywhere text-muted-foreground">{shownBar.label}</span>
            <span className="min-w-0 tabular-nums wrap-anywhere">{formatValue(shownBar.value, shownBar)}</span>
          </ChartTooltip>
        ) : null}
      </div>
      {first && last ? (
        <div
          data-slot="bar-chart-ends"
          aria-hidden="true"
          className="flex justify-between gap-4 nessa-text-2 text-muted-foreground"
        >
          {bars.length > 1 ? (
            <span className="min-w-0 truncate">{startLabel ?? first.label}</span>
          ) : null}
          <span className={cn("min-w-0 truncate", bars.length === 1 && "mx-auto")}>{endLabel ?? last.label}</span>
        </div>
      ) : null}
    </div>
  )
}

export { BarChart }

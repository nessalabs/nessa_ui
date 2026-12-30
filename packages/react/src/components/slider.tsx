"use client"

import * as React from "react"

import { useControlLabel } from "@/lib/control-label"
import { cn } from "@/lib/utils"

export interface SliderProps
  extends Omit<
    React.ComponentProps<"input">,
    "type" | "value" | "defaultValue" | "onChange" | "children" | "size"
  > {
  /** The value. Drawn and submitted at the nearest step between the ends. */
  value: number
  /** Called with each value the person moves to. */
  onValueChange: (value: number) => void
  /** Defaults to 0. */
  min?: number
  /** Defaults to 100. */
  max?: number
  /** More than 0. Defaults to 1, which also stands in for any other number, as the browser has it. */
  step?: number
  /** The value as assistive technology should say it: "18 percent". */
  valueText?: string
}

/**
 * The value the native input would hold: the nearest step from `min`, a tie
 * going up, and never past `max`. The drawing and the input both take it, so
 * what is seen is what is said and submitted.
 */
function sliderValue(value: number, min: number, max: number, step: number) {
  if (!(max > min) || !Number.isFinite(value)) return min
  const held = Math.min(max, Math.max(min, value))
  // The small allowance is for fractions: 0.3 / 0.1 falls just short of 3.
  const last = Math.floor((max - min) / step + 1e-9)
  const at = Math.min(last, Math.round((held - min) / step + 1e-9))
  return Number((min + at * step).toPrecision(15))
}

/** Where a value sits between the ends, 0–1; an empty range reads as its start. */
function sliderFraction(value: number, min: number, max: number) {
  if (!(max > min) || !Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, (value - min) / (max - min)))
}

/**
 * One value on a line, moved by dragging, tapping the line, or the arrow
 * keys: a tip, a volume, a size. It is a native range input drawn over, so a
 * form submits it, the keyboard and right-to-left work as the browser has
 * them, and the whole 44px height takes the pointer.
 *
 * It draws no number: put the value beside it. Name it with `aria-label`,
 * `aria-labelledby` or a `<label>`. The filled part is the foreground ink, or
 * `--nessa-slider-color` where a host sets it; a toned `MiniView` does.
 */
function Slider({
  value,
  onValueChange,
  min = 0,
  max = 100,
  step: givenStep = 1,
  valueText,
  className,
  style,
  dir,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
  ...props
}: SliderProps) {
  const label = useControlLabel({
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledby,
  })
  const step = givenStep > 0 ? givenStep : 1
  const at = sliderValue(value, min, max, step)
  return (
    <span
      data-slot="slider"
      dir={dir}
      className={cn(
        "relative flex h-11 w-full min-w-24 items-center font-sans has-[:disabled]:opacity-50",
        className,
      )}
      style={
        {
          ...style,
          "--nessa-slider-at": sliderFraction(at, min, max),
        } as React.CSSProperties
      }
    >
      {/* The input covers the line, and its own thumb is the drawn one's
          width, so the pointer lands where the thumb is seen. */}
      <input
        {...props}
        {...label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={at}
        aria-valuetext={valueText ?? props["aria-valuetext"]}
        onChange={(event) => onValueChange(event.currentTarget.valueAsNumber)}
        className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer appearance-none opacity-0 disabled:cursor-default [&::-moz-range-thumb]:size-7 [&::-webkit-slider-thumb]:size-7 [&::-webkit-slider-thumb]:appearance-none"
      />
      <span
        aria-hidden="true"
        className="absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-foreground/15 forced-colors:border"
      >
        <span
          data-slot="slider-fill"
          className="absolute inset-y-0 start-0 w-[calc(var(--spacing)*3.5+var(--nessa-slider-at)*(100%-var(--spacing)*7))] bg-(--nessa-slider-color,var(--foreground)) forced-colors:bg-(--nessa-text-selection)"
        />
      </span>
      <span
        aria-hidden="true"
        data-slot="slider-thumb"
        className="absolute start-[calc(var(--nessa-slider-at)*(100%-var(--spacing)*7))] size-7 rounded-full border border-border bg-foreground shadow-md peer-focus-visible:outline-2 peer-focus-visible:outline-solid peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
      />
    </span>
  )
}

export { Slider }

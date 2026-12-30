import * as React from "react"

import { cn } from "@/lib/utils"
import { Button, type ButtonProps } from "./button"

/**
 * The one colour a mini view may carry. It names a colour, not a meaning: it
 * tells a timer from a pull request at a glance. `neutral` is the foreground.
 */
export type MiniViewTone = "neutral" | "orange" | "green" | "blue" | "red"

// Every part reads `--nessa-view-ink`, so a tone is one property wherever it
// is set.
const toneInk = {
  neutral: "[--nessa-view-ink:var(--foreground)]",
  orange: "[--nessa-view-ink:var(--nessa-view-orange)]",
  green: "[--nessa-view-ink:var(--nessa-view-green)]",
  blue: "[--nessa-view-ink:var(--nessa-view-blue)]",
  red: "[--nessa-view-ink:var(--nessa-view-red)]",
} satisfies Record<MiniViewTone, string>

const surface =
  "box-border flex min-w-0 bg-card font-sans text-card-foreground ring-1 ring-hairline ring-inset forced-colors:outline-1 forced-colors:outline-solid forced-colors:-outline-offset-1"

const surfaceShape = {
  card: "flex-col gap-4.5 rounded-[1.75rem] p-4.5",
  // A stat grows into the line, or takes the next one where its figure does
  // not fit beside the controls.
  bar: "min-h-21 flex-wrap items-center *:data-[slot=stat]:grow *:data-[slot=stat]:basis-[min-content] gap-2.5 rounded-[2.625rem] py-4 ps-4 pe-6.5",
}

export interface MiniViewProps extends React.ComponentProps<"section"> {
  /** What the view is, for assistive technology: "Timer", "Split the bill". */
  label: string
  /**
   * `card` (the default) stacks its parts; `bar` sets them on one line in a
   * rounded bar, for a control and one figure; from 320px wide, where a
   * figure too long for the line takes the next one.
   */
  shape?: "card" | "bar"
  /**
   * Colours the figures (`Stat`) and `Slider`s inside. Buttons and tiles take
   * their own tone, so a view shows one colour where it means it.
   */
  tone?: MiniViewTone
}

/**
 * A small view an agent shows a person in the middle of a conversation: a
 * timer, a time to pick, a bill to split. It is the surface alone; fill it
 * with `Stat`, `MiniViewAction`, `Choices`, `Slider`, `Meter` and the rest of
 * the kit, and give it at most one tone.
 *
 * Once what it shows is over, replace it with a `MiniViewNote`: a finished
 * view is a small card, not the full one with its controls greyed. If focus
 * was in the view, the host moves it to the note's action.
 */
function MiniView({
  label,
  shape = "card",
  tone = "neutral",
  className,
  ...props
}: MiniViewProps) {
  return (
    <section
      {...props}
      data-slot="mini-view"
      data-shape={shape}
      data-tone={tone}
      aria-label={label}
      className={cn(
        surface,
        surfaceShape[shape],
        toneInk[tone],
        // Neutral clears them, so a view inside a toned host is not coloured.
        tone === "neutral"
          ? "[--nessa-slider-color:initial] [--nessa-stat-caption-ink:initial] [--nessa-stat-ink:initial]"
          : "[--nessa-slider-color:var(--nessa-view-ink)] [--nessa-stat-caption-ink:var(--nessa-view-ink)] [--nessa-stat-ink:var(--nessa-view-ink)]",
        className,
      )}
    />
  )
}

export interface MiniViewTileProps extends React.ComponentProps<"span"> {
  /** The icon's colour, over a wash of the same. Defaults to `neutral`. */
  tone?: MiniViewTone
}

/** An icon on a small tinted tile, leading a `MiniViewNote`. Decorative. */
function MiniViewTile({
  tone = "neutral",
  className,
  ...props
}: MiniViewTileProps) {
  return (
    <span
      {...props}
      aria-hidden="true"
      data-slot="mini-view-tile"
      data-tone={tone}
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-xl bg-[color:color-mix(in_oklab,var(--nessa-view-ink)_16%,transparent)] text-(--nessa-view-ink) [&_svg:not([class*='size-'])]:size-5.5",
        toneInk[tone],
        className,
      )}
    />
  )
}

export interface MiniViewActionProps
  extends Omit<ButtonProps, "variant" | "size" | "shape" | "press"> {
  /**
   * `main` is the one action the view is for, `soft` (the default) any
   * other, `quiet` one that stays out of the way.
   */
  emphasis?: "main" | "soft" | "quiet"
  /**
   * `default` is 44px tall and `small` 36px, for a note's one action.
   * `round` is a 52px circle holding an icon; name it with `label`.
   */
  size?: "default" | "small" | "round"
  /** Colours a `soft` action. Defaults to `neutral`. */
  tone?: MiniViewTone
  ref?: React.Ref<HTMLButtonElement>
}

const actionVariant = {
  main: "inverse",
  soft: "tinted",
  quiet: "plain",
} as const
const actionSize = { default: "44", small: "36", round: "icon-lg" } as const

/** A button sized for a finger or a quick click, in a mini view. */
function MiniViewAction({
  emphasis = "soft",
  size = "default",
  tone = "neutral",
  className,
  ...props
}: MiniViewActionProps) {
  return (
    <Button
      {...props}
      data-slot="mini-view-action"
      variant={actionVariant[emphasis]}
      size={actionSize[size]}
      shape="pill"
      press="scale"
      className={cn(
        "forced-colors:border forced-colors:border-solid",
        emphasis === "soft" &&
          tone !== "neutral" && [
            toneInk[tone],
            "[--nessa-button-tinted-ink:var(--nessa-view-ink)]",
            "[--nessa-button-tinted-rest:color-mix(in_oklab,var(--nessa-view-ink)_16%,transparent)]",
            "[--nessa-button-tinted-hover:color-mix(in_oklab,var(--nessa-view-ink)_22%,transparent)]",
            "[--nessa-button-tinted-press:color-mix(in_oklab,var(--nessa-view-ink)_26%,transparent)]",
          ],
        className,
      )}
    />
  )
}

export interface MiniViewNoteProps
  extends Omit<React.ComponentProps<"div">, "title" | "children"> {
  /** What leads it: a `MiniViewTile`, or an avatar the same size. */
  leading?: React.ReactNode
  /** What happened: "Time's up", "Invite sent". Wraps. */
  title: React.ReactNode
  /** One short line under it: "20 minutes". Truncates. */
  detail?: React.ReactNode
  /** At most one way on: a small `MiniViewAction` such as Undo. */
  action?: React.ReactNode
}

/**
 * A finished mini view: a small card with a picture, what happened, one short
 * detail and at most one action. It is no live region, because a region that
 * mounts with its text is not announced: the host says what happened.
 */
function MiniViewNote({
  leading,
  title,
  detail,
  action,
  className,
  ...props
}: MiniViewNoteProps) {
  return (
    <div
      {...props}
      data-slot="mini-view-note"
      className={cn(
        "box-border flex min-w-0 items-center gap-3 rounded-3xl bg-card py-3 ps-3 pe-3.5 font-sans text-card-foreground ring-1 ring-hairline ring-inset forced-colors:outline-1 forced-colors:outline-solid forced-colors:-outline-offset-1",
        className,
      )}
    >
      {leading}
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          data-slot="mini-view-note-title"
          className="nessa-text-5 font-semibold [overflow-wrap:anywhere]"
        >
          {title}
        </span>
        {detail !== undefined && detail !== null ? (
          <span
            data-slot="mini-view-note-detail"
            className="truncate nessa-text-4 tabular-nums text-muted-foreground"
          >
            {detail}
          </span>
        ) : null}
      </span>
      {action}
    </div>
  )
}

export { MiniView, MiniViewAction, MiniViewNote, MiniViewTile }

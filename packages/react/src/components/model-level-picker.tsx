"use client"

import * as React from "react"
import { Check, ChevronDown, ChevronLeft, ChevronRight, Search, Star, Zap } from "lucide-react"
import { Popover, Slider } from "radix-ui"

import { useComposedRefs } from "@/lib/compose"
import { useOpenerFocusReturn } from "@/lib/overlay-panel"
import { useNessaLayerScope, usePortalContainer } from "@/lib/portal-container"
import { cn } from "@/lib/utils"

import { ModelFastMode } from "./model-capability-controls"

/**
 * One level of thinking a model offers, least first in its model's list.
 */
export interface ModelLevelPickerLevel {
  value: string
  label: string
}

/** One model in a provider's catalog. */
export interface ModelLevelPickerModel {
  id: string
  label: string
  /**
   * A shorter name for the trigger and the rows, where the provider's mark
   * already says whose it is ("Opus 5" for "Claude Opus 5").
   */
  shortLabel?: string
  /** The thinking levels it offers, least first. */
  levels?: readonly ModelLevelPickerLevel[]
  disabled?: boolean
}

/** One provider: its mark, its colour, and its models. */
export interface ModelLevelPickerGroup {
  id: string
  label: string
  /** The provider's mark, drawn at 16px; it should take `currentColor`. */
  icon?: React.ReactNode
  /** The colour the mark is drawn in. Without one the kit's foreground stands in. */
  accent?: string
  models: readonly ModelLevelPickerModel[]
}

/** A model, by provider and model ids. */
export interface ModelLevelPickerModelRef {
  providerId: string
  modelId: string
}

/**
 * A choice: a model or, when the thinking slider moved, the model in use with
 * its new level. A choice with no `level` keeps the host's level; the host
 * decides what that means for a model that does not offer it.
 */
export interface ModelLevelPickerValue extends ModelLevelPickerModelRef {
  level?: string
}

export interface ModelLevelPickerProps {
  ref?: React.Ref<HTMLButtonElement>
  groups: readonly ModelLevelPickerGroup[]
  /** The model in use. */
  value?: ModelLevelPickerModelRef
  /**
   * The level the model in use thinks at, by its value. Nothing, for a model
   * that offers levels, reads as `unsetLevelLabel` until one is chosen.
   */
  levelFor?: (model: ModelLevelPickerModel, group: ModelLevelPickerGroup) => string | undefined
  /**
   * Called with a model when one is chosen, which closes the picker, or with
   * the model in use and a level when the slider moves, which keeps it open.
   */
  onValueChange?: (value: ModelLevelPickerValue) => void
  /**
   * The starred models, in the order they were starred. With any, the picker
   * opens on them alone, a short list, and the whole catalog is one press
   * away. Without `onStarredChange` there are no stars and no short list.
   */
  starred?: readonly ModelLevelPickerModelRef[]
  onStarredChange?: (starred: ModelLevelPickerModelRef[]) => void
  /**
   * Fast mode, beside the thinking slider. `available` is whether the model
   * in use offers it; the toggle is there either way and disabled where it
   * does not. While it is on, the trigger carries its bolt.
   */
  fast?: { available: boolean; pressed: boolean; onPressedChange: (pressed: boolean) => void }
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  disabled?: boolean
  placeholder?: string
  searchPlaceholder?: string
  emptyMessage?: string
  starredEmptyMessage?: string
  /** What an empty provider, or a picker with no models at all, says. @defaultValue "No models yet" */
  noModelsMessage?: string
  unsetLevelLabel?: string
  /** The accessible name of the popover. @defaultValue "Choose a model" */
  contentLabel?: string
  triggerLabel?: string
  className?: string
  contentClassName?: string
  /** Where the popover mounts; the nearest Nessa portal container by default. */
  container?: HTMLElement | null
  /**
   * The surface the picker belongs to, usually the composer its trigger sits
   * in. The picker then clears that whole surface and stays within its end
   * edge. Without it, it opens from the trigger.
   */
  alignTo?: React.RefObject<HTMLElement | null>
  /** The side the popover opens toward while it fits there. */
  side?: "top" | "bottom"
  /**
   * The edge of the trigger the popover lines up with. A trigger at the end of
   * its row wants "end".
   */
  align?: "start" | "end"
}

type Tab = { kind: "starred" } | { kind: "group"; id: string }

// A provider may itself be called "starred", so its tab says what it is.
const tabKey = (tab: Tab) => (tab.kind === "starred" ? "starred" : `group:${tab.id}`)

/** Which list is up: the starred models alone, or the whole catalog. */
type Page = "short" | "catalog"

interface Row {
  group: ModelLevelPickerGroup
  model: ModelLevelPickerModel
  key: string
}

const pageWidth = { short: 264, catalog: 332 } as const

// What the catalog takes with its search, list, tabs and slider, and its gap
// from the trigger and the window's edge. In rem, as its rows and text are.
const catalogRoomRem = 27.5

const rowKey = (providerId: string, modelId: string) => JSON.stringify([providerId, modelId])

const rowName = (model: ModelLevelPickerModel) => model.shortLabel ?? model.label

function sameRef(a: ModelLevelPickerModelRef | undefined, providerId: string, modelId: string) {
  return a?.providerId === providerId && a.modelId === modelId
}

/** The provider's mark, in the provider's colour. */
function ModelLevelPickerMark({ group }: { group: ModelLevelPickerGroup }) {
  return (
    <span
      aria-hidden="true"
      data-slot="model-level-picker-mark"
      style={
        group.accent
          ? ({ "--model-level-picker-accent": group.accent } as React.CSSProperties)
          : undefined
      }
      className="flex size-4 shrink-0 items-center justify-center font-mono text-[0.6em] font-semibold text-[var(--model-level-picker-accent,var(--foreground))] [&_svg]:size-4"
    >
      {group.icon ?? group.label.slice(0, 2)}
    </span>
  )
}

/** The model in use's thinking level, on one line of stops, least first. */
function LevelSlider({
  levels,
  value,
  valueText,
  disabled,
  onChoose,
}: {
  levels: readonly ModelLevelPickerLevel[]
  value: string | undefined
  valueText: string
  disabled: boolean
  onChoose: (level: string) => void
}) {
  const at = levels.findIndex((level) => level.value === value)
  // A level nobody has chosen yet sits before the first stop, so every stop,
  // the first included, is a move the slider can report.
  const first = levels.length > 0 && at < 0 ? -1 : 0
  // A press can choose the first level, which would drop that stop. The track
  // keeps the scale it was pressed on, so the pointer stays on what it chose.
  const [pressedOn, setPressedOn] = React.useState<number>()
  const min = pressedOn ?? first
  const release = () => setPressedOn(undefined)
  return (
    <Slider.Root
      data-slot="model-level-picker-slider"
      value={[Math.max(at, min)]}
      min={min}
      max={Math.max(min + 1, levels.length - 1)}
      step={1}
      disabled={disabled || levels.length === 0 || (levels.length === 1 && at === 0)}
      onPointerDown={() => setPressedOn(first)}
      onPointerUp={release}
      onPointerCancel={release}
      onValueChange={([next]) => {
        const level = next === undefined ? undefined : levels[next]
        if (level && level.value !== value) onChoose(level.value)
      }}
      className="group/slider relative flex h-5.5 w-full touch-none select-none items-center data-[disabled]:opacity-40"
    >
      <Slider.Track className="relative h-1 grow overflow-hidden rounded-full bg-foreground/14">
        <Slider.Range className="absolute h-full rounded-full bg-foreground/72" />
      </Slider.Track>
      <Slider.Thumb
        aria-label="Thinking"
        aria-valuetext={valueText}
        className="block size-3.5 rounded-full bg-foreground shadow-md outline-none focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
    </Slider.Root>
  )
}

/**
 * The model and how hard it thinks, chosen in one popover. A chip names the
 * model in use and its level ("Opus 5 Low"). It opens on the starred models
 * alone, with "All models" under them; with nothing starred it opens on the
 * whole catalog: search across the top, one provider's models at a time, and
 * the providers as tabs along the bottom. Under either list a slider sets how
 * hard the model in use thinks, with Fast beside it.
 *
 * Pressing a model chooses it and closes the picker; the slider and Fast keep
 * it open. Which list is up is decided when the picker opens and by "All
 * models" and Back, never by a star, so starring a model moves nothing. A
 * model unstarred stays among the starred ones until the picker is next
 * opened, so a slip can be undone.
 *
 * From the keyboard: ↑ ↓ move between rows, Enter chooses, `s` stars a
 * catalog row, `/` goes to search, and typing on the short list searches the
 * whole catalog.
 *
 * Which level the model in use shows, and which it takes when chosen, is the
 * host's (`levelFor`, `onValueChange`): the picker knows no level names.
 */
function ModelLevelPicker({
  ref,
  groups,
  value,
  levelFor,
  onValueChange,
  starred = [],
  onStarredChange,
  fast,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  disabled = false,
  placeholder = "Choose model",
  searchPlaceholder,
  emptyMessage = "No model matches",
  starredEmptyMessage = "Star a model to keep it here",
  noModelsMessage = "No models yet",
  unsetLevelLabel = "Default",
  contentLabel = "Choose a model",
  triggerLabel,
  className,
  contentClassName,
  container: containerProp,
  alignTo,
  side = "top",
  align = "start",
}: ModelLevelPickerProps) {
  const container = usePortalContainer(containerProp)
  const layerScope = useNessaLayerScope()
  const searchRef = React.useRef<HTMLInputElement | null>(null)
  const contentRef = React.useRef<HTMLDivElement | null>(null)
  const listRef = React.useRef<HTMLDivElement | null>(null)
  const tabsRef = React.useRef<HTMLDivElement | null>(null)
  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const focusReturn = useOpenerFocusReturn()
  const leftBy = React.useRef<"press" | undefined>(undefined)
  const composedTriggerRef = useComposedRefs(triggerRef, ref)
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen)
  const open = openProp ?? uncontrolledOpen
  const [query, setQuery] = React.useState("")
  const starsOffered = onStarredChange !== undefined

  const selectedGroup = groups.find((group) => group.id === value?.providerId)
  const selectedModel = selectedGroup?.models.find((model) => model.id === value?.modelId)
  const levels = selectedModel?.levels ?? []
  const selectedLevel =
    selectedGroup && selectedModel
      ? levels.find((level) => level.value === levelFor?.(selectedModel, selectedGroup))
      : undefined
  const thinks = groups.some((group) => group.models.some((model) => model.levels?.length))

  const allRows = React.useMemo<Row[]>(
    () =>
      groups.flatMap((group) =>
        group.models.map((model) => ({ group, model, key: rowKey(group.id, model.id) })),
      ),
    [groups],
  )
  const isStarred = (row: Row) => starred.some((ref) => sameRef(ref, row.group.id, row.model.id))
  // A star on a model the groups no longer list is kept, but neither shown nor counted.
  const starredRows = starred
    .map((ref) => allRows.find((row) => sameRef(ref, row.group.id, row.model.id)))
    .filter((row): row is Row => row !== undefined)
  const inUse = allRows.find((row) => sameRef(value, row.group.id, row.model.id))
  const hasShortList = starsOffered && starredRows.length > 0

  const [page, setPage] = React.useState<Page>("catalog")
  const [opensShort, setOpensShort] = React.useState(false)
  const [tab, setTab] = React.useState<Tab>({ kind: "starred" })
  // The starred models and the one in use, as they were when the picker
  // opened. A model unstarred or replaced since stays in its place, so a
  // mistaken unstar can be undone where it happened.
  const [starredShown, setStarredShown] = React.useState<readonly string[]>([])
  const [ledBy, setLedBy] = React.useState<string>()
  const [leadsUnstarred, setLeadsUnstarred] = React.useState(false)
  const shownStarredRows = [
    ...starredShown
      .map((key) => allRows.find((row) => row.key === key))
      .filter((row): row is Row => row !== undefined),
    ...starredRows.filter((row) => !starredShown.includes(row.key)),
  ]
  const leading = allRows.find((row) => row.key === (ledBy ?? inUse?.key))
  const shortRows =
    leading && (leadsUnstarred || !shownStarredRows.includes(leading))
      ? [leading, ...shownStarredRows.filter((row) => row !== leading)]
      : shownStarredRows
  const providerInUse = selectedGroup ?? groups[0]
  const tabInUse: Tab = providerInUse
    ? { kind: "group", id: providerInUse.id }
    : { kind: "starred" }
  // A provider can leave while its tab is up.
  const tabShown =
    (tab.kind === "group" && !groups.some((group) => group.id === tab.id)) ||
    (tab.kind === "starred" && !starsOffered)
      ? tabInUse
      : tab
  const showCatalog = () => {
    setPage("catalog")
    setTab(tabInUse)
  }

  // Each opening starts afresh, however it was opened (the trigger, `open`,
  // `defaultOpen`): adjusted while rendering, so no frame shows the last one.
  const [openedAt, setOpenedAt] = React.useState(false)
  if (open !== openedAt) {
    setOpenedAt(open)
    if (open) {
      setQuery("")
      setStarredShown(starredRows.map((row) => row.key))
      setLedBy(inUse?.key)
      setLeadsUnstarred(inUse !== undefined && !starredRows.includes(inUse))
      setOpensShort(hasShortList)
      if (hasShortList) setPage("short")
      else showCatalog()
    }
  }

  const setOpen = (next: boolean) => {
    if (openProp === undefined) setUncontrolledOpen(next)
    onOpenChange?.(next)
  }

  const normalized = query.trim().toLocaleLowerCase()
  const visible: Row[] =
    page === "short"
      ? shortRows
      : normalized
        ? allRows.filter((row) =>
            [row.model.label, row.model.shortLabel, row.group.label, row.model.id].some((text) =>
              text?.toLocaleLowerCase().includes(normalized),
            ),
          )
        : tabShown.kind === "starred"
          ? shownStarredRows
          : allRows.filter((row) => row.group.id === tabShown.id)

  const choose = (row: Row) => {
    if (row.model.disabled) return
    onValueChange?.({ providerId: row.group.id, modelId: row.model.id })
    setOpen(false)
  }

  const toggleStar = (row: Row) => {
    if (!onStarredChange) return
    if (!isStarred(row))
      setStarredShown((shown) => (shown.includes(row.key) ? shown : [...shown, row.key]))
    onStarredChange(
      isStarred(row)
        ? starred.filter((each) => !sameRef(each, row.group.id, row.model.id))
        : [...starred, { providerId: row.group.id, modelId: row.model.id }],
    )
  }

  const rowElements = () =>
    Array.from(
      contentRef.current?.querySelectorAll<HTMLElement>(
        '[data-slot="model-level-picker-row"], [data-slot="model-level-picker-all"]',
      ) ?? [],
    )
  const focusRow = (key: string | undefined, fallback: "first" | "last" = "first") => {
    const rows = rowElements()
    const target =
      (key === undefined ? undefined : rows.find((row) => row.dataset.key === key)) ??
      (fallback === "first" ? rows[0] : rows.at(-1))
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: "nearest" })
  }

  // Focus follows the page: the row in use takes it on the short list, which
  // has no search, and search takes it in the catalog.
  const focusPage = React.useRef(() => {})
  focusPage.current = () => {
    if (page === "short") {
      focusRow(inUse?.key)
      return
    }
    rowElements()
      .find((row) => row.dataset.key === inUse?.key)
      ?.scrollIntoView?.({ block: "nearest" })
    searchRef.current?.focus({ preventScroll: true })
  }
  const focused = React.useRef<Page | undefined>(undefined)
  React.useLayoutEffect(() => {
    if (!open) {
      focused.current = undefined
      return
    }
    if (focused.current !== undefined && focused.current !== page) focusPage.current()
    focused.current = page
  }, [open, page])

  const moveFrom = (event: React.KeyboardEvent<HTMLElement>) => {
    const rows = rowElements()
    const at = rows.indexOf(event.currentTarget)
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault()
        const next = rows[at + (event.key === "ArrowDown" ? 1 : -1)]
        if (next) {
          next.focus({ preventScroll: true })
          next.scrollIntoView?.({ block: "nearest" })
        } else if (event.key === "ArrowUp") searchRef.current?.focus()
        return true
      }
      case "Home":
      case "End":
        event.preventDefault()
        focusRow(undefined, event.key === "Home" ? "first" : "last")
        return true
      default:
        return false
    }
  }

  const onRowKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, row: Row) => {
    if (event.target !== event.currentTarget || moveFrom(event)) return
    switch (event.key) {
      case "Enter":
      case " ":
        event.preventDefault()
        choose(row)
        return
      case "s":
      case "S":
        if (page === "short" || event.metaKey || event.ctrlKey || event.altKey) return
        event.preventDefault()
        toggleStar(row)
        return
      case "/":
        if (page === "short") return
        event.preventDefault()
        searchRef.current?.focus()
        return
    }
  }

  // Typing on the short list looks through every model, not only these.
  const searchFromShort = (event: React.KeyboardEvent<HTMLElement>) => {
    if (page !== "short" || event.defaultPrevented) return
    if (event.metaKey || event.ctrlKey || event.altKey || event.nativeEvent.isComposing) return
    if (event.key.length !== 1 || event.key === " ") return
    if ((event.target as HTMLElement).closest('[data-slot="model-level-picker-foot"]')) return
    event.preventDefault()
    showCatalog()
    setQuery(event.key === "/" ? "" : event.key)
  }

  const tabs: { tab: Tab; id: string; label: string; icon: React.ReactNode }[] = [
    ...(starsOffered
      ? [
          {
            tab: { kind: "starred" } as Tab,
            id: "starred",
            label: "Starred",
            icon: <Star aria-hidden="true" className="size-4" />,
          },
        ]
      : []),
    ...groups.map((group) => ({
      tab: { kind: "group", id: group.id } as Tab,
      id: group.id,
      label: group.label,
      icon: <ModelLevelPickerMark group={group} />,
    })),
  ]
  const tabUp = tabKey(tabShown)

  // One Tab stop in the list: the model in use where it is shown, else the first.
  const tabStop = visible.find((row) => row.key === inUse?.key)?.key ?? visible[0]?.key

  // Where the popover hangs from: the trigger, or the span from the trigger's
  // start to its surface's end, as tall as that surface, so the popover clears
  // the surface and ends within it.
  const anchorRect = () => {
    const trigger = triggerRef.current?.getBoundingClientRect() ?? new DOMRect()
    const surface = alignTo?.current?.getBoundingClientRect()
    if (!surface) return trigger
    return new DOMRect(
      trigger.left,
      surface.top,
      Math.max(trigger.width, surface.right - trigger.left),
      surface.height,
    )
  }
  const latestRect = React.useRef(anchorRect)
  latestRect.current = anchorRect
  const anchor = () => ({ getBoundingClientRect: () => latestRect.current() })
  const anchorRef = React.useRef(anchor())
  // Where it goes is settled for the whole opening, with the room the catalog
  // needs, so All models never has to squeeze or move to the other side.
  const [placed, setPlaced] = React.useState<{ spare: number; side: "top" | "bottom" }>()
  const aligned = alignTo !== undefined
  React.useLayoutEffect(() => {
    if (!open) return
    // A new anchor for each opening: the popover takes one only when it changes,
    // and a trigger that mounted after the last one has taken its place.
    anchorRef.current = anchor()
    const rect = latestRect.current()
    const view = triggerRef.current?.ownerDocument.defaultView
    const above = rect.top
    const below = (view?.innerHeight ?? 0) - rect.bottom
    const [room, other] = side === "top" ? [above, below] : [below, above]
    const rem = view
      ? Number.parseFloat(view.getComputedStyle(view.document.documentElement).fontSize)
      : 16
    const turned = room < catalogRoomRem * (rem || 16) && other > room
    setPlaced({
      spare: aligned ? rect.width : Infinity,
      side: turned ? (side === "top" ? "bottom" : "top") : side,
    })
  }, [open, side, aligned])
  const spare = placed?.spare ?? Infinity

  // Many providers are more than one line of tabs: the one that is up is brought into view.
  React.useLayoutEffect(() => {
    const strip = tabsRef.current
    const up = strip?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!strip || !up) return
    const past = up.offsetLeft + up.offsetWidth - strip.clientWidth - strip.scrollLeft
    const before = strip.scrollLeft - up.offsetLeft
    if (past > 0) strip.scrollLeft += past + 6
    else if (before > 0) strip.scrollLeft -= before + 6
  }, [open, page, tabUp])

  const renderRow = (row: Row) => {
    const selected = row.key === inUse?.key
    const starredRow = isStarred(row)
    return (
      <div
        key={row.key}
        role="option"
        tabIndex={row.key === tabStop ? 0 : -1}
        aria-label={row.model.label}
        aria-selected={selected}
        aria-disabled={row.model.disabled || undefined}
        aria-keyshortcuts={page === "catalog" && starsOffered ? "S" : undefined}
        data-slot="model-level-picker-row"
        data-key={row.key}
        data-provider={row.group.id}
        data-model={row.model.id}
        data-selected={selected || undefined}
        onClick={() => choose(row)}
        onKeyDown={(event) => onRowKeyDown(event, row)}
        className="group/row flex h-8.5 min-w-0 shrink-0 cursor-default select-none items-center gap-2.5 rounded-lg pr-2 pl-2 nessa-text-3 text-popover-foreground outline-hidden hover:bg-accent focus-visible:bg-accent aria-disabled:pointer-events-none aria-disabled:opacity-45"
      >
        <ModelLevelPickerMark group={row.group} />
        <span data-slot="model-level-picker-row-label" className="min-w-0 flex-1 truncate">
          {rowName(row.model)}
        </span>
        {page === "catalog" && starsOffered ? (
          <button
            type="button"
            tabIndex={-1}
            data-slot="model-level-picker-star"
            aria-pressed={starredRow}
            aria-label={`${starredRow ? "Unstar" : "Star"} ${row.model.label}`}
            onClick={(event) => {
              event.stopPropagation()
              toggleStar(row)
              event.currentTarget
                .closest<HTMLElement>('[data-slot="model-level-picker-row"]')
                ?.focus({ preventScroll: true })
            }}
            className={cn(
              "-my-1 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none transition-opacity [transition-duration:var(--nessa-motion-duration-fast)] hover:text-foreground group-hover/row:opacity-100 group-focus-visible/row:opacity-100 motion-reduce:transition-none",
              (starredRow || (tabShown.kind === "starred" && !normalized)) && "opacity-100",
            )}
          >
            <Star className="size-3.5" fill={starredRow ? "currentColor" : "none"} aria-hidden="true" />
          </button>
        ) : null}
        <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center">
          {selected ? <Check className="size-4" /> : null}
        </span>
      </div>
    )
  }

  const levelWords = !selectedModel
    ? ""
    : levels.length === 0
      ? "Not on this model"
      : (selectedLevel?.label ?? unsetLevelLabel)
  const fastOn = fast !== undefined && fast.available && fast.pressed

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      {alignTo ? <Popover.Anchor virtualRef={anchorRef} /> : null}
      <Popover.Trigger asChild>
        <button
          ref={composedTriggerRef}
          type="button"
          data-slot="model-level-picker-trigger"
          disabled={disabled}
          aria-label={
            triggerLabel ??
            (selectedModel
              ? `Change model, currently ${[selectedModel.label, selectedLevel?.label, fastOn ? "Fast" : undefined].filter(Boolean).join(", ")}`
              : placeholder)
          }
          className={cn(
            "inline-flex h-9 min-w-9 max-w-72 shrink items-center gap-1.5 rounded-full px-3 font-sans nessa-text-4 font-medium text-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50",
            className,
          )}
        >
          {selectedGroup ? <ModelLevelPickerMark group={selectedGroup} /> : null}
          <span data-slot="model-level-picker-trigger-label" className="min-w-0 truncate">
            {selectedModel ? rowName(selectedModel) : placeholder}
          </span>
          {fastOn ? (
            <Zap
              aria-hidden="true"
              data-slot="model-level-picker-trigger-fast"
              className="-ml-0.5 size-3.5 shrink-0"
              fill="currentColor"
            />
          ) : null}
          {selectedLevel ? (
            <span data-slot="model-level-picker-trigger-level" className="shrink-0 font-normal text-muted-foreground">
              {selectedLevel.label}
            </span>
          ) : null}
          <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </Popover.Trigger>
      <Popover.Portal container={container}>
        <Popover.Content
          {...layerScope}
          ref={contentRef}
          data-slot="model-level-picker"
          data-page={page}
          aria-label={contentLabel}
          side={placed?.side ?? side}
          align={spare < pageWidth[page] ? "end" : align}
          sideOffset={8}
          collisionPadding={12}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            leftBy.current = undefined
            focusReturn.capture(contentRef.current)
            focusPage.current()
          }}
          // Escape with a search clears it first; the popover listens before the field does.
          onEscapeKeyDown={(event) => {
            if (!query) return
            event.preventDefault()
            setQuery("")
            searchRef.current?.focus()
          }}
          onInteractOutside={() => {
            leftBy.current = "press"
          }}
          // A press elsewhere has already put focus where it belongs.
          onCloseAutoFocus={(event) => {
            if (leftBy.current === undefined) focusReturn.release(event)
          }}
          onKeyDown={searchFromShort}
          style={{ width: pageWidth[page] }}
          className={cn(
            "z-50 flex max-h-(--radix-popover-content-available-height) max-w-[calc(100vw-1.5rem)] origin-(--radix-popover-content-transform-origin) flex-col overflow-hidden rounded-2xl border border-hairline bg-popover font-sans text-popover-foreground shadow-xl outline-none data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
            contentClassName,
          )}
        >
          {page === "catalog" ? (
            <div className="flex h-10.5 shrink-0 items-center gap-2 border-b border-hairline px-3.5 text-muted-foreground">
              {opensShort ? (
                <button
                  type="button"
                  data-slot="model-level-picker-back"
                  aria-label="Back to starred models"
                  onClick={() => {
                    setQuery("")
                    setPage("short")
                  }}
                  className="-m-1 flex size-6 shrink-0 items-center justify-center rounded-md outline-none hover:text-foreground focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <ChevronLeft aria-hidden="true" className="size-4" />
                </button>
              ) : (
                <Search aria-hidden="true" className="size-4 shrink-0" />
              )}
              <label data-slot="model-level-picker-search" className="flex h-full min-w-0 flex-1 items-center">
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Search models"
                  placeholder={searchPlaceholder ?? `Search ${allRows.length} models`}
                  onChange={(event) => {
                    setQuery(event.target.value)
                    if (listRef.current) listRef.current.scrollTop = 0
                  }}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return
                    if (event.key === "ArrowDown") {
                      event.preventDefault()
                      focusRow(normalized ? undefined : inUse?.key)
                    } else if (event.key === "Enter" && normalized) {
                      const first = visible.find((row) => !row.model.disabled)
                      if (!first) return
                      event.preventDefault()
                      choose(first)
                    }
                  }}
                  className="min-w-0 flex-1 bg-transparent nessa-text-3 text-foreground outline-none placeholder:text-muted-foreground/70"
                />
              </label>
            </div>
          ) : null}
          <div
            ref={listRef}
            role="listbox"
            aria-label="Models"
            data-slot="model-level-picker-list"
            className={cn(
              "flex min-h-0 shrink flex-col overflow-y-auto p-1.5 [scrollbar-width:none]",
              page === "catalog" ? "h-67" : "max-h-80 pb-0",
            )}
          >
            {visible.map(renderRow)}
            {visible.length === 0 ? (
              <p
                data-slot="model-level-picker-empty"
                className="m-0 px-2.5 py-5 text-center nessa-text-3 text-muted-foreground"
              >
                {normalized
                  ? `${emptyMessage} “${query.trim()}”`
                  : tabShown.kind === "starred" && starsOffered
                    ? starredEmptyMessage
                    : noModelsMessage}
              </p>
            ) : null}
          </div>
          {page === "short" ? (
            <div className="flex shrink-0 flex-col px-1.5 pb-1.5">
              <button
                type="button"
                data-slot="model-level-picker-all"
                onClick={showCatalog}
                onKeyDown={moveFrom}
                className="flex h-8.5 shrink-0 items-center gap-2.5 rounded-lg pr-2 pl-8.5 text-left nessa-text-3 text-muted-foreground outline-hidden hover:bg-accent focus-visible:bg-accent"
              >
                <span className="min-w-0 flex-1 truncate">All models</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
              </button>
            </div>
          ) : null}
          {page === "catalog" ? (
            <div
              ref={tabsRef}
              role="group"
              aria-label="Providers"
              data-slot="model-level-picker-tabs"
              className="relative flex shrink-0 gap-0.5 overflow-x-auto border-t border-hairline p-1.5 [scrollbar-width:none]"
            >
              {tabs.map((each) => {
                const current = !normalized && tabKey(each.tab) === tabUp
                return (
                  <button
                    key={tabKey(each.tab)}
                    type="button"
                    data-slot="model-level-picker-tab"
                    data-tab={each.id}
                    aria-label={each.label}
                    aria-current={current ? "true" : undefined}
                    title={each.label}
                    onClick={() => {
                      setQuery("")
                      setTab(each.tab)
                      if (listRef.current) listRef.current.scrollTop = 0
                    }}
                    className={cn(
                      "flex h-7.5 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 nessa-text-2 font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                      current && "bg-accent text-foreground",
                    )}
                  >
                    {each.icon}
                    {current ? <span className="max-w-32 truncate">{each.label}</span> : null}
                  </button>
                )
              })}
            </div>
          ) : null}
          {thinks || fast ? (
            <div
              data-slot="model-level-picker-foot"
              className="shrink-0 border-t border-hairline px-3.5 pt-2 pb-2.5"
            >
              <div className="flex h-6 items-center gap-1.5 nessa-text-3">
                <span>Thinking</span>
                <span data-slot="model-level-picker-level" className="text-muted-foreground">
                  {levelWords}
                </span>
                {fast ? (
                  <ModelFastMode
                    pressed={fastOn}
                    onPressedChange={fast.onPressedChange}
                    disabled={!fast.available}
                    title={fast.available ? "Fast mode" : "This model has no Fast mode"}
                    icon={({ pressed }) => (
                      <>
                        <Zap aria-hidden="true" className="size-3.5" fill={pressed ? "currentColor" : "none"} />
                        Fast
                      </>
                    )}
                    className={cn(
                      "-mr-1.5 ml-auto h-6 w-auto gap-1 pr-2.5 pl-2 nessa-text-2 font-medium hover:bg-accent hover:text-foreground",
                      fastOn && "bg-accent text-foreground",
                    )}
                  />
                ) : null}
              </div>
              <LevelSlider
                levels={levels}
                value={selectedLevel?.value}
                valueText={levelWords}
                disabled={selectedModel?.disabled === true}
                onChoose={(level) => {
                  if (value) onValueChange?.({ ...value, level })
                }}
              />
            </div>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

export { ModelLevelPicker, ModelLevelPickerMark }

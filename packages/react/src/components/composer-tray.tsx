"use client"

import * as React from "react"
import { X } from "lucide-react"

import { useComposedRefs } from "@/lib/compose"
import { cn } from "@/lib/utils"

import { nextFocus, pillsThatFit, stillRemoved } from "./composer-tray-model"

/**
 * The tray on top of a chat's composer: one row of small pills for what the
 * chat has going on (its plan, its outputs, a review, an app), a trailing
 * slot on the right of the same row for a control such as scroll-to-latest,
 * and the panel a pill opens just above the row.
 *
 * The tray owns which panel is open (one at most), which pills the person
 * removed, and which pills did not fit and sit in the "+N" stack. The host
 * says which items there are. Escape, the panel's close, a second click on
 * its pill or a click outside the tray closes a panel, and a panel whose
 * item left the tray is closed with it.
 *
 * A removed pill stays gone for as long as the tray is mounted, until its
 * item's `version` changes. Nothing is saved: key the tray by chat, and
 * every pill is back on the next visit.
 */
type Version = string | number | undefined

interface TrayContextValue {
  open: string | null
  setOpen: (value: string | null) => void
  /** Close the panel only if it is still `value`'s: for an item leaving. */
  closeIf: (value: string) => void
  /** After an item unmounted: close its panel if its pill did not come back
   * (a StrictMode replay) and the tray itself is still there. */
  closeIfGone: (value: string) => void
  baseId: string
  rootRef: React.RefObject<HTMLDivElement | null>
  removed: ReadonlyMap<string, Version>
  remove: (value: string, version: Version) => void
  /** Items that did not fit, by value, with their order in the stack. */
  stacked: ReadonlyMap<string, number>
  setStacked: (next: ReadonlyMap<string, number>) => void
  /** The stack's rows, one per stacked pill, in stack order. */
  rows: RowStore
  /** The item whose pill or stack row has focus, kept across the switch
   * between the two so focus can follow the item. */
  focused: React.RefObject<string | null>
}

interface StackRowEntry {
  value: string
  order: number
  row: Omit<StackRowProps, "value">
}

/** The stacked pills' rows, published by each pill and drawn by the stack
 * panel in one ordered list, so their DOM order is the order shown. */
interface RowStore {
  set: (value: string, entry: StackRowEntry | undefined) => void
  subscribe: (listener: () => void) => () => void
  get: () => readonly StackRowEntry[]
}

function createRowStore(): RowStore {
  let entries = new Map<string, StackRowEntry>()
  let snapshot: readonly StackRowEntry[] = []
  const listeners = new Set<() => void>()
  return {
    set(value, entry) {
      if (!entry && !entries.has(value)) return
      entries = new Map(entries)
      if (entry) entries.set(value, entry)
      else entries.delete(value)
      snapshot = [...entries.values()].sort((a, b) => a.order - b.order)
      listeners.forEach((listener) => listener())
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    get: () => snapshot,
  }
}

/** The value the "+N" pill and its panel use. */
const STACK = "composer-tray-stack"

const TrayContext = React.createContext<TrayContextValue | null>(null)

function useTray(consumer: string) {
  const context = React.useContext(TrayContext)
  if (!context) throw new Error(`${consumer} must be used inside ComposerTray`)
  return context
}

const pillId = (baseId: string, value: string) => `${baseId}-pill-${value}`
const panelId = (baseId: string, value: string) => `${baseId}-panel-${value}`

/** Where an item's panel grows from and focus returns to: its pill, or the
 * "+N" pill while the item sits in the stack. */
function anchorOf(document: Document, baseId: string, value: string) {
  const pill = document.getElementById(pillId(baseId, value))
  if (pill?.closest("[data-stacked]")) return document.getElementById(pillId(baseId, STACK))
  return pill
}

const sameStack = (a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>) =>
  a.size === b.size && [...a].every(([value, order]) => b.get(value) === order)

interface ExitMotion {
  readonly events: readonly ["animationend", "animationcancel"] | readonly ["transitionend", "transitioncancel"]
  readonly running: (animation: Animation) => boolean
  readonly ended: (event: Event) => boolean
}

const exitAnimation: ExitMotion = {
  events: ["animationend", "animationcancel"],
  running: (animation) =>
    animation instanceof CSSAnimation && animation.animationName === "nessa-exit",
  ended: (event) => (event as AnimationEvent).animationName === "nessa-exit",
}

const fadeTransition: ExitMotion = {
  events: ["transitionend", "transitioncancel"],
  running: (animation) =>
    animation instanceof CSSTransition && animation.transitionProperty === "opacity",
  ended: (event) => (event as TransitionEvent).propertyName === "opacity",
}

/** Calls `done` when `element`'s own exit motion ends or is cancelled (hidden
 * mid-fade), so a fade can never leave its state behind. */
function useExitDone(
  ref: React.RefObject<HTMLElement | null>,
  active: boolean,
  done: () => void,
  motion: ExitMotion = exitAnimation,
) {
  const latest = React.useRef(done)
  React.useLayoutEffect(() => {
    latest.current = done
  })
  React.useEffect(() => {
    const element = ref.current
    if (!active || !element) return
    const finishWith = latest.current
    let settled = false
    const settle = () => {
      if (settled) return
      settled = true
      finishWith()
    }
    const exiting = () =>
      typeof element.getAnimations === "function" &&
      element
        .getAnimations()
        .some((animation) => animation.playState === "running" && motion.running(animation))
    const finish = (event: Event) => {
      if (event.target === element && motion.ended(event) && !exiting()) settle()
    }
    const view = element.ownerDocument.defaultView
    const frame = view?.requestAnimationFrame(() => {
      if (!exiting()) settle()
    })
    for (const type of motion.events) element.addEventListener(type, finish)
    return () => {
      if (frame !== undefined) view?.cancelAnimationFrame(frame)
      for (const type of motion.events) element.removeEventListener(type, finish)
    }
  }, [ref, active, motion])
}

/** The pills in the row a person can move to: shown, staying, and enabled. */
const ROW_PILLS =
  "[data-slot=tray-item]:not([data-stacked]):not([data-leaving]) [data-slot=tray-pill]:not(:disabled), [data-stack-pill]"

/**
 * A removal in progress, fixed to the version the person dismissed. A new
 * version arriving during the fade ends it: that is a different item, and
 * it stays.
 */
function useLeaving(version: Version) {
  const [at, setAt] = React.useState<{ version: Version } | null>(null)
  const leaving = at !== null && Object.is(at.version, version)
  if (at !== null && !leaving) setAt(null)
  return {
    leaving,
    start: () => setAt({ version }),
    stop: () => setAt(null),
  }
}

const reducedMotion = (document: Document) =>
  document.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches ?? true

export interface ComposerTrayProps extends React.ComponentProps<"div"> {
  /** The item whose panel is open, or `null`. Controlled when given. */
  open?: string | null
  defaultOpen?: string | null
  onOpenChange?: (open: string | null) => void
  /** The title of the panel the "+N" pill opens. */
  stackTitle?: React.ReactNode
}

function ComposerTray({
  open: openProp,
  defaultOpen = null,
  onOpenChange,
  stackTitle = "More in this chat",
  className,
  children,
  ref: forwardedRef,
  ...props
}: ComposerTrayProps) {
  const [uncontrolled, setUncontrolled] = React.useState<string | null>(defaultOpen)
  const open = openProp === undefined ? uncontrolled : openProp
  const baseId = React.useId()
  const rootRef = React.useRef<HTMLDivElement>(null)
  const rootComposed = useComposedRefs(rootRef, forwardedRef)
  const [removed, setRemoved] = React.useState<ReadonlyMap<string, Version>>(() => new Map())
  const [stacked, setStackedState] = React.useState<ReadonlyMap<string, number>>(() => new Map())
  const [rows] = React.useState(createRowStore)
  const focused = React.useRef<string | null>(null)
  const remove = React.useCallback((value: string, version: Version) => {
    setRemoved((before) => new Map(before).set(value, version))
  }, [])
  const setStacked = React.useCallback((next: ReadonlyMap<string, number>) => {
    setStackedState((before) => (sameStack(before, next) ? before : next))
  }, [])
  const setOpen = React.useCallback(
    (value: string | null) => {
      if (openProp === undefined) setUncontrolled(value)
      onOpenChange?.(value)
    },
    [openProp, onOpenChange],
  )

  const openRef = React.useRef(open)
  const setOpenRef = React.useRef(setOpen)
  React.useLayoutEffect(() => {
    openRef.current = open
    setOpenRef.current = setOpen
  })
  const closeIf = React.useCallback((value: string) => {
    if (openRef.current !== value) return
    openRef.current = null
    setOpenRef.current(null)
  }, [])
  const closeIfGone = React.useCallback(
    (value: string) => {
      queueMicrotask(() => {
        const root = rootRef.current
        if (!root?.isConnected) return
        if (!root.ownerDocument.getElementById(pillId(baseId, value))) closeIf(value)
      })
    },
    [baseId, closeIf],
  )
  const inside = React.useRef<Event | null>(null)

  React.useEffect(() => {
    if (open === null) return
    const document = rootRef.current?.ownerDocument
    if (!document) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return
      event.preventDefault()
      const active = document.activeElement
      const ours = !active || active.localName === "body" || rootRef.current?.contains(active)
      setOpen(null)
      if (ours) anchorOf(document, baseId, open)?.focus()
    }
    const onPointer = (event: PointerEvent) => {
      if (inside.current === event) return
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return
      setOpen(null)
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onPointer)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("pointerdown", onPointer)
    }
  }, [open, setOpen, baseId])

  const context = React.useMemo(
    () => ({
      open,
      setOpen,
      closeIf,
      closeIfGone,
      baseId,
      rootRef,
      removed,
      remove,
      stacked,
      setStacked,
      rows,
      focused,
    }),
    [open, setOpen, closeIf, closeIfGone, baseId, removed, remove, stacked, setStacked, rows],
  )
  return (
    <TrayContext.Provider value={context}>
      <div
        {...props}
        ref={rootComposed}
        data-slot="composer-tray"
        className={cn("relative flex min-w-0 flex-col font-sans", className)}
        onPointerDown={(event) => {
          inside.current = event.nativeEvent
          props.onPointerDown?.(event)
        }}
        onFocus={(event) => {
          focused.current =
            (event.target as Element).closest("[data-value]")?.getAttribute("data-value") ?? null
          props.onFocus?.(event)
        }}
        onBlur={(event) => {
          const to = event.relatedTarget
          if (to && !event.currentTarget.contains(to)) focused.current = null
          props.onBlur?.(event)
        }}
      >
        {children}
        {stacked.size > 0 && (
          <TrayPanel value={STACK} title={stackTitle} count={stacked.size}>
            <StackRows />
          </TrayPanel>
        )}
      </div>
    </TrayContext.Provider>
  )
}

/**
 * The tray's one row: the items in the middle and the trailing slot at the
 * right end. With the default `stack` overflow the pills are centred on the
 * composer and grow out to both sides; `scroll` keeps them at the start. The
 * same room is kept free on the left as the trailing slot has on the right,
 * so the pills stay centred whether or not it holds a control. That room is
 * `--composer-tray-side`: one row-height control by default. Set it to the
 * trailing slot's width when it holds more.
 */
function ComposerTrayRow({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="composer-tray-row"
      className={cn(
        "grid min-h-7 min-w-0 grid-cols-[var(--composer-tray-side,--spacing(7))_minmax(0,1fr)_var(--composer-tray-side,--spacing(7))] items-center gap-2",
        className,
      )}
      {...props}
    />
  )
}

export interface ComposerTrayItemsProps extends React.ComponentProps<"div"> {
  /** What the row of pills is called for assistive technology. */
  label?: string
  /**
   * What happens to pills that do not fit. `stack` (the default) keeps the
   * ones that fit and puts the rest behind a "+N" pill that lists them;
   * `scroll` scrolls the row sideways under a fade at the far end.
   */
  overflow?: "stack" | "scroll"
  /** The "+N" pill's name, from how many pills it holds. */
  stackLabel?: (count: number) => string
}

/** Room kept for the "+N" pill before it has been drawn once. */
const STACK_PILL_ESTIMATE = 56

/**
 * The pills, in the order given; arrow keys move between them. Pills that
 * do not fit go behind a "+N" pill (or scroll, see `overflow`), so the row
 * is always one line.
 */
function ComposerTrayItems({
  label = "Chat items",
  overflow = "stack",
  stackLabel = (count) => `${count} more`,
  className,
  onKeyDown,
  children,
  ref: forwardedRef,
  ...props
}: ComposerTrayItemsProps) {
  const { open, setOpen, closeIf, closeIfGone, baseId, stacked, setStacked } =
    useTray("ComposerTrayItems")
  const ref = React.useRef<HTMLDivElement>(null)
  const composed = useComposedRefs(ref, forwardedRef)
  const [overflowing, setOverflowing] = React.useState(false)
  const stacking = overflow === "stack"

  React.useLayoutEffect(() => {
    const row = ref.current
    if (!row) return
    const measure = () => {
      if (!stacking) {
        setStacked(new Map())
        setOverflowing(row.scrollWidth > row.clientWidth + 1)
        return
      }
      setOverflowing(false)
      const items = Array.from(row.querySelectorAll<HTMLElement>(":scope > [data-slot=tray-item]"))
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0
      const more = row.querySelector<HTMLElement>(":scope > [data-stack-pill]")
      const fit = pillsThatFit(
        items.map((item) => item.offsetWidth),
        gap,
        row.clientWidth,
        more?.offsetWidth ?? STACK_PILL_ESTIMATE,
      )
      const next = new Map<string, number>()
      items.slice(fit).forEach((item, order) => next.set(item.dataset.value!, order))
      setStacked(next)
    }
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(row)
    const mutations = new MutationObserver(measure)
    mutations.observe(row, {
      childList: true,
      subtree: true,
      characterData: true,
    })
    return () => {
      resize.disconnect()
      mutations.disconnect()
    }
  }, [stacking, setStacked])

  React.useEffect(() => () => setStacked(new Map()), [setStacked])
  React.useEffect(() => {
    if (stacked.size === 0) closeIf(STACK)
  }, [stacked.size, closeIf])
  React.useEffect(() => () => closeIfGone(STACK), [closeIfGone])

  const expanded = open === STACK
  return (
    <div
      {...props}
      ref={composed}
      role="group"
      aria-label={label}
      data-slot="composer-tray-items"
      data-overflow={overflow}
      data-overflowing={overflowing || undefined}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        if (event.defaultPrevented) return
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
        const pills = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(ROW_PILLS))
        const at = pills.findIndex((pill) => pill === event.target)
        if (at < 0) return
        const next = pills[at + (event.key === "ArrowRight" ? 1 : -1)]
        if (!next) return
        event.preventDefault()
        next.focus()
      }}
      className={cn(
        "relative col-start-2 flex min-w-0 items-center gap-1.5 px-px py-0.5",
        stacking
          ? "justify-center overflow-visible"
          : "overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden data-[overflowing]:[mask-image:linear-gradient(90deg,#000_calc(100%-28px),transparent)]",
        className,
      )}
    >
      {children}
      {stacking && stacked.size > 0 && (
        <button
          type="button"
          id={pillId(baseId, STACK)}
          data-slot="tray-pill"
          data-stack-pill=""
          aria-label={stackLabel(stacked.size)}
          aria-haspopup="dialog"
          aria-expanded={expanded}
          aria-controls={expanded ? panelId(baseId, STACK) : undefined}
          onClick={() => setOpen(expanded ? null : STACK)}
          className={cn(pillClasses, "pr-2.5 pl-2")}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.4}
            strokeLinecap="round"
          >
            <rect x={3} y={2.5} width={10} height={3} rx={1.5} />
            <rect x={3} y={6.5} width={10} height={3} rx={1.5} />
            <rect x={3} y={10.5} width={10} height={3} rx={1.5} />
          </svg>
          <span className="tabular-nums">+{stacked.size}</span>
        </button>
      )}
    </div>
  )
}

/**
 * The right end of the tray's row, for a control that is not an item. It is
 * `--composer-tray-side` wide (one row-height control by default); set that
 * on the tray for wider content.
 */
function ComposerTrayTrailing({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="composer-tray-trailing"
      className={cn("col-start-3 flex shrink-0 items-center justify-end gap-1.5", className)}
      {...props}
    />
  )
}

/** What a pill is saying about its item. */
export type TrayPillState = "quiet" | "live" | "done" | "attention"

export interface TrayPillProps extends Omit<React.ComponentProps<"button">, "value"> {
  /** The item's identity: the panel with the same value is the one it opens. */
  value: string
  /** The leading mark: a `PlanStepGlyph`, or a bare 14px glyph. */
  icon?: React.ReactNode
  /** Short detail after the label, such as "2/5" or "4 files". */
  count?: React.ReactNode
  state?: TrayPillState
  /**
   * The pill opens its panel (the default). A pill with nothing to open
   * sets this to false and says what picking it does with `onSelect`.
   * Turning it false while its panel is open closes the panel.
   */
  opens?: boolean
  /** Picking a pill that does not open a panel, in the row or the stack. */
  onSelect?: () => void
  /**
   * The person can take the pill off the tray: on hover its icon turns
   * into a ×, and Delete removes a focused pill. On by default.
   */
  removable?: boolean
  /** The remove button's name. */
  removeLabel?: string
  /**
   * What the item is at: a pill removed at one version comes back when it
   * changes, such as a plan the agent updates again. Give a value that never
   * repeats (an id or a counter), or a removed pill can hide again.
   */
  version?: string | number
}

const pillClasses = cn(
  "inline-flex h-7 shrink-0 items-center gap-1.75 rounded-full bg-muted pr-2.75 pl-2.25 nessa-text-2 font-medium text-muted-foreground shadow-[inset_0_0_0_1px_var(--hairline)] outline-none",
  "transition-[color,background-color,box-shadow,scale] duration-(--nessa-motion-duration-fast) ease-(--nessa-motion-easing-standard)",
  "hover:bg-[color-mix(in_oklab,var(--muted),var(--foreground)_4%)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-97",
  "aria-expanded:text-foreground aria-expanded:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_22%,transparent)]",
  "data-[state=attention]:text-foreground",
  "[&_svg:not([class*='size-'])]:size-3.5 [&_svg]:shrink-0",
)

/** The icon slot: the item's mark, and the × that takes its place on hover. */
const markClasses =
  "grid size-3.5 shrink-0 place-items-center *:[grid-area:1/1] transition-[opacity,scale] duration-(--nessa-motion-duration-fast) ease-(--nessa-motion-easing-standard)"

function RemoveMark({
  label,
  onRemove,
  className,
}: {
  label: string
  onRemove: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      data-slot="tray-remove"
      onClick={(event) => {
        event.stopPropagation()
        onRemove()
      }}
      className={cn(
        "pointer-events-none absolute top-1/2 grid size-5 -translate-y-1/2 scale-60 place-items-center rounded-full text-foreground opacity-0 outline-none",
        "transition-[opacity,scale,background-color] duration-(--nessa-motion-duration-fast) ease-(--nessa-motion-easing-standard)",
        "hover:bg-[color-mix(in_oklab,var(--foreground)_12%,transparent)] [&_svg]:size-2.5",
        className,
      )}
    >
      <X aria-hidden="true" strokeWidth={2.25} />
    </button>
  )
}

/**
 * One item in the tray. It enters with a short rise, is pressed while its
 * panel shows, and leaves with a short fade when the person removes it.
 * When it does not fit the row it is drawn as a row of the "+N" stack.
 */
function TrayPill({
  value,
  icon,
  count,
  state = "quiet",
  opens = true,
  onSelect,
  removable = true,
  removeLabel = "Remove from tray",
  version,
  className,
  children,
  onClick,
  onKeyDown,
  ...props
}: TrayPillProps) {
  const {
    open,
    setOpen,
    closeIf,
    closeIfGone,
    baseId,
    rootRef,
    removed,
    remove,
    stacked,
    rows,
    focused,
  } = useTray("TrayPill")
  const { leaving, start: startLeaving, stop: stopLeaving } = useLeaving(version)
  const itemRef = React.useRef<HTMLSpanElement>(null)
  const expanded = opens && open === value
  const order = stacked.get(value)
  const inStack = order !== undefined
  const gone = stillRemoved(removed, value, version)
  useExitDone(itemRef, leaving && !gone, () => remove(value, version))

  React.useEffect(() => {
    if (gone || !opens) closeIf(value)
  }, [gone, opens, value, closeIf])
  React.useEffect(() => () => closeIfGone(value), [value, closeIfGone])

  const activate = (event: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(event)
    if (event.defaultPrevented) return
    if (opens) setOpen(expanded ? null : value)
    else onSelect?.()
  }

  const takeOff = (from: HTMLElement | null, fade = true, at: Version = version) => {
    const document = rootRef.current?.ownerDocument
    if (!document) return
    const lastInStack = inStack && stacked.size === 1
    if (open === value || (lastInStack && open === STACK)) setOpen(null)
    const stackList = rootRef.current?.querySelector("[data-slot=composer-tray-stack]")
    if (lastInStack && stackList?.contains(document.activeElement)) {
      const shown = Array.from(rootRef.current!.querySelectorAll<HTMLElement>(ROW_PILLS)).filter(
        (pill) => !pill.hasAttribute("data-stack-pill"),
      )
      shown.at(-1)?.focus()
    }
    if (from && from.contains(document.activeElement)) {
      const pills = Array.from(rootRef.current!.querySelectorAll<HTMLElement>(ROW_PILLS))
      const at = pills.findIndex((pill) => from.contains(pill))
      nextFocus(pills, at, (pill) => !from.contains(pill))?.focus()
    }
    if (!fade || reducedMotion(document)) remove(value, at)
    else startLeaving()
  }

  const onDelete = (event: React.KeyboardEvent, from: HTMLElement | null) => {
    if (!removable || (event.key !== "Delete" && event.key !== "Backspace")) return
    event.preventDefault()
    takeOff(from)
  }

  const focusStackPill = () =>
    rootRef.current?.ownerDocument.getElementById(pillId(baseId, STACK))?.focus()

  React.useLayoutEffect(() => {
    rows.set(
      value,
      inStack && !gone
        ? {
            value,
            order,
            row: {
              icon,
              count,
              expanded,
              removable,
              removeLabel,
              disabled: props.disabled,
              version,
              children,
              onPick: (event) => {
                activate(event)
                if (opens && !event.defaultPrevented) focusStackPill()
              },
              onRemove: (at) => takeOff(null, false, at),
              onNoneLeft: focusStackPill,
            },
          }
        : undefined,
    )
  })
  React.useLayoutEffect(() => () => rows.set(value, undefined), [rows, value])

  const wasInStack = React.useRef(inStack)
  React.useLayoutEffect(() => {
    if (wasInStack.current === inStack) return
    wasInStack.current = inStack
    const root = rootRef.current
    if (gone || !root || focused.current !== value) return
    const active = root.ownerDocument.activeElement
    if (active && active.localName !== "body" && !root.contains(active)) return
    if (inStack) focusStackPill()
    else root.ownerDocument.getElementById(pillId(baseId, value))?.focus()
  })

  if (gone) {
    if (leaving) stopLeaving()
    return null
  }

  const mark = (
    <span
      data-slot="tray-pill-mark"
      className={cn(
        markClasses,
        removable &&
          "group-hover/item:scale-60 group-hover/item:opacity-0 group-has-[:focus-visible]/item:scale-60 group-has-[:focus-visible]/item:opacity-0",
      )}
    >
      {icon}
    </span>
  )
  const showRemove =
    "group-hover/item:pointer-events-auto group-hover/item:scale-100 group-hover/item:opacity-100 group-has-[:focus-visible]/item:scale-100 group-has-[:focus-visible]/item:opacity-100"

  return (
    <>
      <span
        ref={itemRef}
        data-slot="tray-item"
        data-value={value}
        data-stacked={inStack || undefined}
        data-leaving={leaving || undefined}
        aria-hidden={inStack || undefined}
        inert={inStack || leaving}
        className={cn(
          "group/item relative inline-flex shrink-0 animate-nessa-enter",
          inStack && "pointer-events-none invisible absolute top-0.5 left-0",
          leaving && "animate-nessa-exit",
        )}
      >
        <button
          type="button"
          id={pillId(baseId, value)}
          data-slot="tray-pill"
          data-state={state}
          aria-expanded={opens ? expanded : undefined}
          aria-haspopup={opens ? "dialog" : undefined}
          aria-controls={expanded ? panelId(baseId, value) : undefined}
          aria-keyshortcuts={removable ? "Delete" : undefined}
          onClick={activate}
          onKeyDown={(event) => {
            onKeyDown?.(event)
            if (!event.defaultPrevented) onDelete(event, itemRef.current)
          }}
          className={cn(pillClasses, className)}
          {...props}
        >
          {mark}
          <span className="truncate">{children}</span>
          {count !== undefined && count !== null && (
            <span data-slot="tray-pill-count" className="text-muted-foreground tabular-nums">
              {count}
            </span>
          )}
        </button>
        {removable && (
          <RemoveMark
            label={removeLabel}
            onRemove={() => takeOff(itemRef.current)}
            className={cn("left-1", showRemove)}
          />
        )}
      </span>
    </>
  )
}

interface StackRowProps {
  value: string
  icon: React.ReactNode
  count: React.ReactNode
  expanded: boolean
  removable: boolean
  removeLabel: string
  disabled?: boolean
  version: Version
  onPick: (event: React.MouseEvent<HTMLButtonElement>) => void
  onRemove: (version: Version) => void
  /** Focus has nowhere to go in the stack: every other row is disabled. */
  onNoneLeft: () => void
  children: React.ReactNode
}

/** The stack panel's list: every stacked pill's row, in stack order. */
function StackRows() {
  const { rows } = useTray("StackRows")
  const entries = React.useSyncExternalStore(rows.subscribe, rows.get, rows.get)
  return (
    <div
      role="list"
      data-slot="composer-tray-stack"
      className="flex min-h-0 flex-col overflow-y-auto overscroll-contain px-0.5 [scrollbar-width:thin]"
    >
      {entries.map((entry) => (
        <StackRow key={entry.value} value={entry.value} {...entry.row} />
      ))}
    </div>
  )
}

function StackRow({
  value,
  icon,
  count,
  expanded,
  removable,
  removeLabel,
  disabled,
  version,
  onPick,
  onRemove,
  onNoneLeft,
  children,
}: StackRowProps) {
  const ref = React.useRef<HTMLDivElement>(null)
  const { leaving, start: startLeaving } = useLeaving(version)
  const pending = React.useRef<(() => void) | null>(null)
  pending.current = leaving ? () => onRemove(version) : null
  React.useEffect(() => () => pending.current?.(), [])
  useExitDone(ref, leaving, () => {
    pending.current = null
    onRemove(version)
  })
  const takeOff = () => {
    const row = ref.current
    if (!row) return
    if (row.contains(row.ownerDocument.activeElement)) {
      const rows = Array.from(
        row.parentElement?.querySelectorAll<HTMLElement>(
          "[data-slot=tray-stack-row]:not([data-leaving])",
        ) ?? [],
      )
      const pick = (other: HTMLElement) =>
        other.querySelector<HTMLElement>("button[data-slot=tray-stack-pick]:not(:disabled)")
      const next = nextFocus(rows, rows.indexOf(row), (other) => other !== row && !!pick(other))
      if (next) pick(next)!.focus()
      else if (rows.length > 1) onNoneLeft()
    }
    if (reducedMotion(row.ownerDocument)) onRemove(version)
    else startLeaving()
  }
  return (
    <div
      ref={ref}
      role="listitem"
      data-slot="tray-stack-row"
      data-value={value}
      data-leaving={leaving || undefined}
      className={cn("group/item relative", leaving && "pointer-events-none animate-nessa-exit")}
    >
      <button
        type="button"
        data-slot="tray-stack-pick"
        disabled={disabled}
        aria-expanded={expanded || undefined}
        aria-keyshortcuts={removable ? "Delete" : undefined}
        onClick={onPick}
        onKeyDown={(event) => {
          if (!removable || (event.key !== "Delete" && event.key !== "Backspace")) return
          event.preventDefault()
          takeOff()
        }}
        className={cn(
          "flex w-full items-center gap-2.25 rounded-lg px-2.5 py-1.75 text-left nessa-text-3 text-foreground outline-none",
          "transition-colors duration-(--nessa-motion-duration-fast) hover:bg-accent focus-visible:bg-accent",
          "disabled:pointer-events-none disabled:opacity-50",
          "[&_svg:not([class*='size-'])]:size-3.5 [&_svg]:shrink-0",
        )}
      >
        <span
          className={cn(
            markClasses,
            "size-4.5 text-muted-foreground",
            removable &&
              "group-hover/item:scale-60 group-hover/item:opacity-0 group-has-[:focus-visible]/item:scale-60 group-has-[:focus-visible]/item:opacity-0",
          )}
        >
          {icon}
        </span>
        <span className="min-w-0 truncate">{children}</span>
        {count !== undefined && count !== null && (
          <span className="ml-auto nessa-text-2 text-muted-foreground tabular-nums">
            {count}
          </span>
        )}
      </button>
      {removable && (
        <RemoveMark
          label={removeLabel}
          onRemove={takeOff}
          className="left-2.25 group-hover/item:pointer-events-auto group-hover/item:scale-100 group-hover/item:opacity-100 group-has-[:focus-visible]/item:scale-100 group-has-[:focus-visible]/item:opacity-100"
        />
      )}
    </div>
  )
}

export interface TrayPanelProps extends Omit<React.ComponentProps<"div">, "title"> {
  /** The item it belongs to: it shows while that item's pill is open. */
  value: string
  title: React.ReactNode
  /** Short detail on the right of the title, such as "2 of 5". */
  count?: React.ReactNode
  /** The close button's name. */
  closeLabel?: string
}

/** Computes clamped integer left offset and exact transform-origin x relative to that offset. */
export function computeTrayPanelPlacement(
  pillCenterX: number,
  rootWidth: number,
  panelWidth: number,
): { left: number; origin: number } {
  const idealLeft = Math.max(0, Math.min(rootWidth - panelWidth, pillCenterX - panelWidth / 2))
  const left = Math.round(idealLeft)
  return { left, origin: pillCenterX - left }
}

/**
 * The panel a pill opens, just above the tray's row: a title, a count, a
 * close button and whatever the item shows. It is centred over its pill and
 * kept inside the tray; it grows out of the pill and leaves faster than it
 * came. The panel's height is its content's, up to
 * what the content allows; a long body scrolls inside itself.
 */
function TrayPanel({
  value,
  title,
  count,
  closeLabel = "Close",
  className,
  children,
  ref: forwardedRef,
  ...props
}: TrayPanelProps) {
  const { open, setOpen, baseId, rootRef, stacked } = useTray("TrayPanel")
  const shown = open === value
  const inStack = stacked.has(value)
  const [leaving, setLeaving] = React.useState(false)
  const [wasShown, setWasShown] = React.useState(shown)
  const ref = React.useRef<HTMLDivElement>(null)
  const composed = useComposedRefs(ref, forwardedRef)
  const titleId = `${panelId(baseId, value)}-title`

  if (wasShown !== shown) {
    setWasShown(shown)
    setLeaving(!shown)
  }

  React.useLayoutEffect(() => {
    const panel = ref.current
    const root = rootRef.current
    const pill = root && anchorOf(root.ownerDocument, baseId, value)
    if (!panel || !root || !pill) return
    const place = () => {
      const pillBox = pill.getBoundingClientRect()
      const x =
        pillBox.left - root.getBoundingClientRect().left - root.clientLeft + pillBox.width / 2
      const { left, origin } = computeTrayPanelPlacement(x, root.clientWidth, panel.offsetWidth)
      panel.style.setProperty("--tray-panel-left", `${left}px`)
      panel.style.setProperty("--tray-panel-origin", `${origin}px`)
    }
    place()
    root.addEventListener("scroll", place, true)
    const view = root.ownerDocument.defaultView
    const fonts = root.ownerDocument.fonts
    fonts?.addEventListener?.("loadingdone", place)
    const watch = view?.ResizeObserver ? new view.ResizeObserver(place) : null
    watch?.observe(root)
    watch?.observe(pill)
    watch?.observe(panel)
    const moves = view?.MutationObserver ? new view.MutationObserver(place) : null
    moves?.observe(root, { childList: true, subtree: true, characterData: true })
    return () => {
      root.removeEventListener("scroll", place, true)
      fonts?.removeEventListener?.("loadingdone", place)
      watch?.disconnect()
      moves?.disconnect()
    }
  }, [shown, leaving, inStack, baseId, value, rootRef])

  useExitDone(ref, !shown && leaving, () => setLeaving(false), fadeTransition)

  if (!shown && !leaving) return null
  return (
    <div
      {...props}
      ref={composed}
      id={panelId(baseId, value)}
      role="dialog"
      aria-labelledby={titleId}
      data-slot="tray-panel"
      data-state={shown ? "open" : "closing"}
      inert={!shown}
      className={cn(
        "absolute bottom-full left-[var(--tray-panel-left,0px)] z-20 mb-2 flex max-h-[min(26rem,60vh)] w-[min(27.5rem,100%)] origin-[var(--tray-panel-origin,1.5rem)_100%] flex-col rounded-xl border border-hairline bg-popover text-popover-foreground shadow-xl transition-[opacity,scale] ease-(--nessa-motion-easing-standard)",
        shown
          ? "duration-(--nessa-motion-duration-normal) starting:scale-96 starting:opacity-0"
          : "pointer-events-none scale-98 opacity-0 duration-(--nessa-motion-duration-fast)",
        className,
      )}
    >
      <div className="flex items-center gap-2 px-3.5 pt-2.5 pb-1.5">
        <span id={titleId} className="min-w-0 truncate nessa-text-3 font-medium">
          {title}
        </span>
        {count !== undefined && count !== null && (
          <span className="ml-auto nessa-text-2 text-muted-foreground tabular-nums">{count}</span>
        )}
        <button
          type="button"
          aria-label={closeLabel}
          onClick={() => {
            setOpen(null)
            const document = rootRef.current?.ownerDocument
            if (document) anchorOf(document, baseId, value)?.focus()
          }}
          className={cn(
            "-mr-1.5 grid size-5.5 place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-3",
            (count === undefined || count === null) && "ml-auto",
          )}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <div data-slot="tray-panel-body" className="flex min-h-0 flex-col px-1.5 pb-2">
        {children}
      </div>
    </div>
  )
}

export {
  ComposerTray,
  ComposerTrayItems,
  ComposerTrayRow,
  ComposerTrayTrailing,
  TrayPanel,
  TrayPill,
}

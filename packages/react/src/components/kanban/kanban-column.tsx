"use client"

/** @responsibility Renders one kanban column and its registered card list — composed cards or a virtual window over a long ordered id list — including the drop indicator that marks where an in-flight card would land and the refusing state a column's accepts rule sets. */

import * as React from "react"
import { flushSync } from "react-dom"

import { cn } from "@/lib/utils"

import {
  KanbanColumnContext,
  KanbanVirtualCardContext,
  composeKanbanRefs,
  useKanban,
  type KanbanColumnContextValue,
  type KanbanColumnSource,
} from "./kanban-context"
import { kanbanVirtualRange, type KanbanColumnAccepts } from "./kanban-math"

/** Properties accepted by one kanban column. */
interface KanbanColumnProps extends React.ComponentProps<"div"> {
  /** The column's unique id within its board, referenced by moves. */
  columnId: string
}

/**
 * One column on a kanban board. Renders any content — typically a header
 * row followed by a `KanbanColumnList` holding the column's cards. Label it
 * with `aria-label`; announcements and the accessibility tree read it.
 *
 * @param props - The column id and native container properties.
 * @returns The column element providing column context.
 */
function KanbanColumn({
  columnId,
  className,
  style,
  ref,
  ...props
}: KanbanColumnProps) {
  const board = useKanban("KanbanColumn")
  const elementRef = React.useRef<HTMLDivElement>(null)
  const composedRef = React.useMemo(
    () => composeKanbanRefs(elementRef, ref),
    [ref],
  )
  const contextValue = React.useMemo<KanbanColumnContextValue>(
    () => ({ columnId }),
    [columnId],
  )

  React.useLayoutEffect(() => {
    const element = elementRef.current

    if (!element) {
      return
    }

    return board.registerColumnRoot(columnId, element)
  }, [board, columnId])

  // This column's own move, or the sideways slide it makes to open a slot
  // for another column. The snapshot collapses to a string so columns that
  // are not moving never re-render as a drag travels.
  const motion = React.useSyncExternalStore(
    board.columnDrag.subscribe,
    () => {
      const state = board.columnDrag.get()

      if (!state) {
        return null
      }

      if (state.columnId === columnId) {
        const box = `${state.origin.left - state.fixedOffset.x}:${
          state.origin.top - state.fixedOffset.y
        }:${state.origin.width}:${state.origin.height}`

        return state.mode === "pointer"
          ? `drag:${state.deltaX}:${state.deltaY}:${box}`
          : `lift:0:0:${box}`
      }

      return state.over?.shiftedColumnIds.has(columnId)
        ? `shift:${state.over.shift}`
        : null
    },
    () => null,
  )

  const [kind, ...values] = motion?.split(":") ?? []
  const numbers = values.map(Number)
  const isDragging = kind === "drag"
  const isLifted = kind === "lift"

  // At gesture start (and on settle) the shift exactly cancels the layout
  // change from the moved column leaving (or re-entering) the flow, both
  // landing in the same paint — easing the shift then would make the whole
  // board lurch on pickup, so net-zero poses apply instantly.
  const columnDragState = board.columnDrag.get()
  const shiftIsInstant =
    columnDragState === null ||
    (columnDragState.over !== null &&
      columnDragState.over.index === columnDragState.fromIndex &&
      columnDragState.deltaX === 0)

  return (
    <KanbanColumnContext.Provider value={contextValue}>
      <div
        role="group"
        {...props}
        ref={composedRef}
        data-slot="kanban-column"
        data-column-id={columnId}
        data-dragging={isDragging ? "true" : undefined}
        data-lifted={isLifted ? "true" : undefined}
        className={cn(
          "box-border flex flex-col",
          // A lifted column leaves the flow exactly as a dragged one does,
          // so the sibling math is identical for both input modes.
          "data-[dragging=true]:fixed data-[dragging=true]:z-50 data-[dragging=true]:cursor-grabbing data-[dragging=true]:shadow-xl",
          "data-[lifted=true]:fixed data-[lifted=true]:z-50 data-[lifted=true]:shadow-xl",
          "transition-transform [transition-duration:var(--nessa-kanban-motion-duration,var(--nessa-motion-duration-fast))] [transition-timing-function:var(--nessa-motion-easing-standard)] motion-reduce:transition-none",
          className,
        )}
        style={
          {
            ...style,
            ...(isDragging || isLifted
              ? {
                  left: numbers[2],
                  top: numbers[3],
                  width: numbers[4],
                  height: numbers[5],
                  "--nessa-kanban-motion-duration": "0s",
                  transform: `translate3d(${numbers[0]}px, ${numbers[1]}px, 0)`,
                }
              : null),
            ...(kind === "shift"
              ? { transform: `translate3d(${numbers[0]}px, 0, 0)` }
              : null),
            // Only the kit's own duration is zeroed — `transition: none`
            // would also kill the consumer's, on every idle render.
            ...(shiftIsInstant && !isDragging
              ? { "--nessa-kanban-motion-duration": "0s" }
              : null),
          } as React.CSSProperties
        }
      />
    </KanbanColumnContext.Provider>
  )
}

/** Properties accepted by the column drag handle. */
interface KanbanColumnHandleProps extends React.ComponentProps<"button"> {}

/**
 * The grip that moves a whole column. Place it in the column's header;
 * dragging it slides the column while its siblings part to show where it
 * will land, and releasing reports the new position through the board's
 * `onColumnMove`. It is keyboard-operable the same way cards are: Space or
 * Enter lifts the column, the left and right arrows walk it between
 * positions, Space drops it, and Escape cancels.
 *
 * @param props - Native button properties; children replace the default
 * grip glyph.
 * @returns The handle button element.
 */
function KanbanColumnHandle({
  className,
  children,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onKeyDown,
  onBlur,
  onClick,
  ...props
}: KanbanColumnHandleProps) {
  const board = useKanban("KanbanColumnHandle")
  const column = React.useContext(KanbanColumnContext)

  if (column === null) {
    throw new Error("KanbanColumnHandle must be used within a KanbanColumn.")
  }

  const { columnId } = column
  // A drag ends with a trailing click on this button; it belongs to the
  // gesture, not to whatever the consumer wired to the handle.
  const suppressClickRef = React.useRef(false)
  const pointerRef = React.useRef<{
    pointerId: number
    startClientX: number
    startClientY: number
    started: boolean
  } | null>(null)

  const isLifted = React.useSyncExternalStore(
    board.columnDrag.subscribe,
    () => {
      const state = board.columnDrag.get()

      return state?.columnId === columnId && state.mode === "keyboard"
    },
    () => false,
  )

  return (
    <button
      type="button"
      aria-label="Move column"
      aria-pressed={isLifted}
      {...props}
      data-slot="kanban-column-handle"
      className={cn(
        "box-border inline-flex cursor-grab appearance-none items-center justify-center rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground",
        "touch-none aria-pressed:cursor-grabbing",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className,
      )}
      onPointerDown={(event) => {
        onPointerDown?.(event)

        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          pointerRef.current
        ) {
          return
        }

        // Reaching for the pointer abandons a keyboard lift rather than
        // leaving it stranded — pressing the handle is a clear change of
        // intent, and the press then arms normally. A gesture a pointer
        // already owns keeps the board, so this press stays inert until it
        // settles. Without this the press arms, the begin is refused at
        // the threshold, and every retry is swallowed while still
        // delivering a click to the consumer.
        const inFlightColumn = board.columnDrag.get()
        const inFlightCard = board.drag.get()

        if (inFlightColumn !== null) {
          if (inFlightColumn.mode === "keyboard") {
            board.cancelColumnDrag()
          } else {
            return
          }
        } else if (inFlightCard !== null) {
          if (inFlightCard.mode === "keyboard") {
            board.cancelDrag()
          } else {
            return
          }
        }

        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // Synthetic pointer events (tests) have no capturable pointer id;
          // moving still works through the element's own move events.
        }

        suppressClickRef.current = false
        pointerRef.current = {
          pointerId: event.pointerId,
          startClientX: event.clientX,
          startClientY: event.clientY,
          started: false,
        }
      }}
      onPointerMove={(event) => {
        onPointerMove?.(event)

        const pointer = pointerRef.current

        if (!pointer || pointer.pointerId !== event.pointerId) {
          return
        }

        if (!pointer.started) {
          if (Math.abs(event.clientX - pointer.startClientX) < 3) {
            return
          }

          const root = event.currentTarget.closest<HTMLElement>(
            '[data-slot="kanban-column"]',
          )
          const rect = root?.getBoundingClientRect()

          if (
            !root ||
            !rect ||
            !board.beginColumnDrag(columnId, event.clientX, {
              left: rect.left,
              top: rect.top,
              width: root.offsetWidth,
              height: root.offsetHeight,
            })
          ) {
            pointerRef.current = null

            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId)
            }

            return
          }

          pointer.started = true
          suppressClickRef.current = true

          // Safari and Firefox do not focus a pressed button, and the
          // Escape-cancels-drag path needs the key to land here.
          event.currentTarget.focus({ preventScroll: true })

          // The begin commit renders the pure net-zero pose so sibling
          // shifts apply without easing; the float catches up next move.
          return
        }

        board.moveColumnDrag(
          columnId,
          pointer.startClientX,
          pointer.startClientY,
          event.clientX,
          event.clientY,
        )
      }}
      onPointerUp={(event) => {
        onPointerUp?.(event)

        const pointer = pointerRef.current

        if (!pointer || pointer.pointerId !== event.pointerId) {
          return
        }

        pointerRef.current = null

        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId)
        }

        if (pointer.started) {
          // The threshold-crossing move deliberately renders the net-zero
          // pickup pose without travelling, so a gesture whose whole
          // journey arrived in that one event would otherwise settle back
          // at its origin. The release position always has the final say;
          // both updates batch into this handler, so nothing paints in
          // between — exactly as a card drag settles.
          board.moveColumnDrag(
            columnId,
            pointer.startClientX,
            pointer.startClientY,
            event.clientX,
            event.clientY,
          )
          board.endColumnDrag(columnId)
        }
      }}
      onPointerCancel={(event) => {
        onPointerCancel?.(event)

        if (pointerRef.current?.pointerId !== event.pointerId) {
          return
        }

        const started = pointerRef.current.started

        pointerRef.current = null

        // Only this handle's own gesture is abandoned — a press that never
        // became a drag must not cancel someone else's.
        if (started && board.columnDrag.get()?.columnId === columnId) {
          board.cancelColumnDrag()
        }
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event)

        if (event.defaultPrevented) {
          return
        }

        // Escape abandons a pointer drag the same way it abandons a lift —
        // the press focused the handle, so the key lands here.
        if (pointerRef.current?.started && event.key === "Escape") {
          event.preventDefault()
          pointerRef.current = null

          if (board.columnDrag.get()?.columnId === columnId) {
            board.cancelColumnDrag()
          }

          return
        }

        if (event.key === " " || event.key === "Enter") {
          // Held keys still scroll nothing, but only the first press
          // acts: auto-repeat would otherwise toggle lift and drop tens
          // of times a second, flooding the live region.
          event.preventDefault()

          if (event.repeat) {
            return
          }

          if (isLifted) {
            board.dropColumnLift()
          } else {
            board.liftColumn(columnId)
          }

          return
        }

        if (!isLifted) {
          return
        }

        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault()
          board.moveColumnLift(event.key === "ArrowLeft" ? "left" : "right")
        } else if (event.key === "Escape") {
          event.preventDefault()
          board.cancelColumnDrag()
        }
      }}
      onClick={(event) => {
        // Only a pointer-trailing click (detail >= 1) can conclude a drag;
        // a keyboard activation arrives with detail 0 and must never be
        // eaten by suppression a click-less touch drag left armed.
        if (suppressClickRef.current && event.detail !== 0) {
          suppressClickRef.current = false
          event.preventDefault()
          event.stopPropagation()
          return
        }

        onClick?.(event)
      }}
      onBlur={(event) => {
        onBlur?.(event)

        // A lifted column whose focus walks away settles back where it
        // was, rather than leaving the board stuck mid-move.
        if (isLifted) {
          board.cancelColumnDrag()
        }
      }}
    >
      {children ?? (
        <svg aria-hidden="true" viewBox="0 0 10 10" className="size-3.5">
          <path
            d="M3 2.5h.01M3 5h.01M3 7.5h.01M7 2.5h.01M7 5h.01M7 7.5h.01"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )}
    </button>
  )
}

/** Fixed geometry for a virtual column list. */
interface KanbanColumnVirtualization {
  /**
   * Every card's height, in CSS pixels. Cards are drawn at exactly this
   * height, so their content must fit it. The list's own row gap (the
   * `gap-*` utility) still sets the space between cards.
   */
  itemHeight: number
  /**
   * Extra cards drawn above and below the view.
   * @defaultValue 5
   */
  overscan?: number
}

/** Properties every column list accepts. */
interface KanbanColumnListBaseProps
  extends Omit<React.ComponentProps<"div">, "children"> {
  /**
   * Whether this column takes cards dropped into it.
   *
   * `true` accepts. `false` closes the column: it is skipped when resolving
   * drop targets and when a keyboard move walks between columns — the way a
   * locked stage behaves — and a card dragged over it lands in the nearest
   * open column instead.
   *
   * A function is asked about each move while a card is over the column,
   * by pointer or keyboard, and answers `true` to accept, `false` to refuse,
   * or a string to refuse with that string as the reason. A refused column
   * is never the drop target: releasing over it returns the card, and a
   * keyboard move walks past it. The reason is announced once each time
   * the card enters the column, and the list carries `data-refusing` while
   * it refuses, for styling. The function is never asked about the card's
   * own column, which always takes its card back.
   * @defaultValue true
   */
  accepts?: KanbanColumnAccepts
}

/** A column list whose cards are composed as children. */
interface KanbanColumnListChildrenProps extends KanbanColumnListBaseProps {
  /** The column's `KanbanCard` elements. */
  children?: React.ReactNode
  virtualize?: undefined
  cardIds?: undefined
  renderCard?: undefined
}

/** A column list that draws only the cards in view. */
interface KanbanColumnListVirtualProps extends KanbanColumnListBaseProps {
  children?: undefined
  /**
   * Turns on windowing: only the cards in view plus `overscan` are drawn,
   * while the list keeps the scroll height of every card. Give the list a
   * bounded height (`h-*`, `max-h-*`, or a flex parent that limits it); it
   * scrolls itself.
   */
  virtualize: KanbanColumnVirtualization
  /**
   * Every card id in the column, in order. The board reads positions,
   * counts, and drop indexes from this list rather than from drawn cards.
   */
  cardIds: readonly string[]
  /**
   * Draws one card: return a `KanbanCard` whose `cardId` is the id given.
   * The list places it at its row, so do not position it yourself.
   */
  renderCard: (cardId: string, index: number) => React.ReactNode
}

/**
 * Properties accepted by a column's card list: either cards as children, or
 * — for very long columns — `virtualize` with the column's full ordered
 * `cardIds` and a `renderCard` function.
 */
type KanbanColumnListProps =
  | KanbanColumnListChildrenProps
  | KanbanColumnListVirtualProps

/**
 * The drop area of a column: the region cards live in, drags measure
 * against, and the drop indicator draws inside. The list keeps a minimum
 * height so an empty column still accepts drops.
 *
 * Cards are composed one of two ways. By default, pass the column's
 * `KanbanCard` elements as children; the board measures them. For columns
 * of thousands of cards, pass `virtualize={{ itemHeight }}` with the full
 * ordered `cardIds` and a `renderCard` function instead: the list then
 * draws only the cards in view, keeps the scroll height of all of them,
 * works out drop positions from the fixed row height and scroll offset,
 * and scrolls a keyboard move's target into view. A render function is
 * used rather than children because the list must choose which cards
 * exist at all; ids rather than items keep it as data-agnostic as the
 * rest of the board. The card being dragged and the focused card stay
 * drawn even when scrolled away, so a move or focus is never lost.
 *
 * @param props - The accepts rule, the cards (children, or the virtual
 * trio), and native container properties.
 * @returns The registered list element.
 * @throws RangeError when `virtualize` has a non-positive `itemHeight` or
 * a negative or fractional `overscan`.
 */
function KanbanColumnList(props: KanbanColumnListProps) {
  const {
    accepts = true,
    virtualize,
    cardIds,
    renderCard,
    className,
    children,
    ref,
    ...rest
  } = props
  const board = useKanban("KanbanColumnList")
  const column = React.useContext(KanbanColumnContext)

  if (column === null) {
    throw new Error("KanbanColumnList must be used within a KanbanColumn.")
  }

  if (
    virtualize &&
    (!Number.isFinite(virtualize.itemHeight) ||
      virtualize.itemHeight <= 0 ||
      (virtualize.overscan !== undefined &&
        (!Number.isInteger(virtualize.overscan) || virtualize.overscan < 0)))
  ) {
    throw new RangeError(
      "KanbanColumnList virtualize needs a positive itemHeight and a nonnegative whole overscan.",
    )
  }

  const { columnId } = column
  const elementRef = React.useRef<HTMLDivElement>(null)
  const sizerRef = React.useRef<HTMLDivElement>(null)
  const composedRef = React.useMemo(
    () => composeKanbanRefs(elementRef, ref),
    [ref],
  )

  // The board reads these through the source below, so the list registers
  // once and never has to re-register as they change mid-drag.
  const liveRef = React.useRef({ accepts, virtualize, cardIds })
  liveRef.current = { accepts, virtualize, cardIds }
  const isVirtual = virtualize !== undefined

  const [source] = React.useState<KanbanColumnSource>(() => ({
    accepts: () => liveRef.current.accepts,
    virtual: () => {
      const live = liveRef.current

      return live.virtualize && live.cardIds
        ? {
            cardIds: live.cardIds,
            itemHeight: live.virtualize.itemHeight,
            origin: sizerRef.current?.offsetTop ?? 0,
          }
        : null
    },
    reveal: (top, height) => {
      const element = elementRef.current

      if (!element || !liveRef.current.virtualize) {
        return
      }

      if (top < element.scrollTop) {
        element.scrollTop = top
      } else if (top + height > element.scrollTop + element.clientHeight) {
        element.scrollTop = top + height - element.clientHeight
      }
    },
  }))

  // A plain boolean re-registers when it changes, exactly as it always
  // has; a function is read live and never re-registers.
  const acceptsKey = typeof accepts === "function" ? "rule" : accepts

  React.useLayoutEffect(() => {
    const element = elementRef.current

    if (!element) {
      return
    }

    return board.registerColumn(columnId, element, source)
  }, [acceptsKey, board, columnId, source, isVirtual])

  // A virtual list's cards can reorder without any card mounting, so the
  // board is told directly when the order changes.
  React.useLayoutEffect(() => {
    if (cardIds) {
      board.refreshColumn(columnId)
    }
  }, [board, cardIds, columnId])

  // The snapshot collapses to this column's opened slot (or null), so
  // drags over other columns never re-render this list. The two numbers
  // are packed into one string so the snapshot stays reference-stable
  // between identical reads.
  const slot = React.useSyncExternalStore(
    board.drag.subscribe,
    () => {
      const state = board.drag.get()

      return state?.over && state.over.columnId === columnId
        ? `${state.over.gapTop}:${state.over.gapHeight}:${state.over.spacing}`
        : null
    },
    () => null,
  )
  const [gapTop, gapHeight, gapSpacing] = slot
    ? slot.split(":").map(Number)
    : [null, null, null]

  const isRefusing = React.useSyncExternalStore(
    board.drag.subscribe,
    () => board.drag.get()?.refusing?.columnId === columnId,
    () => false,
  )

  return (
    <div
      role="list"
      {...rest}
      ref={composedRef}
      data-slot="kanban-column-list"
      data-accepts={accepts === false ? "false" : undefined}
      data-refusing={isRefusing ? "true" : undefined}
      data-drop-target={gapTop !== null ? "true" : undefined}
      data-virtual={isVirtual ? "true" : undefined}
      // The drop-gap class joins after the consumer's className, and only
      // while a gap is reserved, so a consumer padding utility can neither
      // merge it away nor linger under an unset custom property.
      className={cn(
        "relative box-border flex min-h-10 flex-col gap-2",
        isVirtual && "overflow-y-auto",
        className,
        gapHeight !== null && "pb-(--kanban-drop-gap)",
      )}
      // The cards part with transforms, which open the slot without
      // growing the list. Reserving the slot's height as padding lets the
      // column stretch to its dropped size — and padding, unlike a real
      // element, leaves every card's measured offset untouched, so the
      // insertion index can never chase its own preview.
      style={
        gapHeight !== null
          ? ({ ...rest.style, "--kanban-drop-gap": `${gapHeight}px` } as React.CSSProperties)
          : rest.style
      }
    >
      {virtualize && cardIds && renderCard ? (
        <KanbanVirtualCards
          columnId={columnId}
          sizerRef={sizerRef}
          itemHeight={virtualize.itemHeight}
          overscan={virtualize.overscan ?? 5}
          cardIds={cardIds}
          renderCard={renderCard}
        />
      ) : (
        children
      )}
      {gapTop !== null && gapHeight !== null ? (
        // The cards have parted to leave exactly this space; the outline
        // fills it so the drop reads as a preview of the resting place.
        <span
          aria-hidden="true"
          data-slot="kanban-drop-indicator"
          className="pointer-events-none absolute inset-x-0 rounded-xl border-2 border-dashed border-ring/50 bg-ring/5"
          // The column's own measured gap is subtracted, not a literal:
          // the slot is card + spacing, and the outline previews the card.
          style={{
            top: gapTop,
            height: Math.max(gapHeight - (gapSpacing ?? 0), 0),
          }}
        />
      ) : null}
    </div>
  )
}

/** Properties of a virtual list's card area. */
interface KanbanVirtualCardsProps {
  columnId: string
  /** The card area; its parent is the scrolling list. */
  sizerRef: React.RefObject<HTMLDivElement | null>
  itemHeight: number
  overscan: number
  cardIds: readonly string[]
  renderCard: (cardId: string, index: number) => React.ReactNode
}

/**
 * Draws a virtual list's window of cards inside a box as tall as the whole
 * column, following the list's scroll position and size.
 *
 * @param props - The list it lives in, its geometry, and the cards.
 * @returns The sized card area.
 */
function KanbanVirtualCards({
  columnId,
  sizerRef,
  itemHeight,
  overscan,
  cardIds,
  renderCard,
}: KanbanVirtualCardsProps) {
  const board = useKanban("KanbanColumnList")
  const [view, setView] = React.useState({
    scrollTop: 0,
    height: 0,
    spacing: 0,
    origin: 0,
  })
  const [focusedCardId, setFocusedCardId] = React.useState<string | null>(null)

  // Scroll offset, view height, the list's own row gap, and where the
  // card area starts are all read from the list, so the window and the
  // board's geometry always agree. The list is found through the card
  // area: this effect runs before the list's own ref is attached.
  React.useLayoutEffect(() => {
    const list = sizerRef.current?.parentElement

    if (!list) {
      return
    }

    const read = () => {
      const next = {
        scrollTop: list.scrollTop,
        height: list.clientHeight,
        spacing: parseFloat(getComputedStyle(list).rowGap) || 0,
        origin: sizerRef.current?.offsetTop ?? 0,
      }

      setView((current) =>
        current.scrollTop === next.scrollTop &&
        current.height === next.height &&
        current.spacing === next.spacing &&
        current.origin === next.origin
          ? current
          : next,
      )
    }

    // A continuous scroll update can be deferred past the browser's paint,
    // showing an empty strip; committing inside the event keeps the window
    // drawn under the view.
    const onScroll = () => flushSync(read)
    const observer = new ResizeObserver(read)

    read()
    list.addEventListener("scroll", onScroll, { passive: true })
    observer.observe(list)

    return () => {
      list.removeEventListener("scroll", onScroll)
      observer.disconnect()
    }
  }, [sizerRef])

  // Focus is tracked so the focused card stays drawn when scrolled away;
  // unmounting it would drop focus to the page.
  React.useLayoutEffect(() => {
    const list = sizerRef.current?.parentElement

    if (!list) {
      return
    }

    const onFocusIn = (event: FocusEvent) => {
      const card = (event.target as Element).closest<HTMLElement>(
        '[data-slot="kanban-card"]',
      )

      setFocusedCardId(card?.dataset.cardId ?? null)
    }
    const onFocusOut = (event: FocusEvent) => {
      if (!list.contains(event.relatedTarget as Node | null)) {
        setFocusedCardId(null)
      }
    }

    list.addEventListener("focusin", onFocusIn)
    list.addEventListener("focusout", onFocusOut)

    return () => {
      list.removeEventListener("focusin", onFocusIn)
      list.removeEventListener("focusout", onFocusOut)
    }
  }, [sizerRef])

  // The card being dragged out of this column leaves its flow, exactly as
  // a measured card does, so the rest close up around it — and it stays
  // drawn wherever the list scrolls, or the drag would end with it.
  const draggedCardId = React.useSyncExternalStore(
    board.drag.subscribe,
    () => {
      const state = board.drag.get()

      return state?.fromColumn === columnId ? state.cardId : null
    },
    () => null,
  )

  const laidOut = React.useMemo(
    () =>
      draggedCardId === null
        ? cardIds
        : cardIds.filter((cardId) => cardId !== draggedCardId),
    [cardIds, draggedCardId],
  )
  const pitch = itemHeight + view.spacing
  const { start, end } = kanbanVirtualRange(
    view.scrollTop - view.origin,
    view.height,
    pitch,
    laidOut.length,
    overscan,
  )
  // A laid-out row's place in the whole column: rows at or past the
  // dragged card's own index sit one further down in `cardIds`.
  const draggedIndex =
    draggedCardId === null ? -1 : cardIds.indexOf(draggedCardId)
  const drawn = new Set<string>()
  const rows: { cardId: string; slot: number; index: number }[] = []

  for (let slot = start; slot < end; slot += 1) {
    drawn.add(laidOut[slot])
    rows.push({
      cardId: laidOut[slot],
      slot,
      index: draggedIndex !== -1 && slot >= draggedIndex ? slot + 1 : slot,
    })
  }

  for (const kept of [draggedCardId, focusedCardId]) {
    if (kept === null || drawn.has(kept)) {
      continue
    }

    const index = cardIds.indexOf(kept)

    if (index === -1) {
      continue
    }

    drawn.add(kept)
    // The dragged card floats free of the flow; a kept focused card sits
    // at its own row.
    rows.push({
      cardId: kept,
      slot: kept === draggedCardId ? index : laidOut.indexOf(kept),
      index,
    })
  }

  // Document order follows position, so focus order and the board's
  // keyboard walk read the cards top to bottom. The lifted card keeps its
  // place before the card that now shares its slot: lifting must not move
  // its node, since a moved node loses focus and a lost focus drops the lift.
  rows.sort(
    (a, b) =>
      a.slot - b.slot ||
      Number(b.cardId === draggedCardId) - Number(a.cardId === draggedCardId),
  )

  const total = laidOut.length > 0 ? laidOut.length * pitch - view.spacing : 0

  return (
    <div
      ref={sizerRef}
      data-slot="kanban-virtual-cards"
      className="relative shrink-0"
      style={{ height: total }}
    >
      {rows.map(({ cardId, slot, index }) => (
        <KanbanVirtualCardContext.Provider
          key={cardId}
          value={{
            top: slot * pitch,
            height: itemHeight,
            position: index + 1,
            count: cardIds.length,
          }}
        >
          {renderCard(cardId, index)}
        </KanbanVirtualCardContext.Provider>
      ))}
    </div>
  )
}

export {
  KanbanColumn,
  KanbanColumnHandle,
  KanbanColumnList,
  type KanbanColumnHandleProps,
  type KanbanColumnListProps,
  type KanbanColumnProps,
  type KanbanColumnVirtualization,
}

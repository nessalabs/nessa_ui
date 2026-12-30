"use client"

import * as React from "react"
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react"

import { observeSize } from "@/lib/size-observer"
import { VirtualList, type VirtualListSemantics } from "../virtual-list"
import { cn } from "@/lib/utils"

/**
 * The scroll chrome a Nessa scroll region wears: a thin, track-less bar with
 * a rounded hairline thumb that strengthens on hover, rather than the
 * platform default. Applied to the table's scroll port; exported so a host
 * building its own scrolling surface can match it.
 */
const tableScrollbarClassName =
  "[scrollbar-width:thin] [scrollbar-color:var(--color-border)_transparent] [&::-webkit-scrollbar]:size-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-corner]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-thumb]:bg-clip-padding [&::-webkit-scrollbar-thumb]:border-2 [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb:hover]:bg-muted-foreground"

/**
 * The ring a table's focused scroll port shows, drawn by a later sibling over
 * the port so that the port's opaque positioned children (pinned header
 * cells, virtual rows) cannot paint over it. Shared by `Table` and
 * `VirtualTable`; the port carries `peer`.
 */
const tableFocusRingClassName =
  "pointer-events-none absolute inset-0 z-20 hidden outline-2 [outline-style:solid] -outline-offset-2 outline-ring peer-focus-visible:block"

/** A row's rule, hover wash and selected wash, shared by `TableRow` and `VirtualTable` rows. */
const tableRowClassName =
  "border-b border-hairline transition-colors [transition-duration:var(--nessa-motion-duration-fast)] [transition-timing-function:var(--nessa-motion-easing-standard)] hover:bg-muted/50 data-[state=selected]:bg-muted motion-reduce:transition-none"

/** A column header's type and inset, shared by `TableHead` and `VirtualTable` headers. */
const tableHeadClassName =
  "h-9 whitespace-nowrap px-3 text-left align-middle nessa-text-1 font-semibold text-muted-foreground"

/** A cell's one-line inset, shared by `TableCell` and `VirtualTable` cells. */
const tableCellInsetClassName = "whitespace-nowrap px-3"

/**
 * The flat bordered panel a data table sits on: hairline border, card
 * surface, clipped corners, no elevation. Stack a `Table` and, optionally,
 * a `TablePagination` inside it; toolbars belong outside, above the shell.
 */
function TableShell({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="table-shell"
      className={cn(
        "flex box-border w-full min-w-0 flex-col overflow-hidden rounded-xl border border-hairline bg-card font-sans text-card-foreground",
        className,
      )}
      {...props}
    />
  )
}

export interface TableProps extends React.ComponentProps<"table"> {
  /**
   * Extends the scroll container that wraps the table — the node to cap
   * with `max-h-*` for a scrolling body, since the table itself is not the
   * scroll port. Pair a sticky `TableHeader` with `scroll-pt-9` here, or
   * focusing a row control just above the fold scrolls it under the pinned
   * header. Leave the container's top padding at zero: a sticky inset
   * resolves against the padding box.
   */
  containerClassName?: string
  /**
   * Names the scroll container for assistive tech. Applied only while the
   * table overflows and the container is therefore focusable; without it the
   * region is still roled but stays unnamed, which keeps a page of tables
   * from becoming a set of identically-named landmarks. Supply it whenever
   * the table can overflow.
   */
  containerLabel?: string
  /**
   * Fades the side of the scroll container that has columns scrolled past
   * it, so a table that scrolls says so even where the platform's overlay
   * scrollbar shows nothing until it is used. While columns are hidden the
   * container carries `data-hidden-left` and `data-hidden-right`, by
   * physical side in either writing direction.
   */
  edgeFade?: boolean
}

/** The fade for each combination of hidden sides, keyed `left-right`. */
const edgeFadeClassName = {
  "true-true":
    "[mask-image:linear-gradient(to_right,transparent,black_2.5rem,black_calc(100%-2.5rem),transparent)]",
  "true-false": "[mask-image:linear-gradient(to_right,transparent,black_2.5rem)]",
  "false-true": "[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]",
  "false-false": undefined,
} as const

/** Computes physical left/right overflow fade visibility from cached text direction. */
export function computeTableEdgeFade(
  scrollWidth: number,
  clientWidth: number,
  scrollLeft: number,
  isRtl: boolean,
): { left: boolean; right: boolean } {
  // Physical sides, as the fade draws them. Right to left, scrollLeft
  // runs from 0 at the right edge down to minus the overflow.
  const overflow = scrollWidth - clientWidth
  const fromLeft = isRtl ? overflow + scrollLeft : scrollLeft
  return {
    left: fromLeft > 1,
    right: overflow - fromLeft > 1,
  }
}

/**
 * The table element inside a scroll container. Establishes the table's
 * compact type scale; renders standalone as a plain table, or inside a
 * `TableShell` for the full panel chrome.
 *
 * Cells default to `whitespace-nowrap`, so wide tables scroll rather than
 * wrap. While the table actually overflows — on either axis, including a
 * height capped through `containerClassName` — the container becomes
 * keyboard focusable so the off-screen rows and columns stay reachable
 * without a pointer, and draws an inset focus outline the shell's clipped
 * corners cannot swallow.
 */
function Table({
  className,
  containerClassName,
  containerLabel,
  edgeFade = false,
  ...props
}: TableProps) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const [overflows, setOverflows] = React.useState(false)
  const [hidden, setHidden] = React.useState({ left: false, right: false })

  // Only an overflowing region needs a tab stop; adding one to every table
  // would put a focus stop on nothing.
  React.useEffect(() => {
    const element = containerRef.current
    if (!element) return
    // Both axes: a host that caps the height with `containerClassName`
    // scrolls vertically even when every column fits, and that region needs
    // the same keyboard reachability.
    let isRtl = false
    const updateFade = () => {
      if (!edgeFade) return
      const next = computeTableEdgeFade(
        element.scrollWidth,
        element.clientWidth,
        element.scrollLeft,
        isRtl,
      )
      setHidden((current) =>
        current.left === next.left && current.right === next.right ? current : next,
      )
    }
    const refreshDirection = () => {
      if (!edgeFade) return
      isRtl = getComputedStyle(element).direction === "rtl"
      updateFade()
    }
    const measure = () => {
      setOverflows(
        element.scrollWidth > element.clientWidth + 1 ||
          element.scrollHeight > element.clientHeight + 1,
      )
      refreshDirection()
    }
    // Measured once first, so the initial layout is handled before any
    // report arrives. Rows arriving, a cell's text wrapping and a web font
    // landing all change the overflow, and the table can grow inside a
    // container that holds its size, so the table's box is followed too.
    measure()
    // Scrolling changes only which side is hidden, so only a fading table
    // follows it.
    let ancestorDirectionObserver: MutationObserver | null = null
    if (edgeFade) {
      element.addEventListener("scroll", updateFade, { passive: true })
      const view = element.ownerDocument.defaultView
      if (view?.MutationObserver) {
        ancestorDirectionObserver = new view.MutationObserver(refreshDirection)
        for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
          ancestorDirectionObserver.observe(ancestor, {
            attributes: true,
            attributeFilter: ["dir", "style", "class"],
          })
        }
      }
    }
    const stopObserving = observeSize(element, measure, {
      boxes: (container) => [container.firstElementChild],
    })
    return () => {
      element.removeEventListener("scroll", updateFade)
      ancestorDirectionObserver?.disconnect()
      stopObserving()
    }
  }, [edgeFade])

  return (
    <div
      data-slot="table-scroll-frame"
      // The flex column with min-h-0 on frame and container gives the scroll
      // container a real height path: when an ancestor (a TableShell inside a
      // height-capped host, say) constrains the frame, the container shrinks
      // with it and scrolls, instead of percentage caps resolving against an
      // auto-height frame and silently clipping. Auto-height usages lay out
      // exactly as before.
      className="relative flex min-h-0 w-full min-w-0 flex-col"
    >
      <div
        ref={containerRef}
        data-slot="table-container"
        // `region` — not `group` — is the role axe accepts on a focusable
        // scroll container. The name is only applied when the host supplies
        // one: an unnamed region is not a landmark, which keeps every table
        // on a page from becoming an identically-named landmark.
        role={overflows ? "region" : undefined}
        aria-label={overflows ? containerLabel : undefined}
        // Stays programmatically focusable when the overflow goes away, so a
        // container that is focused when the table shrinks keeps its focus
        // instead of dropping it to the document body. The cost is that a
        // pointer click on cell text focuses the container rather than the
        // body; `:focus-visible` does not match that, so nothing is drawn.
        tabIndex={overflows ? 0 : -1}
        data-hidden-left={(edgeFade && hidden.left) || undefined}
        data-hidden-right={(edgeFade && hidden.right) || undefined}
        className={cn(
          // `overflow-y` is deliberately left unset: CSS coerces it to `auto`
          // beside `overflow-x-auto`, which is what lets a host cap the
          // height through `containerClassName` and get a scrolling body.
          // Setting it explicitly to `visible` or `hidden` would clip rows.
          "peer min-h-0 w-full min-w-0 overflow-x-auto outline-none focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          tableScrollbarClassName,
          edgeFade && edgeFadeClassName[`${hidden.left}-${hidden.right}`],
          containerClassName,
        )}
      >
        <table
          data-slot="table"
          className={cn("w-full caption-bottom font-sans nessa-text-2", className)}
          {...props}
        />
      </div>
      {/* A sticky header cell is an opaque positioned descendant, so it
          paints over the container's own outline and erases the ring's top
          and side segments. This overlay is a later sibling at a higher
          layer, so it draws the same ring above the pinned cells; the two
          share a box and coincide as one. */}
      <div
        aria-hidden="true"
        data-slot="table-focus-ring"
        className={tableFocusRingClassName}
      />
    </div>
  )
}

export interface TableHeaderProps extends React.ComponentProps<"thead"> {
  /**
   * Pins the header cells to the top of the scroll container while the body
   * scrolls beneath them — for a table whose height is capped through
   * `Table`'s `containerClassName`.
   *
   * The cells take the card surface so rows cannot show through, and draw
   * their own bottom rule as a shadow: tables collapse their borders, so a
   * sticky cell's border belongs to the collapsed grid and scrolls away with
   * the rows. (MUI instead switches the table to `border-collapse: separate`;
   * that is not open to us, because the separated model ignores borders on
   * `tr` and every row rule in this kit lives there.)
   *
   * The vertical scrollbar belongs to the scroll port, so it runs alongside
   * the pinned header too. That is the same behaviour as MUI's `stickyHeader`
   * and every shadcn sticky-table recipe: the alternative — a separate header
   * table above a scrolling body — severs the programmatic link between each
   * `columnheader` and its cells, and buys a permanent column-width
   * synchronisation problem. The seam is cosmetic and, on platforms with
   * overlay scrollbars, usually invisible.
   *
   * Assumes a single header row — every cell pins at the same offset, so a
   * two-tier grouped header would stack both rows on top of each other — and
   * a scroll container with no top padding, since a sticky inset resolves
   * against the padding box and rows would scroll through the gap above.
   *
   * The surface only applies to cells that set none of their own, so a
   * `TableHead` with a `bg-*` class keeps it. To restyle every cell, pass the
   * same descendant form here: `className="[&_th]:bg-popover"` — a bare
   * `bg-*` would land on the `thead` and the opaque cells would cover it.
   */
  sticky?: boolean
}

/**
 * The column-header row group of a `Table`, optionally pinned to the top of
 * a capped-height scroll container.
 */
function TableHeader({ className, sticky = false, ...props }: TableHeaderProps) {
  return (
    <thead
      data-slot="table-header"
      // Styling and test hook for hosts that need to target the pinned state.
      data-sticky={sticky || undefined}
      className={cn(
        sticky &&
          "[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th:not([class*='bg-'])]:bg-card [&_th]:shadow-[inset_0_-1px_0_var(--color-border)]",
        className,
      )}
      {...props}
    />
  )
}

/**
 * The data row group of a `Table`. Drops the final row's rule so the shell
 * border closes the panel.
 */
function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

/** A summary row group rendered on the muted wash beneath the data rows. */
function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t border-hairline bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className,
      )}
      {...props}
    />
  )
}

/**
 * One table row: a hairline rule above its successor, a muted hover wash,
 * and a stronger wash while `data-state="selected"`.
 */
function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        tableRowClassName,
        className,
      )}
      {...props}
    />
  )
}

/**
 * A column-header cell: small semibold muted type in sentence case. When the
 * column is sorted, set `aria-sort` here and render a `TableSortButton` as
 * the cell content.
 */
function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        tableHeadClassName,
        className,
      )}
      {...props}
    />
  )
}

/** One data cell. Numeric or temporal cells add `font-mono` themselves. */
function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(tableCellInsetClassName, "py-2.5 align-middle", className)}
      {...props}
    />
  )
}

/** The table's caption, rendered under the rows in muted type. */
function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("my-3 px-3 nessa-text-2 text-muted-foreground", className)}
      {...props}
    />
  )
}

export interface TableEmptyProps extends React.ComponentProps<"td"> {
  /**
   * Columns the empty state spans. Must equal the number of headers the
   * table currently renders — with toggleable columns, derive it from the
   * visible set rather than hardcoding, or table navigation reports a
   * column count that does not match the header row.
   */
  colSpan: number
}

/**
 * The row a table shows instead of data: a full-width, vertically centered
 * region for an icon, title, and hint. Renders as a single row spanning
 * `colSpan` columns.
 *
 * Deliberately not a live region: it mounts with its content already in
 * place, which several screen readers skip, and it would double up with the
 * host's result summary. Keep one status region — that summary, whether it
 * is `TablePagination`'s or the host's own — for "what the filter did".
 */
function TableEmpty({ colSpan, className, children, ...props }: TableEmptyProps) {
  return (
    <tr data-slot="table-empty">
      <td
        colSpan={colSpan}
        className={cn("h-45 px-6 text-center align-middle", className)}
        {...props}
      >
        <div className="inline-flex flex-col items-center gap-1 whitespace-normal text-muted-foreground">
          {children}
        </div>
      </td>
    </tr>
  )
}

/** A column's sort direction, matching the `aria-sort` token set. */
export type TableSortDirection = "ascending" | "descending"

export interface TableSortButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /**
   * The column's current sort direction; omit while unsorted. Mirror the
   * value onto the surrounding `TableHead`'s `aria-sort`.
   */
  direction?: TableSortDirection
}

/**
 * The clickable label of a sortable column header. Shows the sort direction
 * beside the label, or a neutral both-ways glyph while the column is
 * unsorted, and toggles on click — the host owns the cycle, so it can flip
 * between the two directions or add an unsorted step of its own.
 *
 * Column visibility belongs in the toolbar's `TableViewOptions`, not here:
 * a per-header menu for two mutually exclusive directions is more chrome
 * than a toggle needs.
 */
function TableSortButton({
  direction,
  className,
  children,
  ...props
}: TableSortButtonProps) {
  const DirectionIcon =
    direction === "ascending"
      ? ArrowUp
      : direction === "descending"
        ? ArrowDown
        : ChevronsUpDown
  return (
    <button
      type="button"
      data-slot="table-sort-button"
      data-direction={direction}
      className={cn(
        "-mx-1.5 inline-flex cursor-pointer appearance-none items-center gap-1 rounded-md border-0 bg-transparent px-1.5 py-1 font-sans nessa-text-1 font-semibold text-muted-foreground outline-none transition-colors [transition-duration:var(--nessa-motion-duration-fast)] [transition-timing-function:var(--nessa-motion-easing-standard)] hover:bg-accent hover:text-accent-foreground focus-visible:[outline-style:solid] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
        className,
      )}
      {...props}
    >
      {children}
      {/* The unsorted glyph is the only cue that a plain-looking header is
          sortable, so it stays at full strength for the 3:1 non-text
          contrast floor. */}
      <DirectionIcon aria-hidden="true" className="size-3 shrink-0" />
    </button>
  )
}


/** One column of a `VirtualTable`. */
export interface VirtualTableColumn {
  /** Stable key, passed back to `cell`. */
  key: string
  /** What the column header shows. A text header is also read before each of its cells. */
  header: React.ReactNode
  /** Narrowest the column gets, as a CSS length. Defaults to the table's `minColumnWidth`. */
  minWidth?: string
  /** Its share of the width above the minimums. Defaults to 1. */
  grow?: number
  /** Extends every cell of the column, its header included — `font-mono` or `text-right` for numbers. */
  className?: string
}

/** Properties accepted by the VirtualTable. */
export interface VirtualTableProps<T>
  extends Omit<React.ComponentProps<"div">, "children"> {
  columns: readonly VirtualTableColumn[]
  rows: readonly T[]
  getKey: (row: T, index: number) => React.Key
  /** What one cell shows. Keep it to one line: every row is `rowHeight` tall. */
  cell: (row: T, column: VirtualTableColumn, index: number) => React.ReactNode
  /** Row height in CSS pixels. Defaults to 40, the height of a `TableRow`. */
  rowHeight?: number
  /** Height of the rows' scroll port in CSS pixels. Defaults to 400. */
  height?: number
  /**
   * Narrowest a column gets when it names no `minWidth`, as a CSS length.
   * Columns share the width above their minimums by `grow`; past their sum
   * the table scrolls sideways, header and rows together. Defaults to `8rem`.
   */
  minColumnWidth?: string
  /** Names the table for assistive technology. */
  label?: string
}

/**
 * A table for row counts a `Table` cannot draw at once: only the rows in view
 * are in the page, through `VirtualList`. Its header, rows and cells wear the
 * same classes as `TableHead`, `TableRow` and `TableCell`, so one set of rows
 * reads the same at fifty rows or a million. Every row has one fixed height,
 * so cells hold one line each. It is announced as a table: headers are column
 * headers, whatever they hold, and each row gives its place among all rows.
 */
const virtualTableRows: VirtualListSemantics = {
  container: "rowgroup",
  item: "row",
  itemAttributes: (index) => ({ "aria-rowindex": index + 2 }),
}

function VirtualTable<T>({
  columns,
  rows,
  getKey,
  cell,
  rowHeight = 40,
  height = 400,
  minColumnWidth = "8rem",
  label,
  className,
  style,
  ...props
}: VirtualTableProps<T>) {
  const widths = columns.map((column) => column.minWidth ?? minColumnWidth)
  const template = columns
    .map((column, index) => `minmax(${widths[index]}, ${column.grow ?? 1}fr)`)
    .join(" ")
  const body = React.useRef<HTMLElement>(null)
  const [gutter, setGutter] = React.useState(0)
  React.useLayoutEffect(() => {
    const element = body.current
    if (!element) return
    const measure = () => setGutter(element.offsetWidth - element.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <div
      data-slot="virtual-table"
      role="table"
      aria-label={label}
      aria-rowcount={rows.length + 1}
      className={cn(
        "w-full min-w-0 overflow-x-auto font-sans nessa-text-2",
        tableScrollbarClassName,
        className,
      )}
      style={
        {
          "--virtual-table-columns": template,
          "--virtual-table-width": `calc(${widths.join(" + ")} + ${gutter}px)`,
          ...style,
        } as React.CSSProperties
      }
      {...props}
    >
      <div className="w-[max(100%,var(--virtual-table-width))]">
        <div
          data-slot="virtual-table-header"
          role="row"
          aria-rowindex={1}
          className={cn(
            "grid grid-cols-(--virtual-table-columns) items-center overflow-hidden border-b border-hairline [scrollbar-gutter:stable]",
            tableScrollbarClassName,
          )}
        >
          {columns.map((column) => (
            <div
              key={column.key}
              role="columnheader"
              data-slot="virtual-table-head"
              className={cn(tableHeadClassName, "content-center truncate", column.className)}
            >
              {column.header}
            </div>
          ))}
        </div>
        <div className="relative">
          <VirtualList
            ref={body}
            items={rows}
            getKey={getKey}
            rowHeight={rowHeight}
            height={height}
            itemAsChild
            semantics={virtualTableRows}
            className={cn(
              "peer overflow-x-hidden outline-none [scrollbar-gutter:stable]",
              tableScrollbarClassName,
            )}
          >
            {(row, index) => (
              <div
                data-slot="virtual-table-row"
                className={cn(
                  tableRowClassName,
                  "grid grid-cols-(--virtual-table-columns) items-center",
                )}
              >
                {columns.map((column) => (
                  <div
                    key={column.key}
                    role="cell"
                    data-slot="virtual-table-cell"
                    className={cn(tableCellInsetClassName, "truncate", column.className)}
                  >
                    {cell(row, column, index)}
                  </div>
                ))}
              </div>
            )}
          </VirtualList>
          <div
            aria-hidden="true"
            data-slot="virtual-table-focus-ring"
            className={tableFocusRingClassName}
          />
        </div>
      </div>
    </div>
  )
}

export {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableEmpty,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  TableShell,
  TableSortButton,
  VirtualTable,
  tableScrollbarClassName,
}

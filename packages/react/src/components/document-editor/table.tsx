"use client"

import * as React from "react"
import { ArrowDownToLine, ArrowUpToLine, GripHorizontal, GripVertical, PanelLeft, PanelRight, Plus, Trash2 } from "lucide-react"
import { TableCellHeaderPlugin, TableCellPlugin, TablePlugin, TableRowPlugin, useTableSelectionDom } from "@platejs/table/react"
import { PlateElement, useEditorReadOnly, type AnyPlatePlugin, type PlateEditor, type PlateElementProps } from "platejs/react"
import type { Descendant, TElement } from "platejs"

export type DocumentTableAction = { label: string; onSelect: () => void }

/** Supplies application-owned actions for the currently opened table menu. */
export const DocumentTableActions = React.createContext<((text: string) => readonly DocumentTableAction[]) | undefined>(undefined)

type Axis = "row" | "column"
type Direction = "before" | "after" | "delete"
type TableNode = TElement & { children: (TElement & { children: TElement[] })[]; colSizes?: number[] }
type Grid = { firstRow: number; lastRow: number; firstColumn: number; lastColumn: number }
type Menu = { grid: Grid; x: number; y: number }
type Drag = { axis: Axis; source: number; destination: number; line: number; label?: string; x: number; y: number }

/** Tests whether a Slate location belongs to a node path. */
const samePath = (path: number[], ancestor: number[]) => ancestor.every((part, index) => path[index] === part)

/** Returns the zero-based column index of a connected table cell, or undefined once it has been removed from the DOM. */
export function activeCellIndex(cell: Pick<HTMLTableCellElement, "isConnected" | "cellIndex"> | undefined): number | undefined {
  return cell && cell.isConnected && cell.cellIndex >= 0 ? cell.cellIndex : undefined
}

/** Returns the zero-based row index of a connected table cell's row, or undefined once it has been removed from the DOM. */
export function activeRowIndex(
  cell: { readonly isConnected: boolean; readonly parentElement: (HTMLElement | { readonly rowIndex?: number }) | null } | undefined,
): number | undefined {
  const parent = cell?.isConnected ? cell.parentElement : null
  const rowIndex = parent && "rowIndex" in parent ? parent.rowIndex : undefined
  return typeof rowIndex === "number" && rowIndex >= 0 ? rowIndex : undefined
}

/** Returns the cell rectangle in this table, falling back to the invoked cell. */
function bounds(editor: PlateEditor, path: number[], cell: HTMLTableCellElement): Grid {
  const row = (cell.parentElement as HTMLTableRowElement).rowIndex
  const column = cell.cellIndex
  const fallback = { firstRow: row, lastRow: row, firstColumn: column, lastColumn: column }
  const { anchor, focus } = editor.selection ?? {}
  if (!anchor || !focus || !samePath(anchor.path, path) || !samePath(focus.path, path)) return fallback
  const firstRow = Math.min(anchor.path[path.length], focus.path[path.length])
  const lastRow = Math.max(anchor.path[path.length], focus.path[path.length])
  const firstColumn = Math.min(anchor.path[path.length + 1], focus.path[path.length + 1])
  const lastColumn = Math.max(anchor.path[path.length + 1], focus.path[path.length + 1])
  return row >= firstRow && row <= lastRow && column >= firstColumn && column <= lastColumn
    ? { firstRow, lastRow, firstColumn, lastColumn } : fallback
}

/** Applies an entire axis action in one Plate history entry, preserving surviving column widths. */
function changeAxis(editor: PlateEditor, node: TableNode, axis: Axis, direction: Direction, grid: Grid) {
  const path = editor.api.findPath(node)
  if (!path) return
  const header = node.children[0].children.every(cell => cell.type === "th")
  const byColumn = axis === "column"
  const size = byColumn ? node.children[0].children.length : node.children.length
  const first = byColumn ? grid.firstColumn : grid.firstRow
  const last = byColumn ? grid.lastColumn : grid.lastRow
  const count = last - first + 1
  const start = direction === "after" ? last + 1 : first
  if (direction === "delete" && (count >= size || !byColumn && header && first === 0) ||
      direction === "before" && !byColumn && header && first === 0) return

  const table = editor.getTransforms(TablePlugin)
  editor.api.toDOMNode(editor)?.focus({ preventScroll: true })
  editor.tf.withNewBatch(() => editor.tf.withoutNormalizing(() => {
    if (direction === "delete") {
      // Expanding to the whole axis lets Plate remove the rectangle in one operation.
      const anchor = editor.api.start([...path, byColumn ? 0 : first, byColumn ? first : 0])
      const focus = editor.api.end([...path, byColumn ? node.children.length - 1 : last,
        byColumn ? last : node.children[0].children.length - 1])
      if (!anchor || !focus) return
      if (count === 1) editor.tf.select(anchor)
      else editor.tf.select({ anchor, focus })
      if (byColumn) table.remove.tableColumn()
      else table.remove.tableRow()
    } else {
      for (let offset = 0; offset < count; offset++) {
        if (byColumn) table.insert.tableColumn({ at: [...path, grid.firstRow, start + offset], fromCell: [...path, grid.firstRow, first] })
        else table.insert.tableRow({ at: [...path, start + offset], fromRow: [...path, first], header: false })
      }
    }
    if (byColumn && node.colSizes?.every(width => width > 0)) {
      const widths = [...node.colSizes]
      if (direction === "delete") widths.splice(first, count)
      else widths.splice(start, 0, ...Array<number>(count).fill(widths.reduce((sum, width) => sum + width, 0) / size))
      editor.tf.setNodes({ colSizes: widths }, { at: path })
    }
  }))
  const target = Math.min(start, direction === "delete" ? size - count - 1 : size + count - 1)
  const point = editor.api.start([...path, byColumn ? grid.firstRow : target, byColumn ? target : grid.firstColumn])
  editor.tf.select(point)
}

/** The width a table's cells share on its page: the page less the table's own border. */
function roomFor(page: HTMLElement | null, table: HTMLElement | null): number {
  if (!page) return 0
  return page.clientWidth - (table ? table.offsetWidth - table.clientWidth : 0)
}

/**
 * Column widths after the border right of `column` moves by `by` pixels,
 * from `widths` as drawn on a page `page` pixels wide. A table drawn no wider
 * than its page fills it (`min-width: 100%`), its columns sharing the page in
 * proportion to their widths: there, an inner border trades width with the
 * column to its right, and the last border with the column to its left when
 * it moves in. Only the last border moving out makes the table wider than the
 * page; moving back in, it narrows the table to the page's edge and then
 * trades. No column goes below 44 pixels, or below its own width if a narrow
 * page already draws it narrower.
 */
function resized(widths: readonly number[], column: number, by: number, page: number): number[] {
  const next = [...widths]
  const total = next.reduce((sum, width) => sum + width, 0)
  const last = column === next.length - 1
  // A column already drawn narrower than the floor (a narrow page) keeps its width as its floor.
  const floor = (at: number) => Math.min(44, widths[at])
  let rest = by
  if (last && (by > 0 || total > page + 1)) {
    // Out past the page, or back in as far as the page's edge: the table's own width.
    const room = by > 0 ? by : Math.max(by, Math.min(0, page - total))
    next[column] = Math.max(floor(column), next[column] + room)
    rest = by - room
    if (rest === 0 || next.length < 2) return next
  }
  const other = last ? column - 1 : column + 1
  if (other < 0) return next
  const pair = next[column] + next[other]
  next[column] = Math.min(pair - floor(other), Math.max(floor(column), next[column] + rest))
  next[other] = pair - next[column]
  return next
}

/**
 * What a table's widths are saved as: proportions when the table fits its
 * page, so it fills any page it is opened on, wider or narrower; pixels only
 * when it was made wider than the page, which it then scrolls across.
 */
function saved(widths: readonly number[], page: number): number[] {
  const total = widths.reduce((sum, width) => sum + width, 0)
  if (total > page + 1 || total <= 0) return [...widths]
  // Summing to far less than any page, so `min-width: 100%` always sets the drawn width.
  const scale = widths.length / total
  return widths.map(width => width * scale)
}

/** Moves the model nodes and their widths together as one undoable operation. */
function moveAxis(editor: PlateEditor, node: TableNode, { axis, source, destination }: Drag) {
  const path = editor.api.findPath(node)
  if (!path || source === destination) return
  editor.tf.withNewBatch(() => editor.tf.withoutNormalizing(() => {
    if (axis === "row") editor.tf.moveNodes({ at: [...path, source], to: [...path, destination] })
    else {
      node.children.forEach((_, row) => editor.tf.moveNodes({ at: [...path, row, source], to: [...path, row, destination] }))
      if (node.colSizes) {
        const widths = [...node.colSizes]
        widths.splice(destination, 0, ...widths.splice(source, 1))
        editor.tf.setNodes({ colSizes: widths }, { at: path })
      }
    }
  }))
}

/** Places the action menu beside the pointer, above it when the view has no room below, measured from the fixed overlay's own origin. */
function menuPlace(menu: Menu, size: { width: number; height: number }, origin: { left: number; top: number }, view?: Window | null): React.CSSProperties {
  const bottom = view?.innerHeight ?? 600
  const top = menu.y + 4 + size.height <= bottom - 8 ? menu.y + 4 : Math.max(8, menu.y - 4 - size.height)
  const left = Math.max(8, Math.min(menu.x, (view?.innerWidth ?? 800) - size.width - 8))
  return { top: top - origin.top, left: left - origin.left, opacity: size.height ? undefined : 0 }
}

/** Renders a scrollable Plate table with Nessa's selection, insertion, resize, and reorder controls. */
function DocumentTable(props: PlateElementProps) {
  const node = props.element as TableNode
  const { editor } = props
  const tableRef = React.useRef<HTMLTableElement>(null)
  const wrapper = React.useRef<HTMLDivElement>(null)
  const scroller = React.useRef<HTMLDivElement>(null)
  const menuRef = React.useRef<HTMLDivElement>(null)
  const probe = React.useRef<HTMLDivElement>(null)
  const readOnly = useEditorReadOnly()
  const tableActions = React.useContext(DocumentTableActions)
  const [hover, setHover] = React.useState<HTMLTableCellElement>()
  const [menu, setMenu] = React.useState<Menu>()
  const [menuSize, setMenuSize] = React.useState({ width: 0, height: 0 })
  React.useLayoutEffect(() => {
    setMenuSize(menu && menuRef.current ? { width: menuRef.current.offsetWidth, height: menuRef.current.offsetHeight } : { width: 0, height: 0 })
    const page = menu && wrapper.current?.closest(".nessa-document-editor")
    if (!page) return
    const open = (by: number) => {
      const menus = Number(page.getAttribute("data-table-menu")) + by
      if (menus) page.setAttribute("data-table-menu", String(menus))
      else page.removeAttribute("data-table-menu")
    }
    open(1)
    return () => open(-1)
  }, [menu])
  const [drag, setDrag] = React.useState<Drag>()
  const [preview, setPreview] = React.useState<number[]>()
  const dragRef = React.useRef<Drag>(undefined)
  const dragOrigin = React.useRef<{ x: number; y: number }>(undefined)
  const resize = React.useRef<{ start: number; column: number; widths: number[]; latest: number[] }>(undefined)
  useTableSelectionDom(tableRef)
  const rows = React.Children.toArray(props.children)
  const dragging = drag !== undefined
  React.useEffect(() => {
    const table = tableRef.current
    if (!dragging || !drag || !table) return
    const lifted = drag.axis === "row" ? Array.from(table.rows[drag.source]?.cells ?? []) : Array.from(table.rows, row => row.cells[drag.source])
    lifted.forEach(cell => cell?.setAttribute("data-document-dragging", ""))
    table.ownerDocument.documentElement.setAttribute("data-document-grabbing", "")
    return () => {
      lifted.forEach(cell => cell?.removeAttribute("data-document-dragging"))
      table.ownerDocument.documentElement.removeAttribute("data-document-grabbing")
    }
  }, [dragging, drag?.axis, drag?.source])
  const hasHeader = node.children[0]?.children.every(cell => cell.type === "th")
  const columns = node.children[0]?.children.length ?? 1
  const editableGrid = node.children.every(row => Array.isArray(row.children) && row.children.length === columns &&
    row.children.every((cell: TElement) => Number(cell.colSpan ?? 1) === 1 && Number(cell.rowSpan ?? 1) === 1))
  const sizes = preview ?? node.colSizes
  const widths = sizes?.length === columns && sizes.every(width => width > 0) ? sizes : undefined

  React.useEffect(() => {
    if (!menu) return
    menuRef.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus()
    const dismiss = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(undefined)
    }
    const close = (event: Event) => {
      const target = event.target as Node
      if (target === tableRef.current?.ownerDocument || target.contains?.(tableRef.current)) setMenu(undefined)
    }
    const owner = tableRef.current?.ownerDocument
    owner?.addEventListener("pointerdown", dismiss, true)
    owner?.addEventListener("scroll", close, true)
    return () => {
      owner?.removeEventListener("pointerdown", dismiss, true)
      owner?.removeEventListener("scroll", close, true)
    }
  }, [menu])

  /** Opens the action menu using the current rectangular selection. */
  function open(cell: HTMLTableCellElement, x: number, y: number) {
    const path = editor.api.findPath(node)
    if (!path) return
    setMenu({ grid: bounds(editor, path, cell), x, y })
  }

  /** Locates the current drop boundary using the latest scrolled cell geometry. */
  function updateDrag(x: number, y: number) {
    const current = dragRef.current
    const table = tableRef.current
    if (!current || !table || current.axis === "row" && hasHeader && current.source === 0) return
    const { axis, source } = current
    const items = axis === "column" ? Array.from(table.rows[0].cells) : Array.from(table.rows)
    const rectangles = items.map(item => item.getBoundingClientRect())
    const under = rectangles.findIndex(rect => axis === "column" ? x < rect.right : y < rect.bottom)
    const destination = Math.max(axis === "row" && hasHeader ? 1 : 0, under < 0 ? items.length - 1 : under)
    const edge = rectangles[destination]
    if (!edge) return
    const before = destination < source
    const line = axis === "column" ? (before ? edge.left : edge.right) : (before ? edge.top : edge.bottom)
    const next = { ...current, destination, line: destination === source ? -1 : line, x, y }
    dragRef.current = next
    setDrag(next)
  }

  const draggingColumns = drag?.axis === "column"
  React.useEffect(() => {
    if (!draggingColumns) return
    const scroll = scroller.current
    const view = scroll?.ownerDocument.defaultView
    if (!scroll || !view) return
    let frame: number
    const tick = () => {
      const current = dragRef.current
      if (!current) return
      const box = scroll.getBoundingClientRect()
      const before = scroll.scrollLeft
      if (current.x > box.right - 26 && current.x < box.right + 22) scroll.scrollLeft += 10
      if (current.x < box.left + 26 && current.x > box.left - 22) scroll.scrollLeft -= 10
      if (scroll.scrollLeft !== before) updateDrag(current.x, current.y)
      frame = view.requestAnimationFrame(tick)
    }
    frame = view.requestAnimationFrame(tick)
    return () => view.cancelAnimationFrame(frame)
  }, [draggingColumns, hasHeader])

  /** Captures the manipulated axis until commit or pointer cancellation. */
  function axisHandle(axis: Axis, source: number, style: React.CSSProperties) {
    const Icon = axis === "row" ? GripVertical : GripHorizontal
    return <button type="button" className="nessa-document-table-handle" style={style} aria-label={axis === "row" ? "Row actions" : "Column actions"}
      onPointerDown={event => {
        if (event.button !== 0) return
        event.preventDefault()
        const first = axis === "column" ? tableRef.current?.rows[0].cells[source] : tableRef.current?.rows[source]?.cells[0]
        const label = first?.textContent?.replaceAll("\uFEFF", "").trim() || (axis === "column" ? `Column ${source + 1}` : `Row ${source + 1}`)
        dragOrigin.current = { x: event.clientX, y: event.clientY }
        dragRef.current = { axis, source, destination: source, line: -1, label, x: event.clientX, y: event.clientY }
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch { return }
      }}
      onPointerMove={event => {
        const state = dragRef.current
        const table = tableRef.current
        const origin = dragOrigin.current
        if (!state || !table || (!drag && origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < 6)) return
        updateDrag(event.clientX, event.clientY)
      }}
      onPointerUp={event => {
        const state = dragRef.current
        dragRef.current = undefined
        if (drag && state) {
          const table = tableRef.current?.getBoundingClientRect()
          const area = wrapper.current?.getBoundingClientRect()
          const limit = state.axis === "row" ? node.children.length : columns
          const current = state.axis === "row" ? activeRowIndex(hover) : activeCellIndex(hover)
          if (table && area && current === state.source && state.source >= 0 && state.source < limit && state.destination >= 0 && state.destination < limit &&
              event.clientX >= area.left - 20 && event.clientX <= area.right + 20 &&
              event.clientY >= table.top - 24 && event.clientY <= table.bottom + 24) moveAxis(editor, node, state)
          setDrag(undefined)
          setHover(undefined)
        } else if (hover?.isConnected) open(hover, event.clientX, event.clientY)
      }}
      onLostPointerCapture={() => { dragRef.current = undefined; setDrag(undefined) }}
      onClick={event => { if (event.detail === 0 && hover?.isConnected) {
        const rect = event.currentTarget.getBoundingClientRect()
        open(hover, rect.left, rect.bottom)
      } }}
    ><Icon size={14} /></button>
  }

  const origin = probe.current?.getBoundingClientRect() ?? { left: 0, top: 0 }
  const wrapperRect = wrapper.current?.getBoundingClientRect()
  const cellRect = hover?.isConnected ? hover.getBoundingClientRect() : undefined
  const tableRect = tableRef.current?.getBoundingClientRect()
  const rangeSelected = tableRef.current?.hasAttribute("data-table-selecting")
  const actions = menu && tableActions && tableRef.current
    ? tableActions(Array.from(tableRef.current.rows, row =>
      Array.from(row.cells, cell => cell.textContent?.replaceAll("\uFEFF", "") ?? "").join("\t")).join("\n"))
    : []
  const showHandles = !readOnly && editableGrid && cellRect && wrapperRect && tableRect && (!rangeSelected || !!drag || !!preview)
  return <div ref={wrapper} className="nessa-document-table"
    onPointerMove={event => {
      if (readOnly || dragRef.current || resize.current || menu || event.buttons) return
      const cell = (event.target as HTMLElement).closest<HTMLTableCellElement>("td,th")
      if (cell?.closest("table") === tableRef.current) setHover(cell)
    }}
    onPointerLeave={() => { if (!dragRef.current && !resize.current) setHover(undefined) }}
    onMouseDownCapture={event => {
      if (event.button === 0 && (event.target as HTMLElement).closest("td,th")) setHover(undefined)
      if (event.button === 2 || event.ctrlKey && event.button === 0) {
        const cell = (event.target as HTMLElement).closest<HTMLTableCellElement>("td,th")
        const path = editor.api.findPath(node)
        if (!cell || !path) return
        const grid = bounds(editor, path, cell)
        if (grid.firstRow !== grid.lastRow || grid.firstColumn !== grid.lastColumn) event.preventDefault()
      }
    }}
    onContextMenu={event => {
      const cell = (event.target as HTMLElement).closest<HTMLTableCellElement>("td,th")
      if ((readOnly || !editableGrid) && !tableActions || !cell || cell.closest("table") !== tableRef.current) return
      event.preventDefault()
      setHover(undefined)
      open(cell, event.clientX, event.clientY)
    }}
    onKeyDown={event => {
      const cell = editor.api.toDOMNode(editor)?.ownerDocument.getSelection()?.anchorNode?.parentElement?.closest<HTMLTableCellElement>("td,th")
      if ((readOnly || !editableGrid) && !tableActions || !cell || cell.closest("table") !== tableRef.current) return
      if (event.key === "ContextMenu" || event.key === "F10" && (event.shiftKey || event.altKey)) {
        event.preventDefault()
        const rect = cell.getBoundingClientRect()
        open(cell, rect.left + 8, rect.bottom)
      } else if (!readOnly && editableGrid && event.key === "Tab" && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey &&
        cell.cellIndex === columns - 1 && (cell.parentElement as HTMLTableRowElement).rowIndex === rows.length - 1) {
        const path = editor.api.findPath(node)
        if (!path) return
        event.preventDefault()
        changeAxis(editor, node, "row", "after", { ...bounds(editor, path, cell), firstColumn: 0, lastColumn: 0 })
      }
    }}>
    <div ref={scroller} className="overflow-x-auto" onScroll={() => { if (!dragRef.current && !resize.current) setHover(undefined) }}>
      <PlateElement {...props} as="table" ref={tableRef}
        style={{ minWidth: widths ? "100%" : columns * 100, width: widths?.reduce((sum, width) => sum + width, 2) }}>
        {widths && <colgroup contentEditable={false}>{widths.map((width, index) => <col key={index} style={{ width }} />)}</colgroup>}
        {hasHeader && <thead>{rows[0]}</thead>}
        <tbody>{hasHeader ? rows.slice(1) : rows}</tbody>
      </PlateElement>
    </div>
    {showHandles && hover && activeRowIndex(hover) !== undefined && activeCellIndex(hover) !== undefined && <div contentEditable={false} className="nessa-document-table-controls">
      {axisHandle("row", activeRowIndex(hover)!, { left: -24, top: cellRect.top - wrapperRect.top + cellRect.height / 2 - 12 })}
      {axisHandle("column", activeCellIndex(hover)!, { top: 0, left: Math.min(wrapperRect.width - 24, cellRect.left - wrapperRect.left + cellRect.width / 2 - 12) })}
      <button type="button" className="nessa-document-table-resize" aria-label="Resize column" style={{ left: Math.min(wrapperRect.width - 8, cellRect.right - wrapperRect.left - 4), top: cellRect.top - wrapperRect.top, height: cellRect.height }}
        onKeyDown={event => {
          const path = editor.api.findPath(node)
          const table = tableRef.current
          const column = activeCellIndex(hover)
          if (!path || !table || column === undefined || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return
          const measured = Array.from(table.rows[0]?.cells ?? [], cell => cell.getBoundingClientRect().width)
          if (column >= measured.length) return
          event.preventDefault()
          const page = roomFor(scroller.current, tableRef.current)
          const next = resized(measured, column, event.key === "ArrowLeft" ? -12 : 12, page)
          editor.tf.withNewBatch(() => editor.tf.setNodes({ colSizes: saved(next, page) }, { at: path }))
        }}
        onPointerDown={event => {
          const column = activeCellIndex(hover)
          if (event.button !== 0 || !tableRef.current || column === undefined) return
          const measured = Array.from(tableRef.current.rows[0]?.cells ?? [], cell => cell.getBoundingClientRect().width)
          if (column >= measured.length) return
          event.preventDefault()
          resize.current = { start: event.clientX, column, widths: measured, latest: measured }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={event => {
          const state = resize.current
          if (!state) return
          const currentColumns = tableRef.current?.rows[0]?.cells.length
          if (activeCellIndex(hover) !== state.column || currentColumns !== state.widths.length || state.column >= state.widths.length) {
            resize.current = undefined
            setPreview(undefined)
            return
          }
          const next = resized(state.widths, state.column, event.clientX - state.start, roomFor(scroller.current, tableRef.current))
          state.latest = next
          setPreview(next)
        }}
        onPointerUp={() => {
          const state = resize.current
          const path = editor.api.findPath(node)
          const currentColumns = tableRef.current?.rows[0]?.cells.length
          if (state && state.latest !== state.widths && path && activeCellIndex(hover) === state.column && currentColumns === state.widths.length) {
            const latest = saved(state.latest, roomFor(scroller.current, tableRef.current))
            editor.tf.withNewBatch(() => editor.tf.setNodes({ colSizes: latest }, { at: path }))
          }
          resize.current = undefined
          setPreview(undefined)
        }}
        onLostPointerCapture={() => { resize.current = undefined; setPreview(undefined) }}
      />
      {!drag && !preview && !menu && <>
        {hover.parentElement === tableRef.current?.rows[rows.length - 1] && <button type="button" className="nessa-document-table-add" style={{ bottom: 0, left: "50%" }} aria-label="Add row"
          onClick={() => { if (!hover.isConnected) return; changeAxis(editor, node, "row", "after", { firstRow: rows.length - 1, lastRow: rows.length - 1, firstColumn: 0, lastColumn: 0 }); setHover(undefined) }}><Plus size={14} /></button>}
        {activeCellIndex(hover) === columns - 1 && cellRect.right <= wrapperRect.right + 1 && <button type="button" className="nessa-document-table-add" style={{ right: 0, top: "50%" }} aria-label="Add column"
          onClick={() => { if (!hover.isConnected) return; changeAxis(editor, node, "column", "after", { firstRow: 0, lastRow: 0, firstColumn: columns - 1, lastColumn: columns - 1 }); setHover(undefined) }}><Plus size={14} /></button>}
      </>}
    </div>}
    <div ref={probe} contentEditable={false} aria-hidden className="nessa-document-table-origin" />
    {drag && tableRect && <div contentEditable={false} className="pointer-events-none">
      {drag.line >= 0 && <div className="nessa-document-table-line" style={drag.axis === "column"
        ? { left: drag.line - origin.left - 1.5, top: tableRect.top - origin.top, height: tableRect.height, width: 3 }
        : { top: drag.line - origin.top - 1.5, left: Math.max(tableRect.left, wrapperRect?.left ?? tableRect.left) - origin.left,
          width: Math.min(tableRect.right, wrapperRect?.right ?? tableRect.right) - Math.max(tableRect.left, wrapperRect?.left ?? tableRect.left), height: 3 }} />}
      {drag.label && <div className="nessa-document-table-label" style={{ top: drag.y - origin.top + 10, left: drag.x - origin.left + 10 }}>{drag.label}</div>}
    </div>}
    {menu && <div ref={menuRef} contentEditable={false} role="group" aria-label="Table actions"
      className="nessa-document-table-menu"
      style={menuPlace(menu, menuSize, origin, tableRef.current?.ownerDocument.defaultView)}
      onKeyDown={event => {
        if (event.key === "Escape") { event.stopPropagation(); setMenu(undefined); editor.tf.focus() }
      }}>
      {!readOnly && editableGrid && (["column", "row"] as const).map(axis => {
        const count = axis === "column" ? menu.grid.lastColumn - menu.grid.firstColumn + 1 : menu.grid.lastRow - menu.grid.firstRow + 1
        const noun = count === 1 ? axis : `${count} ${axis}s`
        return <React.Fragment key={axis}>
          <span className="nessa-document-menu-label">{axis === "column" ? "Column" : "Row"}{count > 1 ? " range" : ""}</span>
          {(["before", "after", "delete"] as const).map(direction => {
            const headerSelected = axis === "row" && hasHeader && menu.grid.firstRow === 0
            const grid = headerSelected && direction === "delete" ? { ...menu.grid, firstRow: 1 } : menu.grid
            const deleteCount = count - Number(headerSelected)
            const disabled = direction === "delete" && (!deleteCount || deleteCount >= (axis === "row" ? rows.length : columns)) ||
              direction === "before" && headerSelected
            const label = direction === "delete" ? `Delete ${deleteCount > 1 ? `${deleteCount} ${axis}s` : axis}`
              : `Insert ${noun} ${axis === "row" ? direction === "before" ? "above" : "below" : direction === "before" ? "left" : "right"}`
            const Icon = direction === "delete" ? Trash2 : axis === "row" ? direction === "before" ? ArrowUpToLine : ArrowDownToLine : direction === "before" ? PanelLeft : PanelRight
            return <button key={direction} type="button" disabled={disabled} data-danger={direction === "delete" || undefined}
              onClick={() => { changeAxis(editor, node, axis, direction, grid); setMenu(undefined) }}><Icon size={14} aria-hidden="true" />{label}</button>
          })}
        </React.Fragment>
      })}
      <span className="nessa-document-menu-label">Table</span>
      {actions.map(action => <button key={action.label} type="button" onClick={() => { setMenu(undefined); action.onSelect() }}>{action.label}</button>)}
      {!readOnly && <button type="button" onClick={() => {
        const path = editor.api.findPath(node)
        if (path) editor.tf.withNewBatch(() => editor.tf.removeNodes({ at: path }))
        setMenu(undefined)
        editor.tf.focus()
      }}><Trash2 size={14} aria-hidden="true" />Delete table</button>}
    </div>}
  </div>
}

/** Renders the Slate row as an HTML table row. */
function DocumentRow(props: PlateElementProps) {
  return <PlateElement {...props} as="tr" />
}

/** Tests whether a cell contains text a screen reader can use as its name. */
function hasText(node: Descendant): boolean {
  if (typeof node.text === "string") return !!node.text.trim()
  return Array.isArray(node.children) && node.children.some(hasText)
}

/** Renders the Slate cell with the identity used by Plate's range-selection paint. */
function DocumentCell(props: PlateElementProps) {
  const header = props.element.type === "th"
  return <PlateElement {...props} as={header ? "th" : "td"}
    ref={(cell: HTMLElement | null) => {
      if (cell && typeof props.element.id === "string") cell.setAttribute("data-table-cell-id", props.element.id)
    }}
    attributes={{ ...props.attributes, colSpan: props.element.colSpan, rowSpan: props.element.rowSpan } as typeof props.attributes}>
    {header && !hasText(props.element) && <span className="sr-only" contentEditable={false}>Empty column header</span>}
    {props.children}
  </PlateElement>
}

export const documentTablePlugins: AnyPlatePlugin[] = [
  TablePlugin.configure({ options: { disableMerge: true, minColumnWidth: 44 } }).withComponent(DocumentTable),
  TableRowPlugin.withComponent(DocumentRow),
  TableCellPlugin.withComponent(DocumentCell),
  TableCellHeaderPlugin.withComponent(DocumentCell),
]

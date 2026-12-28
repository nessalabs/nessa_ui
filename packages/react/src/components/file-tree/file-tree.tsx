"use client"

import * as React from "react"
import type { FileTree as PierreFileTree, GitStatus, GitStatusEntry } from "@pierre/trees"
import { FileTree as PierreFileTreeView, useFileTree } from "@pierre/trees/react"

import type { ChangedStatus } from "@/lib/change-types"
import { useComposedRefs } from "@/lib/compose"
import { cn } from "@/lib/utils"

import { treePathChanges } from "./file-tree-paths"
import { treeSelectionIntent, treeSelectionMatches } from "./file-tree-selection"

const gitStatusFor: Readonly<Record<ChangedStatus, GitStatus>> = {
  added: "added",
  modified: "modified",
  deleted: "deleted",
  renamed: "renamed",
  submodule: "modified",
}

function toGitStatus(status: readonly FileTreeStatus[] | undefined): GitStatusEntry[] | undefined {
  return status?.map((entry) => ({ path: entry.path, status: gitStatusFor[entry.status] }))
}

export interface FileTreeStatus {
  path: string
  status: ChangedStatus
}

export interface FileTreeProps
  extends Omit<React.ComponentProps<"div">, "children" | "onSelect"> {
  paths: readonly string[]
  status?: readonly FileTreeStatus[]
  selected?: string | null
  onSelect?(path: string): void
  label: string
  initialExpansion?: "open" | "closed"
  /** Puts folders that hold only one folder on one row, for trees of deep paths. Read once, at mount. */
  joinFolders?: boolean
}

const treeCss = [
  "button[data-type='item'] { border-radius: 6px; }",
  "button[data-type='item'], button[data-type='item']:hover, button[data-type='item'][data-item-selected], button[data-type='item'][data-item-focused] { background: transparent !important; outline: none !important; box-shadow: none !important; border-color: transparent !important; }",
  "button[data-type='item']::before, button[data-type='item']::after { display: none !important; }",
  "[data-item-section='content'] { border-radius: 5px; padding: 1px 6px; margin-inline-start: -6px; transition: background-color var(--nessa-motion-duration-fast) var(--nessa-motion-easing-standard), color var(--nessa-motion-duration-fast) var(--nessa-motion-easing-standard); }",
  "button[data-type='item']:hover [data-item-section='content'] { background: color-mix(in oklab, var(--foreground) 6%, transparent); }",
  "button[data-type='item'][data-item-selected] [data-item-section='content'] { background: color-mix(in oklab, var(--foreground) 11%, transparent); font-weight: 500; }",
  "button[data-type='item']:focus-visible [data-item-section='content'] { box-shadow: 0 0 0 1.5px color-mix(in oklab, currentColor 45%, transparent); }",
  "[data-item-section='content'] { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }",
  "[data-item-section='content'] :is([data-item-flattened-subitems], [data-truncate-group-container], [data-truncate-segment-priority], [data-truncate-container], [data-truncate-grid], [data-truncate-grid] > div, [data-truncate-content='visible']) { display: inline !important; direction: ltr; margin: 0; }",
  "[data-item-section='content'] :is([data-truncate-content='overflow'], [data-truncate-marker-cell], [data-truncate-fill]) { display: none !important; }",
].join("\n")

const treeTokens = {
  "--trees-bg-override": "transparent",
  "--trees-font-size-override": "1em",
  "--trees-fg-override": "var(--foreground)",
  "--trees-fg-muted-override": "var(--muted-foreground)",
  "--trees-selected-bg-override": "color-mix(in oklab, var(--foreground) 9%, transparent)",
  "--trees-bg-muted-override": "color-mix(in oklab, var(--foreground) 5%, transparent)",
  "--trees-border-color-override": "transparent",
  "--trees-focus-ring-color-override": "var(--ring)",
  "--trees-accent-override": "var(--foreground)",
  "--trees-status-added-override": "var(--nessa-diff-addition)",
  "--trees-status-untracked-override": "var(--nessa-diff-addition)",
  "--trees-status-deleted-override": "var(--nessa-diff-deletion)",
  "--trees-status-modified-override": "var(--foreground)",
  "--trees-status-renamed-override": "var(--foreground)",
  "--trees-status-ignored-override": "var(--muted-foreground)",
} as React.CSSProperties

const applying = new WeakSet<PierreFileTree>()

function applySelection(tree: PierreFileTree, selected: string | null) {
  const current = tree.getSelectedPaths()
  if (treeSelectionMatches(current, selected)) return
  applying.add(tree)
  try {
    for (const path of current) if (path !== selected) tree.getItem(path)?.deselect()
    if (selected !== null) tree.getItem(selected)?.select()
  } finally {
    applying.delete(tree)
  }
}

function revealSelection(tree: PierreFileTree, selected: string): boolean {
  if (!tree.getItem(selected)) return false
  const parts = selected.split("/")
  for (let end = 1; end < parts.length; end += 1) {
    const folder = tree.getItem(`${parts.slice(0, end).join("/")}/`)
    if (folder && "expand" in folder && !folder.isExpanded()) folder.expand()
  }
  tree.scrollToPath(selected, { focus: false })
  return true
}

function FileTree({
  paths,
  status,
  selected = null,
  onSelect,
  label,
  initialExpansion = "open",
  joinFolders = false,
  className,
  style,
  ref,
  ...props
}: FileTreeProps) {
  const latest = React.useRef({ selected, onSelect, files: new Set(paths.filter((path) => !path.endsWith("/"))) })
  latest.current = { selected, onSelect, files: new Set(paths.filter((path) => !path.endsWith("/"))) }
  const treeRef = React.useRef<PierreFileTree | null>(null)
  const restoreFrame = React.useRef(0)
  React.useEffect(() => () => cancelAnimationFrame(restoreFrame.current), [])

  const { model } = useFileTree({
    paths,
    initialExpansion,
    flattenEmptyDirectories: joinFolders,
    density: "compact",
    gitStatus: toGitStatus(status),
    initialSelectedPaths: selected === null ? [] : [selected],
    unsafeCSS: treeCss,
    onSelectionChange: (selection) => {
      if (treeRef.current && applying.has(treeRef.current)) return
      const now = latest.current
      const intent = treeSelectionIntent(selection, now.selected, now.files)
      if (intent.type === "ignore") return
      if (intent.type === "pick") now.onSelect?.(intent.path)
      cancelAnimationFrame(restoreFrame.current)
      restoreFrame.current = requestAnimationFrame(() => {
        if (treeRef.current) applySelection(treeRef.current, latest.current.selected)
      })
    },
  })
  treeRef.current = model

  const revealed = React.useRef<string | null>(null)
  const showSelection = React.useCallback(() => {
    const current = latest.current.selected
    applySelection(model, current)
    if (current === null || !model.getItem(current)) revealed.current = null
    else if (revealed.current !== current && revealSelection(model, current)) revealed.current = current
  }, [model])

  const pathsKey = paths.join("\n")
  const shownPaths = React.useRef(pathsKey)
  React.useLayoutEffect(() => {
    if (shownPaths.current === pathsKey) return
    const split = (key: string) => (key === "" ? [] : key.split("\n"))
    const changes = treePathChanges(split(shownPaths.current), split(pathsKey))
    shownPaths.current = pathsKey
    if (changes.length > 0) model.batch(changes)
    showSelection()
  }, [model, pathsKey, showSelection])

  const firstStatus = React.useRef(status)
  React.useEffect(() => {
    if (firstStatus.current === status) return
    firstStatus.current = status
    model.setGitStatus(toGitStatus(status))
  }, [model, status])

  React.useLayoutEffect(() => {
    showSelection()
  }, [selected, showSelection])

  const hostRef = React.useRef<HTMLDivElement | null>(null)
  const composedRef = useComposedRefs(hostRef, ref)
  React.useEffect(() => {
    let frame = 0
    const name = () => {
      cancelAnimationFrame(frame)
      if (!hostRef.current) return
      const host = [...(hostRef.current?.querySelectorAll("*") ?? [])].find((node) => node.shadowRoot)
      const tree = host?.shadowRoot?.querySelector("[role='tree']")
      if (!tree) {
        frame = requestAnimationFrame(name)
        return
      }
      if (tree.getAttribute("aria-label") !== label) tree.setAttribute("aria-label", label)
    }
    name()
    const unsubscribe = model.subscribe(name)
    return () => {
      cancelAnimationFrame(frame)
      unsubscribe()
    }
  }, [model, label])

  // A dialog's scroll lock cancels every wheel and touch whose scroller it
  // cannot see, and the rows scroll inside a shadow root it does not look
  // into. What the rows can take themselves is kept from it.
  React.useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let touchedAt = 0
    const keep = (event: Event, by: number) => {
      const takes = event.composedPath().some((node) => {
        if (!(node instanceof Element) || !(node.getRootNode() instanceof ShadowRoot)) return false
        const room = node.scrollHeight - node.clientHeight
        return room > 0 && getComputedStyle(node).overflowY !== "hidden" && (by < 0 ? node.scrollTop > 0 : node.scrollTop < room - 1)
      })
      if (takes) event.stopPropagation()
    }
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && event.deltaY !== 0) keep(event, event.deltaY)
    }
    const touchStart = (event: TouchEvent) => {
      touchedAt = event.touches[0]?.clientY ?? 0
    }
    const touchMove = (event: TouchEvent) => {
      const at = event.touches[0]?.clientY ?? touchedAt
      if (event.touches.length === 1) keep(event, touchedAt - at)
      touchedAt = at
    }
    host.addEventListener("wheel", wheel, { passive: true })
    host.addEventListener("touchstart", touchStart, { passive: true })
    host.addEventListener("touchmove", touchMove, { passive: true })
    return () => {
      host.removeEventListener("wheel", wheel)
      host.removeEventListener("touchstart", touchStart)
      host.removeEventListener("touchmove", touchMove)
    }
  }, [])

  return (
    <div
      data-slot="file-tree"
      className={cn("nessa-text-2 flex min-h-0 flex-1 flex-col font-sans", className)}
      style={{ ...treeTokens, ...style }}
      {...props}
      ref={composedRef}
    >
      <PierreFileTreeView model={model} className="block min-h-0 flex-1" />
    </div>
  )
}

export { FileTree }

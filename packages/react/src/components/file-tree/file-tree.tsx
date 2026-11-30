"use client"

import * as React from "react"
import type { FileTree as PierreFileTree, GitStatus, GitStatusEntry } from "@pierre/trees"
import { FileTree as PierreFileTreeView, useFileTree } from "@pierre/trees/react"

import type { ChangedStatus } from "@/lib/change-types"
import { cn } from "@/lib/utils"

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
}

const treeCss = [
  "button[data-type='item'] { border-radius: 6px; }",
  "button[data-type='item'], button[data-type='item']:hover, button[data-type='item'][data-item-selected], button[data-type='item'][data-item-focused] { background: transparent !important; outline: none !important; box-shadow: none !important; border-color: transparent !important; }",
  "button[data-type='item']::before, button[data-type='item']::after { display: none !important; }",
  "[data-item-section='content'] { border-radius: 5px; padding: 1px 6px; margin-inline-start: -6px; transition: background-color 120ms ease, color 120ms ease; }",
  "button[data-type='item']:hover [data-item-section='content'] { background: color-mix(in oklab, var(--foreground) 6%, transparent); }",
  "button[data-type='item'][data-item-selected] [data-item-section='content'] { background: color-mix(in oklab, var(--foreground) 11%, transparent); font-weight: 500; }",
  "button[data-type='item']:focus-visible [data-item-section='content'] { box-shadow: 0 0 0 1.5px color-mix(in oklab, currentColor 45%, transparent); }",
  "[data-item-section='content'] { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }",
  "[data-item-section='content'] :is([data-truncate-group-container], [data-truncate-segment-priority], [data-truncate-container], [data-truncate-grid], [data-truncate-grid] > div, [data-truncate-content='visible']) { display: inline !important; direction: ltr; margin: 0; }",
  "[data-item-section='content'] :is([data-truncate-content='overflow'], [data-truncate-marker-cell], [data-truncate-fill]) { display: none !important; }",
  "@media (prefers-reduced-motion: reduce) { [data-item-section='content'] { transition: none; } }",
].join("\n")

const treeTokens = {
  "--trees-bg-override": "transparent",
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

function applySelection(tree: PierreFileTree, selected: string | null) {
  const current = tree.getSelectedPaths()
  if (treeSelectionMatches(current, selected)) return
  if (selected !== null) tree.getItem(selected)?.select()
  for (const path of current) if (path !== selected) tree.getItem(path)?.deselect()
}

function FileTree({
  paths,
  status,
  selected = null,
  onSelect,
  label,
  initialExpansion = "open",
  className,
  style,
  ...props
}: FileTreeProps) {
  const latest = React.useRef({ selected, onSelect, files: new Set(paths) })
  latest.current = { selected, onSelect, files: new Set(paths) }
  const treeRef = React.useRef<PierreFileTree | null>(null)

  const { model } = useFileTree({
    paths,
    initialExpansion,
    flattenEmptyDirectories: false,
    density: "compact",
    gitStatus: toGitStatus(status),
    initialSelectedPaths: selected === null ? [] : [selected],
    unsafeCSS: treeCss,
    onSelectionChange: (selection) => {
      const now = latest.current
      const intent = treeSelectionIntent(selection, now.selected, now.files)
      if (intent.type === "ignore") return
      if (intent.type === "pick") now.onSelect?.(intent.path)
      requestAnimationFrame(() => {
        if (treeRef.current) applySelection(treeRef.current, latest.current.selected)
      })
    },
  })
  treeRef.current = model

  const pathsKey = paths.join("\n")
  const firstPaths = React.useRef(pathsKey)
  React.useEffect(() => {
    if (firstPaths.current === pathsKey) return
    firstPaths.current = pathsKey
    model.resetPaths(pathsKey === "" ? [] : pathsKey.split("\n"))
    applySelection(model, latest.current.selected)
  }, [model, pathsKey])

  const firstStatus = React.useRef(status)
  React.useEffect(() => {
    if (firstStatus.current === status) return
    firstStatus.current = status
    model.setGitStatus(toGitStatus(status))
  }, [model, status])

  React.useLayoutEffect(() => {
    applySelection(model, selected)
  }, [model, selected])

  const hostRef = React.useRef<HTMLDivElement | null>(null)
  React.useEffect(() => {
    let frame = 0
    const name = () => {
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

  return (
    <div
      ref={hostRef}
      data-slot="file-tree"
      className={cn("flex min-h-0 flex-1 flex-col font-sans", className)}
      style={{ ...treeTokens, ...style }}
      {...props}
    >
      <PierreFileTreeView model={model} className="block min-h-0 flex-1" />
    </div>
  )
}

export { FileTree }

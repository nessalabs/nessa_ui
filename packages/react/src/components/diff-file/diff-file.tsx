"use client"

/** @responsibility One changed file as a review surface: the Calm sticky header (fold, path, status, counts, Reviewed) over the file's diff drawn by Pierre's engine. */

import * as React from "react"
import type { DiffsThemeNames, ThemesType } from "@pierre/diffs"
import { ChevronRight } from "lucide-react"

import type { ChangedStatus } from "@/lib/change-types"
import { cn } from "@/lib/utils"
import { Checkbox } from "../checkbox"
import {
  LazyHighlighterBoundary,
  loadHighlighter,
  rethrowAsUnarrived,
  useCodeBlockConfig,
} from "../code-block"
import { FileIcon } from "../file-tree/file-icon"
import { defaultDiffTheme } from "../tool-call"

const DiffSurface = React.lazy(() =>
  Promise.all([import("../tool-call-diff-surface"), loadHighlighter()])
    .then(([module]) => ({ default: module.ToolCallDiffSurface }))
    .catch(rethrowAsUnarrived),
)

/** What the host knows about a file's two texts. */
export type DiffFileText =
  | { state: "loading" }
  | { state: "ready"; oldText: string | null; newText: string | null }
  | { state: "binary" }
  | { state: "tooLarge"; limit: number }
  | { state: "error"; message: string }

/** `flush` stacks files edge to edge under hairlines; `card` frames each file on its own. */
export type DiffFileVariant = "flush" | "card"

export interface DiffFileHeaderProps
  extends Omit<React.ComponentProps<"div">, "children"> {
  path: string
  oldPath?: string | null
  status: ChangedStatus
  additions: number
  deletions: number
  open: boolean
  onOpenChange(open: boolean): void
  reviewed: boolean
  onReviewedChange(reviewed: boolean): void
  variant?: DiffFileVariant
}

export interface DiffFileProps
  extends DiffFileHeaderProps {
  text: DiffFileText
  layout: "unified" | "split"
  /** Shows only the hunks touching these 1-based lines (old side for a deleted file). */
  lines?: { start: number; end: number }
}

const statusWord: Readonly<Record<ChangedStatus, string | null>> = {
  added: "New",
  modified: null,
  deleted: "Deleted",
  renamed: "Renamed",
  submodule: "Submodule",
}

export interface DiffCountsProps extends React.ComponentProps<"span"> {
  additions: number
  deletions: number
  /** `calm` mutes both colours toward the muted foreground, for rows that repeat. */
  tone?: "strong" | "calm"
}

/** The `+a −d` pair in tabular monospace figures. */
function DiffCounts({ additions, deletions, tone = "strong", className, ...props }: DiffCountsProps) {
  return (
    <span
      data-slot="diff-counts"
      className={cn("inline-flex shrink-0 gap-1.5 font-mono nessa-text-2 tabular-nums", className)}
      {...props}
    >
      <span className="sr-only">{`${additions} added, ${deletions} removed`}</span>
      <span
        aria-hidden="true"
        className={cn(
          tone === "calm"
            ? "text-[light-dark(var(--nessa-diff-addition),color-mix(in_oklab,var(--nessa-diff-addition)_72%,var(--muted-foreground)))]"
            : "text-(--nessa-diff-addition)",
        )}
      >
        +{additions}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          tone === "calm"
            ? "text-[light-dark(var(--nessa-diff-deletion),color-mix(in_oklab,var(--nessa-diff-deletion)_68%,var(--muted-foreground)))]"
            : "text-(--nessa-diff-deletion)",
        )}
      >
        {"−"}
        {deletions}
      </span>
    </span>
  )
}

/**
 * The Calm header for one changed file. It sticks to the top of its scroller
 * on an opaque fill that also covers 4px above it, so nothing shows through
 * while a long diff scrolls beneath. Clicking the header folds the file; the
 * Reviewed checkbox reports separately.
 */
function DiffFileHeader({
  path,
  oldPath = null,
  status,
  additions,
  deletions,
  open,
  onOpenChange,
  reviewed,
  onReviewedChange,
  variant = "flush",
  className,
  onClick,
  ...props
}: DiffFileHeaderProps) {
  const cut = path.lastIndexOf("/") + 1
  const word = statusWord[status]
  const card = variant === "card"
  return (
    <div
      data-slot="diff-file-header"
      data-variant={variant}
      data-open={open}
      onClick={(event) => {
        onClick?.(event)
        if (event.defaultPrevented) return
        if ((event.target as Element).closest("[data-slot=diff-file-reviewed], button")) return
        onOpenChange(!open)
      }}
      className={cn(
        "sticky top-[-2px] z-10 flex h-10 items-center gap-2 pt-0.5 font-sans select-none",
        "shadow-[0_-4px_0_0_var(--nessa-diff-file-surface,var(--card))]",
        card
          ? [
              "rounded-t-[10px] ps-2 pe-2.5 data-[open=false]:rounded-[10px]",
              "bg-[light-dark(color-mix(in_oklab,var(--nessa-diff-file-surface,var(--card))_97%,var(--foreground)),color-mix(in_oklab,var(--nessa-diff-file-surface,var(--card))_95%,var(--foreground)))]",
              "shadow-[0_-4px_0_0_var(--nessa-diff-file-surface,var(--card)),inset_0_1px_0_color-mix(in_oklab,var(--foreground)_8%,transparent),inset_1px_0_0_color-mix(in_oklab,var(--foreground)_8%,transparent),inset_-1px_0_0_color-mix(in_oklab,var(--foreground)_8%,transparent)]",
              "data-[open=false]:shadow-[0_-4px_0_0_var(--nessa-diff-file-surface,var(--card)),inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_8%,transparent)]",
            ]
          : "bg-[var(--nessa-diff-file-surface,var(--card))] ps-1 pe-2",
        className,
      )}
      {...props}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${open ? "Fold" : "Unfold"} ${path}`}
        onClick={() => onOpenChange(!open)}
        className="grid size-5.5 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn(
            "size-3.5 transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
            open && "rotate-90",
          )}
        />
      </button>
      <FileIcon path={path} className="size-3" />
      <span
        data-slot="diff-file-path"
        title={oldPath !== null && oldPath !== path ? `${oldPath} → ${path}` : path}
        className={cn(
          "min-w-0 truncate nessa-text-3",
        )}
      >
        <span className="text-muted-foreground">{path.slice(0, cut)}</span>
        <span
          className={cn(
            "font-medium transition-colors duration-150",
            reviewed ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {path.slice(cut)}
        </span>
      </span>
      {word !== null && (
        <span
          data-slot="diff-file-status"
          data-status={status}
          className={cn(
            "shrink-0 nessa-text-1 text-muted-foreground",
            status === "deleted" &&
              "text-[light-dark(var(--destructive),color-mix(in_oklab,var(--destructive)_70%,var(--muted-foreground)))]",
          )}
        >
          {word}
        </span>
      )}
      <span className="flex-1" />
      <DiffCounts additions={additions} deletions={deletions} tone="calm" />
      <label
        data-slot="diff-file-reviewed"
        className={cn(
          "ms-2.5 inline-flex items-center gap-1.5 nessa-text-2 text-muted-foreground transition-colors duration-150",
          reviewed && "text-foreground",
        )}
      >
        <Checkbox
          checked={reviewed}
          onChange={(event) => onReviewedChange(event.currentTarget.checked)}
          className="size-3.5 text-background"
          inputClassName="rounded-[4px] border-foreground/30 shadow-none checked:border-foreground checked:bg-foreground"
        />
        Reviewed
      </label>
    </div>
  )
}

function formatLimit(bytes: number) {
  if (bytes >= 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} bytes`
}

function DiffFileNote({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "error" }) {
  return (
    <p
      data-slot="diff-file-note"
      className={cn(
        "px-9 py-3 nessa-text-3",
        tone === "error" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {children}
    </p>
  )
}

function lineCountOf(text: DiffFileText) {
  if (text.state !== "ready") return 6
  const count = (value: string | null) => (value === null || value === "" ? 0 : value.split("\n").length)
  return Math.min(Math.max(count(text.oldText), count(text.newText)), 40)
}

/**
 * One changed file: the Calm header over its diff. The host owns `open`,
 * `reviewed` and the text; the diff engine arrives with the first open file.
 * A file the host has not loaded yet holds a skeleton of about its size.
 */
function DiffFile({
  text,
  layout,
  lines,
  variant = "flush",
  className,
  ...header
}: DiffFileProps) {
  const config = useCodeBlockConfig()
  const theme = config.theme ?? defaultDiffTheme
  const mode = config.mode ?? "system"
  const options = React.useMemo(
    () => ({
      diffStyle: layout,
      disableFileHeader: true,
      overflow: "wrap" as const,
      lineDiffType: "word-alt" as const,
      themeType: mode,
      theme: theme as DiffsThemeNames | ThemesType,
    }),
    [layout, mode, theme],
  )
  const name = header.path.slice(header.path.lastIndexOf("/") + 1)
  const skeleton = (
    <div
      data-slot="diff-file-skeleton"
      aria-hidden="true"
      style={{ height: `calc(${lineCountOf(text)} * 1.25rem)` }}
      className="mx-3 mb-2 rounded-lg bg-muted/60 motion-safe:animate-pulse"
    />
  )
  const card = variant === "card"
  return (
    <section
      data-slot="diff-file"
      data-path={header.path}
      data-open={header.open}
      data-variant={variant}
      className={cn(
        "flex-none",
        card
          ? "rounded-[10px] outline-1 -outline-offset-1 outline-foreground/8 [overflow:clip]"
          : "[&+&]:shadow-[0_-1px_0_color-mix(in_oklab,var(--foreground)_6%,transparent)]",
        className,
      )}
    >
      <DiffFileHeader variant={variant} {...header} />
      {header.open && (
        <div
          data-slot="diff-file-body"
          className={cn(
            "nessa-text-2 [content-visibility:auto] [contain-intrinsic-size:auto_480px]",
            card ? "pb-1.5" : "pb-2.5",
            "[--diffs-gap-block:0px] [--diffs-dark-bg:var(--nessa-diff-file-surface,var(--card))] [--diffs-light-bg:var(--nessa-diff-file-surface,var(--card))] [--diffs-bg-context-override:var(--nessa-diff-file-surface,var(--card))]",
            "[--diffs-bg-addition-override:light-dark(color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_88%,var(--nessa-diff-addition)),color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_85%,var(--nessa-diff-addition)))] [--diffs-bg-deletion-override:light-dark(color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_88%,var(--nessa-diff-deletion)),color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_85%,var(--nessa-diff-deletion)))]",
            "[--diffs-bg-addition-number-override:light-dark(color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_90%,var(--nessa-diff-addition)),color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_86%,var(--nessa-diff-addition)))] [--diffs-bg-deletion-number-override:light-dark(color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_90%,var(--nessa-diff-deletion)),color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_86%,var(--nessa-diff-deletion)))]",
            "[--diffs-bg-addition-emphasis-override:light-dark(color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_80%,var(--nessa-diff-addition)),color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_76%,var(--nessa-diff-addition)))] [--diffs-bg-deletion-emphasis-override:light-dark(color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_80%,var(--nessa-diff-deletion)),color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_76%,var(--nessa-diff-deletion)))]",
          )}
        >
          {text.state === "loading" && skeleton}
          {text.state === "binary" && <DiffFileNote>Binary file, not shown.</DiffFileNote>}
          {text.state === "tooLarge" && (
            <DiffFileNote>Too large to show here (over {formatLimit(text.limit)}).</DiffFileNote>
          )}
          {text.state === "error" && <DiffFileNote tone="error">{text.message}</DiffFileNote>}
          {text.state === "ready" && (
            <LazyHighlighterBoundary
              fallback={<DiffFileNote tone="error">The diff could not be loaded.</DiffFileNote>}
            >
              <React.Suspense fallback={skeleton}>
                <DiffSurface
                  from={text.oldText ?? ""}
                  to={text.newText ?? ""}
                  name={name}
                  options={options}
                  {...(lines !== undefined && {
                    lines: { range: lines, side: header.status === "deleted" ? "old" : "new" },
                  })}
                />
              </React.Suspense>
            </LazyHighlighterBoundary>
          )}
        </div>
      )}
    </section>
  )
}

export { DiffCounts, DiffFile, DiffFileHeader }

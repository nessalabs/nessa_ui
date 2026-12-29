"use client"

/** @responsibility One changed file as a review surface: the Calm sticky header (fold, path, status, counts, Reviewed) over the file's diff drawn by Pierre's engine. */

import * as React from "react"
import type { DiffsThemeNames, ThemesType } from "@pierre/diffs"
import { ChevronRight } from "lucide-react"

import type { ChangedStatus } from "@/lib/change-types"
import { cn } from "@/lib/utils"
import { Checkbox } from "../checkbox"
import { DiffCounts } from "./diff-counts"
import { LazyHighlighterBoundary, useCodeBlockConfig } from "../code-block"
import { FileIcon } from "../file-tree/file-icon"
import { defaultDiffTheme, ToolCallDiffSurface } from "../tool-call"

/** What the host knows about a file's two texts. */
export type DiffFileText =
  | { state: "loading" }
  | { state: "ready"; oldText: string | null; newText: string | null }
  /** Only the changed lines, as unified-diff hunks. `cut` says why the end is missing. */
  | { state: "patch"; patch: string; cut?: string }
  /** There is nothing to draw, and why. */
  | { state: "absent"; message: string }
  | { state: "binary" }
  | { state: "tooLarge"; limit: number }
  | { state: "error"; message: string; retry?: () => void }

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
  /**
   * The file is far from the screen: draw no lines and hold this height for
   * the whole file, in CSS pixels. A file whose hidden lines the reader has
   * opened stays drawn, since those would close again.
   */
  restingHeight?: number
}

const statusWord: Readonly<Record<ChangedStatus, string | null>> = {
  added: "New",
  modified: null,
  deleted: "Deleted",
  renamed: "Renamed",
  submodule: "Submodule",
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
              "bg-[color:light-dark(color-mix(in_oklab,var(--nessa-diff-file-surface,var(--card))_97%,var(--foreground)),color-mix(in_oklab,var(--nessa-diff-file-surface,var(--card))_95%,var(--foreground)))]",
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
          "flex min-w-0 nessa-text-3",
        )}
      >
        <span className="min-w-0 shrink-[999] truncate text-muted-foreground">{path.slice(0, cut)}</span>
        <span
          className={cn(
            "min-w-0 truncate font-medium transition-colors duration-150",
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
              "text-[color:light-dark(var(--destructive),color-mix(in_oklab,var(--destructive)_70%,var(--muted-foreground)))]",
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

const surfaceCss = [
  ":host { --diffs-dark-bg: var(--nessa-diff-file-surface, var(--card)); --diffs-light-bg: var(--nessa-diff-file-surface, var(--card)); --diffs-bg-separator-override: color-mix(in oklab, var(--nessa-diff-file-surface, var(--card)) 95%, var(--foreground)); }",
  "[data-separator='line-info-basic'] { height: 28px; }",
].join("\n")

/** About how many lines the open file draws; one number holds its place whether it is skipped, waiting or drawn. */
function expectedLines(text: DiffFileText, changed: number, range?: { start: number; end: number }) {
  const all = text.state === "patch" ? text.patch.split("\n").length : changed + 6
  const asked = range === undefined ? all : range.end - range.start + 7
  return Math.min(all, asked, 2000)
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
  restingHeight,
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
      hunkSeparators: "line-info-basic" as const,
      lineDiffType: "word-alt" as const,
      themeType: mode,
      theme: theme as DiffsThemeNames | ThemesType,
      unsafeCSS: surfaceCss,
    }),
    [layout, mode, theme],
  )
  const changed = layout === "split" ? Math.max(header.additions, header.deletions) : header.additions + header.deletions
  const shows = text.state === "loading" || text.state === "ready" || text.state === "patch"
  const name = header.path.slice(header.path.lastIndexOf("/") + 1)
  const skeleton = (
    <div
      data-slot="diff-file-skeleton"
      aria-hidden="true"
      className="h-[calc(var(--nessa-diff-file-lines)*1.5em)]"
    >
      <div className="mx-3 h-full max-h-[60em] rounded-lg bg-muted/60 motion-safe:animate-pulse" />
    </div>
  )
  const card = variant === "card"
  const [expanded, setExpanded] = React.useState(false)
  const rests = restingHeight !== undefined && header.open && shows && !expanded
  return (
    <section
      data-slot="diff-file"
      data-path={header.path}
      data-open={header.open}
      data-variant={variant}
      data-resting={rests || undefined}
      style={rests ? { height: restingHeight } : undefined}
      onClickCapture={(event) => {
        const pressed = event.nativeEvent.composedPath()
        if (pressed.some((node) => node instanceof HTMLElement && node.matches("[data-expand-button], [data-unmodified-lines]"))) setExpanded(true)
      }}
      className={cn(
        "flex-none",
        card
          ? "rounded-[10px] outline-1 -outline-offset-1 outline-foreground/8 [overflow:clip]"
          : "[&+&]:shadow-[0_-1px_0_color-mix(in_oklab,var(--foreground)_6%,transparent)]",
        className,
      )}
    >
      <DiffFileHeader variant={variant} {...header} />
      {header.open && !rests && (
        <div
          data-slot="diff-file-body"
          style={{ "--nessa-diff-file-lines": shows ? expectedLines(text, changed, lines) : 2 } as React.CSSProperties}
          className={cn(
            "nessa-text-2 [content-visibility:auto] [contain-intrinsic-size:auto_calc(var(--nessa-diff-file-lines)*1.5em)] [[data-near]>&]:[content-visibility:visible]",
            card ? "pb-1.5" : "pb-2.5",
            "[--diffs-font-size:1em] [--diffs-line-height:1.5em]",
            "[--diffs-gap-block:0px] [--diffs-addition-base:var(--nessa-diff-addition)] [--diffs-deletion-base:var(--nessa-diff-deletion)]",
            "[--diffs-bg-addition-override:color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_55%,var(--nessa-diff-addition))] [--diffs-bg-deletion-override:color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_55%,var(--nessa-diff-deletion))]",
            "[--diffs-bg-addition-number-override:color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_60%,var(--nessa-diff-addition))] [--diffs-bg-deletion-number-override:color-mix(in_lab,var(--nessa-diff-file-surface,var(--card))_60%,var(--nessa-diff-deletion))]",
          )}
        >
          {text.state === "loading" && skeleton}
          {text.state === "binary" && <DiffFileNote>Binary file, not shown.</DiffFileNote>}
          {text.state === "absent" && <DiffFileNote>{text.message}</DiffFileNote>}
          {text.state === "tooLarge" && (
            <DiffFileNote>Too large to show here (over {formatLimit(text.limit)}).</DiffFileNote>
          )}
          {text.state === "error" && (
            <DiffFileNote tone="error">
              {text.message}
              {text.retry && (
                <button
                  type="button"
                  data-slot="diff-file-retry"
                  onClick={text.retry}
                  className="ms-2 rounded-md px-1.5 py-0.5 font-medium text-muted-foreground outline-none transition-colors duration-150 hover:bg-foreground/7 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Try again
                </button>
              )}
            </DiffFileNote>
          )}
          {(text.state === "ready" || text.state === "patch") && (
            <LazyHighlighterBoundary
              fallback={<DiffFileNote tone="error">The diff could not be loaded.</DiffFileNote>}
            >
              <React.Suspense fallback={skeleton}>
                <ToolCallDiffSurface
                  {...(text.state === "patch"
                    ? { from: "", to: "", patch: text.patch }
                    : { from: text.oldText ?? "", to: text.newText ?? "" })}
                  name={name}
                  options={options}
                  {...(lines !== undefined && {
                    lines: { range: lines, side: header.status === "deleted" ? "old" : "new" },
                  })}
                />
              </React.Suspense>
            </LazyHighlighterBoundary>
          )}
          {text.state === "patch" && text.cut !== undefined && <DiffFileNote>{text.cut}</DiffFileNote>}
        </div>
      )}
    </section>
  )
}

export { DiffFile, DiffFileHeader }

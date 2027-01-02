"use client"

/** @responsibility The whole change review: Overview, Guide and Diff over one fold state, one Reviewed count and one layout choice, handed to the host as a toolbar, a sidebar and a main area to place. */

import * as React from "react"

import { DiffCounts, type DiffFileText } from "@/components/diff-file"
import { FileTree } from "@/components/file-tree"
import { SegmentedControl, SegmentedControlOption } from "@/components/segmented-control"
import type { ChangedFile, ChangeGuide } from "@/lib/change-types"
import { cn } from "@/lib/utils"
import { ChangeDiffView } from "./change-diff-view"
import { ChangeGuideView, type GuideOffer } from "./change-guide-view"
import { ChangeOverview, type ChangeIntro, type ChangeRepository, type ChangeTotals } from "./change-overview"
import { bringToTop, foldKeepingPlace, foldsFor, plural, stuckSection, useFoldState, useTextRequests } from "./review-shared"

export type ChangeReviewMode = "overview" | "guide" | "diff"

export interface ChangesViewFrame {
  toolbar: React.ReactNode
  /** The file tree; `null` outside Diff, where the host shows no sidebar or toggle. */
  sidebar: React.ReactNode | null
  main: React.ReactNode
}

export interface ChangesViewHandle {
  /** Switches to Diff, unfolds the file and scrolls to it. */
  reveal(path: string): void
}

export interface ChangesViewProps {
  repository: ChangeRepository
  totals: ChangeTotals
  files: readonly ChangedFile[]
  guide: ChangeGuide | null
  guideStale: boolean
  /** The change in its author's words: Overview shows it, with every file, while there is no guide. */
  intro?: ChangeIntro
  /** Replaces what Guide says while there is no guide or it is out of date, and may offer to write it. */
  guideOffer?: GuideOffer
  /** Puts folders that hold only one folder on one row of the file tree. */
  joinFolders?: boolean
  /** The list stops short of every changed file; the view says "Some files are not listed". */
  truncated: boolean
  /** The host's cache of file texts; a missing path has not been asked for yet. */
  texts: ReadonlyMap<string, DiffFileText>
  /** Called from an effect with open files coming into view whose text is missing from `texts`. */
  onNeedTexts(paths: readonly string[]): void
  reviewed: ReadonlySet<string>
  onReviewedChange(path: string, reviewed: boolean): void
  mode: ChangeReviewMode
  onModeChange(mode: ChangeReviewMode): void
  /** Leaves out the choice of Overview, Guide and Diff, for a change that only has a diff. */
  hideModes?: boolean
  /** What the change covers, at the start of the toolbar. */
  scope?: React.ReactNode
  /** What the host shows after the last file of Diff. */
  afterFiles?: React.ReactNode
  layout: "unified" | "split"
  onLayoutChange(layout: "unified" | "split"): void
  children(frame: ChangesViewFrame): React.ReactNode
  ref?: React.Ref<ChangesViewHandle>
}

type Pending = { kind: "reveal"; path: string; from: ChangeReviewMode } | { kind: "part"; key: string; from: ChangeReviewMode } | null

const optionClass = "h-6.5 px-3 nessa-text-2 font-medium"
const textButtonClass =
  "shrink-0 rounded-md px-2 py-1 nessa-text-2 whitespace-nowrap font-medium text-muted-foreground outline-none transition-[color,background-color,opacity] duration-150 hover:bg-foreground/7 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"

/**
 * The change review as one controlled unit. The host owns the mode, the
 * layout, the Reviewed marks and the file texts; ChangesView owns which
 * files are folded in each mode, so marking a file reviewed folds it
 * everywhere. It renders nothing itself: `children` receives the toolbar,
 * the sidebar (Diff only) and the main area to place in a FocusView or any
 * other frame.
 */
function ChangesView({
  repository,
  totals,
  files,
  guide,
  guideStale,
  intro,
  guideOffer,
  joinFolders = false,
  truncated,
  texts,
  onNeedTexts,
  reviewed,
  onReviewedChange,
  mode,
  onModeChange,
  hideModes = false,
  scope,
  afterFiles,
  layout,
  onLayoutChange,
  children,
  ref,
}: ChangesViewProps) {
  const [foldState, dispatch] = useFoldState(reviewed)
  const requests = useTextRequests(texts, onNeedTexts)
  const guideFolds = React.useMemo(() => foldsFor(foldState, dispatch, "guide"), [foldState, dispatch])
  const diffFolds = React.useMemo(() => foldsFor(foldState, dispatch, "diff"), [foldState, dispatch])
  const [visited, setVisited] = React.useState<ReadonlySet<ChangeReviewMode>>(() => new Set([mode]))
  if (!visited.has(mode)) setVisited(new Set(visited).add(mode))
  const [pending, setPending] = React.useState<Pending>(null)
  const [selected, setSelected] = React.useState<string | null>(null)
  const guideScroller = React.useRef<HTMLDivElement | null>(null)
  const diffScroller = React.useRef<HTMLDivElement | null>(null)
  const paths = React.useMemo(() => files.map((file) => file.path), [files])
  const status = React.useMemo(() => files.map((file) => ({ path: file.path, status: file.status })), [files])

  const reveal = React.useCallback(
    (path: string) => {
      dispatch({ type: "setOpen", mode: "diff", path, open: true })
      setSelected(path)
      setPending({ kind: "reveal", path, from: mode })
      if (mode !== "diff") onModeChange("diff")
    },
    [dispatch, mode, onModeChange],
  )
  React.useImperativeHandle(ref, () => ({ reveal }), [reveal])

  React.useEffect(() => {
    if (pending === null) return
    const target = pending.kind === "reveal" ? "diff" : "guide"
    if (mode !== target) {
      if (mode !== pending.from) setPending(null)
      return
    }
    const box = target === "diff" ? diffScroller.current : guideScroller.current
    if (!box) return
    const frame = requestAnimationFrame(() => {
      if (pending.kind === "part") {
        const part = box.querySelector<HTMLElement>(`[data-slot=change-guide-part][data-part="${pending.key}"]`)
        if (part) box.scrollTop = part.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
      } else {
        const section = box.querySelector<HTMLElement>(`[data-slot=diff-file][data-path="${CSS.escape(pending.path)}"]`)
        if (section) bringToTop(box, section, 4)
      }
      setPending(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [pending, mode])

  const done = files.reduce((count, file) => count + (reviewed.has(file.path) ? 1 : 0), 0)
  const anyDiffOpen = diffFolds.anyOpen(paths)
  const inDiff = mode === "diff"
  const canFoldAll = inDiff && files.length > 0
  const inReview = mode !== "overview"

  const toolbar = (
    <div data-slot="changes-view-toolbar" data-mode={mode} className="@container flex w-full min-w-0 items-center gap-3 ps-2">
      {scope}
      {hideModes ? null : (
        <SegmentedControl
          variant="glass"
          aria-label="Review mode"
          value={mode}
          onValueChange={(value) => onModeChange(value as ChangeReviewMode)}
        >
          <SegmentedControlOption value="overview" className={optionClass}>Overview</SegmentedControlOption>
          <SegmentedControlOption value="guide" className={optionClass}>Guide</SegmentedControlOption>
          <SegmentedControlOption value="diff" className={optionClass}>Diff</SegmentedControlOption>
        </SegmentedControl>
      )}
      <button
        type="button"
        aria-hidden={!canFoldAll || undefined}
        tabIndex={canFoldAll ? undefined : -1}
        onClick={() => {
          const stuck = stuckSection(diffScroller.current)
          const apply = () => diffFolds.setAll(paths, !anyDiffOpen)
          if (anyDiffOpen && stuck !== null) foldKeepingPlace(diffScroller.current, stuck, 0, apply)
          else apply()
        }}
        className={cn(textButtonClass, !canFoldAll && "pointer-events-none opacity-0")}
      >
        {anyDiffOpen ? "Collapse all" : "Expand all"}
      </button>
      <span className="flex-1" />
      <span
        data-slot="changes-view-progress"
        aria-hidden={!inReview || undefined}
        title={`${done} of ${plural(files.length, "file")} reviewed`}
        className={cn(
          "min-w-0 truncate nessa-text-2 text-muted-foreground tabular-nums transition-opacity duration-150 @max-[30rem]:hidden",
          !inReview && "opacity-0",
        )}
      >
        {done}/{files.length}
      </span>
      <SegmentedControl
        variant="glass"
        aria-label="Diff layout"
        aria-hidden={!inReview || undefined}
        value={layout}
        onValueChange={(value) => onLayoutChange(value as "unified" | "split")}
        className={cn("transition-opacity duration-150", !inReview && "pointer-events-none opacity-0")}
      >
        <SegmentedControlOption value="unified" tabIndex={inReview ? undefined : -1} className={optionClass}>
          Unified
        </SegmentedControlOption>
        <SegmentedControlOption value="split" tabIndex={inReview ? undefined : -1} className={optionClass}>
          Split
        </SegmentedControlOption>
      </SegmentedControl>
    </div>
  )

  const sidebar = inDiff ? (
    <div data-slot="changes-view-sidebar" className="flex h-full min-h-0 flex-col">
      <p className="mx-2 mt-0.5 mb-2 flex items-center gap-2.5 nessa-text-3 text-muted-foreground">
        {plural(totals.files, "file")}
        <DiffCounts additions={totals.additions} deletions={totals.deletions} />
      </p>
      <FileTree
        className="min-h-0 flex-1"
        paths={paths}
        status={status}
        selected={selected}
        onSelect={reveal}
        label="Changed files"
        joinFolders={joinFolders}
        stickyFolders
      />
    </div>
  ) : null

  const main = (
    <div data-slot="changes-view-main" data-mode={mode} className="relative h-full min-h-0">
      {visited.has("overview") && (
        <ChangeOverview
          hidden={mode !== "overview"}
          repository={repository}
          totals={totals}
          files={files}
          guide={guide}
          guideStale={guideStale}
          truncated={truncated}
          {...(intro && { intro })}
          {...(guideOffer && { guideOffer })}
          onOpenFile={reveal}
          onOpenPart={(part) => {
            setPending({ kind: "part", key: String(part), from: mode })
            onModeChange("guide")
          }}
        />
      )}
      {visited.has("guide") && (
        <ChangeGuideView
          ref={guideScroller}
          hidden={mode !== "guide"}
          files={files}
          guide={guide}
          guideStale={guideStale}
          {...(guideOffer && { guideOffer })}
          texts={texts}
          onNeedTexts={onNeedTexts}
          reviewed={reviewed}
          onReviewedChange={onReviewedChange}
          layout={layout}
          folds={guideFolds}
          requests={requests}
          truncated={truncated}
        />
      )}
      {visited.has("diff") && (
        <ChangeDiffView
          ref={diffScroller}
          hidden={mode !== "diff"}
          files={files}
          texts={texts}
          onNeedTexts={onNeedTexts}
          reviewed={reviewed}
          onReviewedChange={onReviewedChange}
          layout={layout}
          truncated={truncated}
          afterFiles={afterFiles}
          folds={diffFolds}
          requests={requests}
        />
      )}
    </div>
  )

  return <>{children({ toolbar, sidebar, main })}</>
}

export { ChangesView }

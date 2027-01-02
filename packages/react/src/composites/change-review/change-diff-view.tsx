"use client"

/** @responsibility Every changed file of a change, one after another under Calm sticky headers, with each file's fold and Reviewed mark. */

import * as React from "react"

import { DiffFile, type DiffFileText } from "@/components/diff-file"
import { tableScrollbarClassName } from "@/components/table"
import type { ChangedFile } from "@/lib/change-types"
import { useComposedRefs } from "@/lib/compose"
import { cn } from "@/lib/utils"
import { foldKeepingPlace, useHeldPlace, useNeedTexts, useOwnFolds, useOwnTextRequests, useRestingHeights, type ChangeFolds, type TextRequests } from "./review-shared"

export interface ChangeDiffViewProps extends Omit<React.ComponentProps<"div">, "children"> {
  files: readonly ChangedFile[]
  texts: ReadonlyMap<string, DiffFileText>
  /** Called from an effect with open files coming into view whose text the host has not been asked for. */
  onNeedTexts(paths: readonly string[]): void
  reviewed: ReadonlySet<string>
  onReviewedChange(path: string, reviewed: boolean): void
  layout: "unified" | "split"
  /** Shows "Some files are not listed" above the files. */
  truncated?: boolean
  /** What the host shows after the last file, in the same scroller. */
  afterFiles?: React.ReactNode
  /** Fold control shared with other modes; the view keeps its own when absent. */
  folds?: ChangeFolds
  /** Text requests shared with other modes, so a file is asked for once; the view keeps its own when absent. */
  requests?: TextRequests
}

const loading: DiffFileText = { state: "loading" }
const binary: DiffFileText = { state: "binary" }

interface DiffRowProps {
  file: ChangedFile
  text: DiffFileText
  layout: "unified" | "split"
  open: boolean
  reviewed: boolean
  restingHeight: number | undefined
  onOpen(path: string, open: boolean): void
  onReviewed(path: string, reviewed: boolean): void
}

const DiffRow = /* @__PURE__ */ React.memo(function DiffRow({ file, text, layout, open, reviewed, restingHeight, onOpen, onReviewed }: DiffRowProps) {
  return (
    <DiffFile
      path={file.path}
      oldPath={file.oldPath}
      status={file.status}
      additions={file.additions}
      deletions={file.deletions}
      text={text}
      layout={layout}
      open={open}
      onOpenChange={(next) => onOpen(file.path, next)}
      reviewed={reviewed}
      onReviewedChange={(next) => onReviewed(file.path, next)}
      {...(restingHeight !== undefined && { restingHeight })}
    />
  )
})

/** The Diff mode on its own: a scroller of every file, all open at first; marking one reviewed folds it. */
function ChangeDiffView({
  files,
  texts,
  onNeedTexts,
  reviewed,
  onReviewedChange,
  layout,
  truncated = false,
  afterFiles,
  folds: givenFolds,
  requests: givenRequests,
  className,
  ref,
  ...props
}: ChangeDiffViewProps) {
  const folds = useOwnFolds("diff", givenFolds, reviewed)
  const scroller = React.useRef<HTMLDivElement | null>(null)
  const composed = useComposedRefs(ref, scroller)
  const requests = useOwnTextRequests(givenRequests, texts, onNeedTexts)
  const openSections = files
    .filter((file) => !file.binary && folds.isOpen(file.path))
    .map((file) => file.path)
    .join("\n")
  useNeedTexts(scroller, texts, requests, openSections)
  const paths = React.useMemo(() => files.map((file) => file.path), [files])
  const restingHeight = useRestingHeights(scroller, paths, texts)
  useHeldPlace(scroller, paths)
  // One text arriving draws again only its own file: the callbacks stay the
  // same and read what they need when they are called.
  const latest = React.useRef({ folds, onReviewedChange })
  React.useLayoutEffect(() => {
    latest.current = { folds, onReviewedChange }
  })
  const onOpen = React.useCallback((path: string, open: boolean) => {
    const set = () => latest.current.folds.setOpen(path, open)
    if (open) set()
    else foldKeepingPlace(scroller.current, path, 0, set)
  }, [])
  const onReviewed = React.useCallback(
    (path: string, next: boolean) =>
      foldKeepingPlace(scroller.current, path, 0, () => latest.current.onReviewedChange(path, next)),
    [],
  )
  return (
    <div
      ref={composed}
      data-slot="change-diff-view"
      className={cn("relative h-full min-h-0 overflow-y-auto px-5 pb-6", tableScrollbarClassName, className)}
      {...props}
    >
      {truncated && (
        <p className="px-1 pb-2 nessa-text-2 text-muted-foreground">Some files are not listed.</p>
      )}
      <div className="flex flex-col">
        {files.map((file) => (
          <DiffRow
            key={file.path}
            file={file}
            text={file.binary ? binary : (texts.get(file.path) ?? loading)}
            layout={layout}
            open={folds.isOpen(file.path)}
            reviewed={reviewed.has(file.path)}
            restingHeight={restingHeight(file.path)}
            onOpen={onOpen}
            onReviewed={onReviewed}
          />
        ))}
      </div>
      {afterFiles}
    </div>
  )
}

export { ChangeDiffView }

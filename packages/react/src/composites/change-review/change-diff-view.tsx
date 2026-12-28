"use client"

/** @responsibility Every changed file of a change, one after another under Calm sticky headers, with each file's fold and Reviewed mark. */

import * as React from "react"

import { DiffFile, type DiffFileText } from "@/components/diff-file"
import { tableScrollbarClassName } from "@/components/table"
import type { ChangedFile } from "@/lib/change-types"
import { useComposedRefs } from "@/lib/compose"
import { cn } from "@/lib/utils"
import { foldKeepingPlace, useNeedTexts, useOwnFolds, useOwnTextRequests, type ChangeFolds, type TextRequests } from "./review-shared"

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
  /** Fold control shared with other modes; the view keeps its own when absent. */
  folds?: ChangeFolds
  /** Text requests shared with other modes, so a file is asked for once; the view keeps its own when absent. */
  requests?: TextRequests
}

const loading: DiffFileText = { state: "loading" }

/** The Diff mode on its own: a scroller of every file, all open at first; marking one reviewed folds it. */
function ChangeDiffView({
  files,
  texts,
  onNeedTexts,
  reviewed,
  onReviewedChange,
  layout,
  truncated = false,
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
  return (
    <div
      ref={composed}
      data-slot="change-diff-view"
      className={cn("h-full min-h-0 overflow-y-auto px-5 pb-6", tableScrollbarClassName, className)}
      {...props}
    >
      {truncated && (
        <p className="px-1 pb-2 nessa-text-2 text-muted-foreground">Some files are not listed.</p>
      )}
      <div className="flex flex-col">
        {files.map((file) => (
          <DiffFile
            key={file.path}
            path={file.path}
            oldPath={file.oldPath}
            status={file.status}
            additions={file.additions}
            deletions={file.deletions}
            text={file.binary ? { state: "binary" } : (texts.get(file.path) ?? loading)}
            layout={layout}
            open={folds.isOpen(file.path)}
            onOpenChange={(open) =>
              open
                ? folds.setOpen(file.path, true)
                : foldKeepingPlace(scroller.current, file.path, 0, () => folds.setOpen(file.path, false))
            }
            reviewed={reviewed.has(file.path)}
            onReviewedChange={(next) => foldKeepingPlace(scroller.current, file.path, 0, () => onReviewedChange(file.path, next))}
          />
        ))}
      </div>
    </div>
  )
}

export { ChangeDiffView }

"use client"

/** @responsibility The change at a glance: where it is, the agent's title, summary and points, the before and after flow, and the Guide's parts to start reading from. */

import * as React from "react"
import { ChevronRight } from "lucide-react"

import { DiffCounts } from "@/components/diff-file"
import { SequenceDiagram } from "@/components/sequence-diagram"
import { tableScrollbarClassName } from "@/components/table"
import { FileIcon } from "@/components/file-tree/file-icon"
import type { ChangedFile, ChangeGuide } from "@/lib/change-types"
import { cn } from "@/lib/utils"
import { GuideEmpty, GuideStaleNote, type GuideOffer } from "./change-guide-view"
import { shownGuide } from "./guide-model"
import { InlineText, Paragraphs, plural } from "./review-shared"

export interface ChangeRepository {
  name: string
  branch: string | null
  baseRef: string | null
}

export interface ChangeTotals {
  files: number
  additions: number
  deletions: number
}

export interface ChangeIntro {
  title: string
  body: React.ReactNode
}

export interface ChangeOverviewProps extends Omit<React.ComponentProps<"div">, "children"> {
  repository: ChangeRepository
  totals: ChangeTotals
  files: readonly ChangedFile[]
  guide: ChangeGuide | null
  guideStale: boolean
  truncated?: boolean
  /** The change in its author's words, shown with every file while there is no guide. */
  intro?: ChangeIntro
  /** Opens a file of the list shown with `intro`. */
  onOpenFile?(path: string): void
  /** Opens a Guide part: its index among the parts shown, or `"smaller"`. */
  onOpenPart?(part: number | "smaller"): void
  /** Replaces what is said while there is no guide, or while it is out of date. */
  guideOffer?: GuideOffer
}

/** The Overview mode on its own, in a centred reading column. */
function ChangeOverview({
  repository,
  totals,
  files,
  guide,
  guideStale,
  truncated = false,
  intro,
  onOpenFile,
  onOpenPart,
  guideOffer,
  className,
  ...props
}: ChangeOverviewProps) {
  const shown = React.useMemo(() => (guide === null ? null : shownGuide(guide, files, guideStale)), [guide, files, guideStale])
  const coreCount = shown?.parts.filter((part) => part.kind === "core").length ?? 0
  const flow = shown?.overview.flow
  const sides = flow?.before !== undefined && flow.after !== undefined ? { before: flow.before, after: flow.after } : null
  const meta = (
    <p
      data-slot="change-overview-meta"
      className="m-0 mt-2 flex flex-wrap items-center gap-1.5 nessa-text-2 text-muted-foreground"
    >
      <span>{repository.name}</span>
      {(repository.branch !== null || repository.baseRef !== null) && <span aria-hidden="true">·</span>}
      {repository.baseRef !== null && <span>{repository.baseRef}</span>}
      {repository.baseRef !== null && repository.branch !== null && (
        <span>
          <span aria-hidden="true">←</span>
          <span className="sr-only">from</span>
        </span>
      )}
      {repository.branch !== null && <span className="font-mono text-[0.92em]">{repository.branch}</span>}
      <span aria-hidden="true">·</span>
      <span>{plural(totals.files, "file")}</span>
      <DiffCounts additions={totals.additions} deletions={totals.deletions} className="gap-1" />
      {truncated && <span>· Some files are not listed</span>}
    </p>
  )
  return (
    <div
      data-slot="change-overview"
      className={cn("relative h-full min-h-0 overflow-y-auto px-5", tableScrollbarClassName, className)}
      {...props}
    >
      {shown === null && intro !== undefined ? (
        <article data-slot="change-overview-intro" className="mx-auto max-w-[760px] px-2 pt-7 pb-18">
          <h2 className="m-0 nessa-text-7 font-semibold text-balance text-foreground">{intro.title}</h2>
          {meta}
          <div className="mt-5.5">{intro.body}</div>
          <h3 className="m-0 mt-9 mb-3 nessa-text-2 font-medium tracking-[0.02em] text-muted-foreground">
            Changed files
          </h3>
          <ul className="m-0 list-none overflow-hidden rounded-xl p-0 inset-ring inset-ring-foreground/7">
            {files.map((file) => {
              const cut = file.path.lastIndexOf("/") + 1
              return (
                <li
                  key={file.path}
                  className="[&+&]:shadow-[0_-1px_0_color-mix(in_oklab,var(--foreground)_6%,transparent)]"
                >
                  <button
                    type="button"
                    data-slot="change-overview-file"
                    title={file.path}
                    disabled={onOpenFile === undefined}
                    onClick={() => onOpenFile?.(file.path)}
                    className="flex h-9 w-full items-center gap-2.5 px-3.5 text-left nessa-text-3 text-foreground outline-none transition-colors duration-150 enabled:hover:bg-foreground/4 focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <FileIcon path={file.path} className="size-3" />
                    <span className="flex min-w-0 flex-1">
                      <span className="min-w-0 shrink-[999] truncate text-muted-foreground">{file.path.slice(0, cut)}</span>
                      <span className="min-w-0 truncate font-medium">{file.path.slice(cut)}</span>
                    </span>
                    <DiffCounts additions={file.additions} deletions={file.deletions} />
                  </button>
                </li>
              )
            })}
          </ul>
        </article>
      ) : shown === null ? (
        <GuideEmpty truncated={truncated} {...(guideOffer && { offer: guideOffer })} />
      ) : (
        <article className="mx-auto max-w-[760px] px-2 pt-7 pb-18">
          {shown.stale && <GuideStaleNote className="mb-3" {...(guideOffer && { offer: guideOffer })} />}
          <h2 className="m-0 nessa-text-8 font-semibold text-foreground">
            {shown.overview.title}
          </h2>
          {meta}
          <Paragraphs
            text={shown.overview.summary}
            className="m-0 mt-5.5 nessa-text-4 leading-[1.65] text-pretty text-foreground/88"
          />
          {shown.overview.points.length > 0 && (
            <ul className="m-0 mt-3.5 grid list-disc gap-1.5 ps-4.5 nessa-text-4 leading-[1.6] text-foreground/80 marker:text-muted-foreground">
              {shown.overview.points.map((point, i) => (
                <li key={i}>
                  <InlineText text={point} />
                </li>
              ))}
            </ul>
          )}
          <h3 className="m-0 mt-9 mb-3 nessa-text-2 font-medium tracking-[0.02em] text-muted-foreground">How it works</h3>
          {sides === null ? (
            <Paragraphs
              text={flow?.unchanged ?? ""}
              className="m-0 nessa-text-4 leading-[1.6] text-foreground/80"
            />
          ) : (
            <div className="grid gap-3">
              {(["before", "after"] as const).map((side) => (
                <figure
                  key={side}
                  className="m-0 rounded-xl bg-foreground/[0.025] px-4 pt-3.5 pb-2.5 inset-ring inset-ring-foreground/7"
                >
                  <figcaption className="mb-2 nessa-text-2 font-medium text-muted-foreground">
                    {side === "before" ? "Before" : "After"}
                  </figcaption>
                  <SequenceDiagram
                    sequence={sides[side]}
                    label={side === "before" ? "How it worked before the change" : "How it works after the change"}
                  />
                </figure>
              ))}
            </div>
          )}
          <h3 className="m-0 mt-9 mb-3 nessa-text-2 font-medium tracking-[0.02em] text-muted-foreground">
            {coreCount > 0 ? `Read it in ${plural(coreCount, "part")}` : "Read it"}
          </h3>
          <ol className="m-0 list-none overflow-hidden rounded-xl p-0 inset-ring inset-ring-foreground/7">
            {shown.parts.map((part, index) => (
              <li
                key={part.kind === "smaller" ? "smaller" : index}
                className="[&+&]:shadow-[0_-1px_0_color-mix(in_oklab,var(--foreground)_6%,transparent)]"
              >
                <button
                  type="button"
                  data-slot="change-overview-part"
                  onClick={() => onOpenPart?.(part.kind === "smaller" ? "smaller" : index)}
                  className="flex w-full items-center gap-3 px-3.5 py-3 text-left nessa-text-4 text-foreground outline-none transition-colors duration-150 hover:bg-foreground/4 focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="font-mono nessa-text-2 text-muted-foreground tabular-nums">
                    {part.kind === "smaller" ? "··" : String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="flex-1">{part.title}</span>
                  <span className="nessa-text-2 text-muted-foreground">{plural(part.files.length, "file")}</span>
                  <ChevronRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ol>
        </article>
      )}
    </div>
  )
}

export { ChangeOverview }

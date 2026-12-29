"use client"

/** @responsibility The change told as a story: each Guide part's sticky story column beside that part's diffs, ending with the smaller changes grouped under labels. */

import * as React from "react"
import { Check } from "lucide-react"

import { Button } from "@/components/button"
import { DiffCounts, DiffFile, type DiffFileText } from "@/components/diff-file"
import { FileIcon } from "@/components/file-tree/file-icon"
import { tableScrollbarClassName } from "@/components/table"
import type { ChangedFile, ChangeGuide } from "@/lib/change-types"
import { useComposedRefs } from "@/lib/compose"
import { cn } from "@/lib/utils"
import { shownGuide, type GuideFile, type ShownPart } from "./guide-model"
import { bringToTop, foldKeepingPlace, Paragraphs, plural, stuckSection, useNeedTexts, useOwnFolds, useOwnTextRequests, type ChangeFolds, type TextRequests } from "./review-shared"

export interface ChangeGuideViewProps extends Omit<React.ComponentProps<"div">, "children"> {
  files: readonly ChangedFile[]
  guide: ChangeGuide | null
  /** The guide was written for an earlier version of the change: say so and show whole files. */
  guideStale: boolean
  texts: ReadonlyMap<string, DiffFileText>
  onNeedTexts(paths: readonly string[]): void
  reviewed: ReadonlySet<string>
  onReviewedChange(path: string, reviewed: boolean): void
  layout: "unified" | "split"
  folds?: ChangeFolds
  /** Text requests shared with other modes, so a file is asked for once; the view keeps its own when absent. */
  requests?: TextRequests
  /** Replaces what is said while there is no guide, or while it is out of date. */
  guideOffer?: GuideOffer
  /** Shows "Some files are not listed" above the guide. */
  truncated?: boolean
}

const shownRows = 5
const spyOffset = 48
const loading: DiffFileText = { state: "loading" }

function partKey(part: ShownPart, index: number) {
  return part.kind === "smaller" ? "smaller" : String(index)
}

/** What the host says where there is no guide or an out of date one, and what the reader can do about it. */
export interface GuideOffer {
  /** Stands over the message where no guide is shown; "No guide yet" unless given. */
  title?: string
  message: string
  /** The first is the one offered; the others stand quietly beside it. */
  actions?: readonly { label: string; onPress(): void }[]
}

// Keyed by place: a pressed button that turns into another keeps the focus. The
// rest of that press, a double click or a held key, is not a press of the other.
function OfferButtons({ actions }: { actions: NonNullable<GuideOffer["actions"]> }) {
  return actions.map((action, index) => (
    <Button
      key={index}
      variant={index === 0 ? "tinted" : "ghost"}
      size="sm"
      onKeyDown={(event) => {
        if (event.repeat) event.preventDefault()
      }}
      onClick={(event) => {
        if (event.detail <= 1) action.onPress()
      }}
    >
      {action.label}
    </Button>
  ))
}

/** Says there is no guide yet; Overview and Guide both show it. */
function GuideEmpty({ truncated = false, offer }: { truncated?: boolean; offer?: GuideOffer }) {
  return (
    <div
      data-slot="change-guide-empty"
      className="flex h-full flex-col items-center justify-center gap-1.5 px-8 pb-20 text-center"
    >
      <p className="m-0 nessa-text-5 font-semibold text-foreground">{offer?.title ?? "No guide yet"}</p>
      <p role="status" className="m-0 max-w-[46ch] nessa-text-3 text-balance leading-[1.55] text-muted-foreground">
        {offer?.message ?? "The agent has not written a guide for this change. Diff shows every file."}
      </p>
      {offer?.actions && (
        <div className="mt-2.5 flex flex-wrap justify-center gap-2">
          <OfferButtons actions={offer.actions} />
        </div>
      )}
      {truncated && <p className="m-0 nessa-text-2 text-muted-foreground">Some files are not listed.</p>}
    </div>
  )
}

/** One quiet line over a guide written for an earlier version of the change. */
function GuideStaleNote({ className, offer }: { className?: string; offer?: GuideOffer }) {
  return (
    <div data-slot="change-guide-stale" className={cn("flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1", className)}>
      <p role="status" className="m-0 nessa-text-2 text-muted-foreground">
        {offer?.message ?? "Written for an earlier version of this change."}
      </p>
      {offer?.actions && <OfferButtons actions={offer.actions} />}
    </div>
  )
}

interface FileRowProps {
  entry: GuideFile
  reviewed: boolean
  current: boolean
  onJump(path: string): void
  folded?: boolean
}

function FileRow({ entry, reviewed, current, onJump, folded = false }: FileRowProps) {
  const path = entry.file.path
  const cut = path.lastIndexOf("/") + 1
  return (
    <li className={cn("min-w-0", folded && "hidden")}>
      <button
        type="button"
        data-slot="change-guide-file"
        data-current={current || undefined}
        onClick={() => onJump(path)}
        className={cn(
          "flex h-8 w-full min-w-0 items-center gap-2 rounded-lg bg-foreground/3 px-2.5 text-left nessa-text-2 text-foreground outline-none",
          "transition-colors duration-150 hover:bg-foreground/6 focus-visible:outline-2 focus-visible:outline-ring",
          "data-current:bg-foreground/7",
        )}
      >
        <FileIcon path={path} className="size-3" />
        <span className="font-medium whitespace-nowrap">{path.slice(cut)}</span>
        <span className="min-w-0 truncate nessa-text-1 text-muted-foreground">{path.slice(0, Math.max(cut - 1, 0))}</span>
        <span className="flex-1" />
        <DiffCounts additions={entry.file.additions} deletions={entry.file.deletions} className="nessa-text-1" />
        <Check
          aria-label={reviewed ? "Reviewed" : undefined}
          aria-hidden={reviewed ? undefined : true}
          className={cn(
            "size-3 shrink-0 transition-colors duration-150",
            reviewed ? "text-foreground" : "text-transparent",
          )}
        />
      </button>
    </li>
  )
}

interface PartProps {
  part: ShownPart
  index: number
  coreCount: number
  folds: ChangeFolds
  reviewed: ReadonlySet<string>
  current: string | null
  texts: ReadonlyMap<string, DiffFileText>
  layout: "unified" | "split"
  scroller: React.RefObject<HTMLDivElement | null>
  onReviewedChange(path: string, reviewed: boolean): void
}

function GuidePartSection({
  part,
  index,
  coreCount,
  folds,
  reviewed,
  current,
  texts,
  layout,
  scroller,
  onReviewedChange,
}: PartProps) {
  const [expanded, setExpanded] = React.useState(false)
  const paths = part.files.map((entry) => entry.file.path)
  const done = paths.filter((path) => reviewed.has(path)).length
  const rest = part.groups?.find((group) => group.rest)
  const longList = part.kind === "core" ? part.files : (rest?.files ?? [])
  const big = longList.length > shownRows
  const anyOpen = folds.anyOpen(paths)
  const section = React.useRef<HTMLElement | null>(null)
  const jump = (path: string) => {
    const box = scroller.current
    const target = section.current?.querySelector<HTMLElement>(`[data-slot=diff-file][data-path="${CSS.escape(path)}"]`)
    folds.setOpen(path, true)
    if (box && target) bringToTop(box, target, 12)
  }
  const rows = (entries: readonly GuideFile[], foldsLong = false) =>
    entries.map((entry, row) => (
      <FileRow
        key={entry.file.path}
        folded={foldsLong && big && !expanded && row >= shownRows}
        entry={entry}
        reviewed={reviewed.has(entry.file.path)}
        current={current === entry.file.path}
        onJump={jump}
      />
    ))
  return (
    <section
      ref={section}
      data-slot="change-guide-part"
      data-part={partKey(part, index)}
      aria-label={part.title}
      className="grid grid-cols-[minmax(0,32%)_minmax(0,1fr)] gap-8 px-1 pt-7 pb-16 [&+&]:shadow-[0_-1px_0_color-mix(in_oklab,var(--foreground)_6%,transparent)]"
    >
      <div
        data-slot="change-guide-story"
        className="sticky top-5 max-h-[calc(100vh-150px)] min-w-0 self-start overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <p className="m-0 font-mono nessa-text-2 text-muted-foreground tabular-nums">
          {part.kind === "smaller"
            ? "Also changed"
            : `${String(index + 1).padStart(2, "0")} / ${String(coreCount).padStart(2, "0")}`}
        </p>
        <h3
          className={cn(
            "m-0 mt-1.5 nessa-text-6 leading-[1.3] font-semibold tracking-[-0.01em] text-foreground",
            part.kind === "smaller" && "text-foreground/85",
          )}
        >
          {part.title}
        </h3>
        <Paragraphs
          text={part.body}
          className="m-0 mt-3.5 nessa-text-4 leading-[1.65] text-pretty text-foreground/84"
        />
        <div className="mt-5 mb-1.5 flex items-center gap-1.5 nessa-text-2 text-muted-foreground tabular-nums">
          <span>{plural(paths.length, "file")}</span>
          {paths.length > 1 && (
            <span title={`${done} of ${paths.length} reviewed`}>
              · {done}/{paths.length}
            </span>
          )}
          <span className="flex-1" />
          {paths.length > 1 && (
            <button
              type="button"
              onClick={() => {
                const stuck = stuckSection(scroller.current)
                const apply = () => folds.setAll(paths, !anyOpen)
                if (anyOpen && stuck !== null && paths.includes(stuck)) foldKeepingPlace(scroller.current, stuck, 12, apply)
                else apply()
              }}
              className="rounded-md px-2 py-1 nessa-text-2 font-medium text-muted-foreground outline-none transition-colors duration-150 hover:bg-foreground/7 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              {anyOpen ? "Collapse all" : "Expand all"}
            </button>
          )}
        </div>
        <ul
          data-slot="change-guide-files"
          data-big={big || undefined}
          data-expanded={(big && expanded) || undefined}
          className={cn(
            "m-0 grid list-none gap-1 p-0",
            part.kind === "core" && big && !expanded && "[&>li:nth-child(n+6)]:hidden",
            ((big && expanded) || part.groups !== null) &&
              "max-h-[360px] overflow-y-auto [scrollbar-width:thin]",
            big && expanded && "pb-3 [mask-image:linear-gradient(to_bottom,black_calc(100%-24px),transparent)]",
          )}
        >
          {part.groups === null
            ? rows(part.files)
            : part.groups.map((group) => (
                <React.Fragment key={group.rest ? "\u0000rest" : group.label}>
                  <li className="mt-2.5 mb-0.5 list-none px-0.5 nessa-text-1 font-medium text-muted-foreground first:mt-0">
                    {group.label}
                  </li>
                  {rows(group.files, group.rest)}
                </React.Fragment>
              ))}
        </ul>
        {big && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className="mt-1.5 rounded-md px-2.5 py-1 nessa-text-2 font-medium text-muted-foreground outline-none transition-colors duration-150 hover:bg-foreground/6 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            {expanded ? "Show fewer" : `Show ${longList.length - shownRows} more`}
          </button>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-3.5">
        {part.files.map((entry) => (
          <DiffFile
            key={entry.file.path}
            variant="card"
            path={entry.file.path}
            oldPath={entry.file.oldPath}
            status={entry.file.status}
            additions={entry.file.additions}
            deletions={entry.file.deletions}
            text={entry.file.binary ? { state: "binary" } : (texts.get(entry.file.path) ?? loading)}
            layout={layout}
            {...(entry.lines !== undefined && { lines: entry.lines })}
            open={folds.isOpen(entry.file.path)}
            onOpenChange={(open) =>
              open
                ? folds.setOpen(entry.file.path, true)
                : foldKeepingPlace(scroller.current, entry.file.path, 12, () => folds.setOpen(entry.file.path, false))
            }
            reviewed={reviewed.has(entry.file.path)}
            onReviewedChange={(next) =>
              foldKeepingPlace(scroller.current, entry.file.path, 12, () => onReviewedChange(entry.file.path, next))
            }
          />
        ))}
      </div>
    </section>
  )
}

/**
 * The Guide mode on its own. Each part's story stays put while its diffs
 * scroll; the file being read is highlighted in the story's list without
 * ever unfolding the list. Every diff starts open.
 */
function ChangeGuideView({
  files,
  guide,
  guideStale,
  texts,
  onNeedTexts,
  reviewed,
  onReviewedChange,
  layout,
  folds: givenFolds,
  requests: givenRequests,
  guideOffer,
  truncated = false,
  className,
  ref,
  ...props
}: ChangeGuideViewProps) {
  const folds = useOwnFolds("guide", givenFolds, reviewed)
  const scroller = React.useRef<HTMLDivElement | null>(null)
  const composed = useComposedRefs(ref, scroller)
  const shown = React.useMemo(() => (guide === null ? null : shownGuide(guide, files, guideStale)), [guide, files, guideStale])
  const [current, setCurrent] = React.useState<string | null>(null)
  const requests = useOwnTextRequests(givenRequests, texts, onNeedTexts)
  const openSections = (shown?.parts ?? [])
    .flatMap((part) => part.files)
    .filter((entry) => !entry.file.binary && folds.isOpen(entry.file.path))
    .map((entry) => entry.file.path)
    .join("\n")
  useNeedTexts(scroller, texts, requests, openSections)

  React.useEffect(() => {
    const box = scroller.current
    if (!box) return
    let frame = 0
    const spy = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const line = box.getBoundingClientRect().top + spyOffset
        let found: string | null = null
        for (const section of box.querySelectorAll<HTMLElement>("[data-slot=diff-file]")) {
          const rect = section.getBoundingClientRect()
          if (rect.top <= line && rect.bottom > line) {
            found = section.dataset.path ?? null
            break
          }
        }
        setCurrent(found)
      })
    }
    spy()
    box.addEventListener("scroll", spy, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      box.removeEventListener("scroll", spy)
    }
  }, [shown])

  const coreCount = shown?.parts.filter((part) => part.kind === "core").length ?? 0
  return (
    <div
      ref={composed}
      data-slot="change-guide-view"
      className={cn("relative h-full min-h-0 overflow-y-auto px-5", tableScrollbarClassName, className)}
      {...props}
    >
      {shown === null ? (
        <GuideEmpty truncated={truncated} {...(guideOffer && { offer: guideOffer })} />
      ) : (
        <>
          {shown.stale && <GuideStaleNote className="px-1 pt-4" {...(guideOffer && { offer: guideOffer })} />}
          {truncated && <p className="m-0 px-1 pt-4 nessa-text-2 text-muted-foreground">Some files are not listed.</p>}
          {shown.parts.map((part, index) => (
            <GuidePartSection
              key={partKey(part, index)}
              part={part}
              index={index}
              coreCount={coreCount}
              folds={folds}
              reviewed={reviewed}
              current={current}
              texts={texts}
              layout={layout}
              scroller={scroller}
              onReviewedChange={onReviewedChange}
            />
          ))}
        </>
      )}
    </div>
  )
}

export { ChangeGuideView, GuideEmpty, GuideStaleNote }

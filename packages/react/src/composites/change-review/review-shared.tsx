"use client"

import * as React from "react"
import { flushSync } from "react-dom"

import type { DiffFileText } from "@/components/diff-file"
import { anyFoldOpen, foldReducer, foldStateFor, isFoldOpen, type FoldMode, type FoldState } from "./change-folds"

/** Fold control for one mode of the change review; ChangesView shares one across its modes. */
export interface ChangeFolds {
  isOpen(path: string): boolean
  anyOpen(paths: readonly string[]): boolean
  setOpen(path: string, open: boolean): void
  setAll(paths: readonly string[], open: boolean): void
}

function foldsFor(state: FoldState, dispatch: React.Dispatch<Parameters<typeof foldReducer>[1]>, mode: FoldMode): ChangeFolds {
  return {
    isOpen: (path) => isFoldOpen(state, mode, path),
    anyOpen: (paths) => anyFoldOpen(state, mode, paths),
    setOpen: (path, open) => dispatch({ type: "setOpen", mode, path, open }),
    setAll: (paths, open) => dispatch({ type: "setAll", mode, paths, open }),
  }
}

/**
 * Fold state that starts from the host's Reviewed marks and follows them:
 * a path the host marks folds in every mode, a path it clears opens again,
 * whoever made the change.
 */
function useFoldState(reviewed: ReadonlySet<string>) {
  const [state, dispatch] = React.useReducer(foldReducer, reviewed, foldStateFor)
  const [seen, setSeen] = React.useState(reviewed)
  if (seen !== reviewed) {
    setSeen(reviewed)
    for (const path of reviewed) if (!seen.has(path)) dispatch({ type: "reviewed", path, reviewed: true })
    for (const path of seen) if (!reviewed.has(path)) dispatch({ type: "reviewed", path, reviewed: false })
  }
  return [state, dispatch] as const
}

function useOwnFolds(mode: FoldMode, given: ChangeFolds | undefined, reviewed: ReadonlySet<string>): ChangeFolds {
  const [state, dispatch] = useFoldState(reviewed)
  return React.useMemo(() => given ?? foldsFor(state, dispatch, mode), [given, state, dispatch, mode])
}

/**
 * Runs a change that may fold a file whose header is stuck at the top of the
 * scroller; when the file did fold, scrolls so that header lands back in
 * view instead of the reader being dropped somewhere further down the list.
 */
function foldKeepingPlace(scroller: HTMLElement | null, path: string, inset: number, apply: () => void) {
  const section = scroller?.querySelector<HTMLElement>(`[data-slot=diff-file][data-path="${CSS.escape(path)}"]`)
  const above = scroller && section ? section.getBoundingClientRect().top - scroller.getBoundingClientRect().top : 0
  flushSync(apply)
  if (scroller && section?.dataset.open === "false" && above < 0) scroller.scrollTop += above - inset
}

/** The section currently stuck under the scroller's top edge, if any. */
function stuckSection(scroller: HTMLElement | null) {
  if (!scroller) return null
  const top = scroller.getBoundingClientRect().top
  for (const section of scroller.querySelectorAll<HTMLElement>("[data-slot=diff-file]")) {
    const rect = section.getBoundingClientRect()
    if (rect.top < top && rect.bottom > top) return section.dataset.path ?? null
  }
  return null
}

/** The one record of which file texts the host has been asked for; ChangesView shares one across its modes. */
export interface TextRequests {
  ask(paths: readonly string[]): void
}

/**
 * Asks the host for each missing text once, until the host's map holds an
 * entry for it, and again if the host later drops that entry.
 */
function useTextRequests(
  texts: ReadonlyMap<string, DiffFileText>,
  onNeedTexts: (paths: readonly string[]) => void,
): TextRequests {
  const asked = React.useRef(new Set<string>())
  const latest = React.useRef({ texts, onNeedTexts })
  React.useLayoutEffect(() => {
    latest.current = { texts, onNeedTexts }
  })
  return React.useMemo(
    () => ({
      ask(paths) {
        const { texts: known, onNeedTexts: need } = latest.current
        for (const path of asked.current) if (known.has(path)) asked.current.delete(path)
        const want = [...new Set(paths)].filter((path) => !known.has(path) && !asked.current.has(path))
        if (want.length === 0) return
        for (const path of want) asked.current.add(path)
        need(want)
      },
    }),
    [],
  )
}

function useOwnTextRequests(
  given: TextRequests | undefined,
  texts: ReadonlyMap<string, DiffFileText>,
  onNeedTexts: (paths: readonly string[]) => void,
) {
  const own = useTextRequests(texts, onNeedTexts)
  return given ?? own
}

/**
 * Asks for the texts of open files near the visible part of the scroller.
 * `sections` names the open files the scroller renders that show a text, so
 * the observer follows every section that appears or goes.
 */
function useNeedTexts(
  scroller: React.RefObject<HTMLElement | null>,
  texts: ReadonlyMap<string, DiffFileText>,
  requests: TextRequests,
  sections: string,
) {
  const visible = React.useRef(new Map<Element, string>())
  const wanted = React.useMemo(() => new Set(sections.split("\n")), [sections])
  const flush = React.useCallback(() => requests.ask([...visible.current.values()]), [requests])

  React.useEffect(() => {
    flush()
  }, [texts, flush])

  React.useEffect(() => {
    const root = scroller.current
    if (!root || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const path = (entry.target as HTMLElement).dataset.path
          if (path !== undefined && entry.isIntersecting && wanted.has(path)) {
            visible.current.set(entry.target, path)
          } else {
            visible.current.delete(entry.target)
          }
        }
        flush()
      },
      { root, rootMargin: "600px 0px" },
    )
    visible.current.clear()
    for (const section of root.querySelectorAll("[data-slot=diff-file]")) observer.observe(section)
    return () => observer.disconnect()
  }, [scroller, flush, wanted])
}

/** Plain text with `code` spans and blank-line paragraphs, the only markup a guide carries. */
function InlineText({ text }: { text: string }) {
  return (
    <>
      {text.split(/`([^`\n]+)`/).map((piece, i) =>
        i % 2 === 1 ? (
          <code
            key={i}
            className="rounded-[5px] bg-foreground/7 px-[5px] py-px font-mono text-[0.88em]"
          >
            {piece}
          </code>
        ) : (
          piece
        ),
      )}
    </>
  )
}

function Paragraphs({ text, className }: { text: string; className?: string }) {
  return (
    <>
      {text
        .split(/\n\s*\n/)
        .filter((paragraph) => paragraph.trim() !== "")
        .map((paragraph, i) => (
          <p key={i} className={className}>
            <InlineText text={paragraph} />
          </p>
        ))}
    </>
  )
}

function plural(count: number, word: string) {
  return `${count} ${count === 1 ? word : `${word}s`}`
}

export { foldKeepingPlace, foldsFor, InlineText, Paragraphs, plural, stuckSection, useFoldState, useNeedTexts, useOwnFolds, useOwnTextRequests, useTextRequests }

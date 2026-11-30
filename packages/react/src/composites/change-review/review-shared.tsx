"use client"

import * as React from "react"
import { flushSync } from "react-dom"

import type { DiffFileText } from "@/components/diff-file"
import { anyFoldOpen, foldReducer, initialFoldState, isFoldOpen, type FoldMode, type FoldState } from "./change-folds"

/** Fold control for one mode of the change review; ChangesView shares one across its modes. */
export interface ChangeFolds {
  isOpen(path: string): boolean
  anyOpen(paths: readonly string[]): boolean
  setOpen(path: string, open: boolean): void
  setAll(paths: readonly string[], open: boolean): void
  reviewed(path: string, reviewed: boolean): void
}

function foldsFor(state: FoldState, dispatch: React.Dispatch<Parameters<typeof foldReducer>[1]>, mode: FoldMode): ChangeFolds {
  return {
    isOpen: (path) => isFoldOpen(state, mode, path),
    anyOpen: (paths) => anyFoldOpen(state, mode, paths),
    setOpen: (path, open) => dispatch({ type: "setOpen", mode, path, open }),
    setAll: (paths, open) => dispatch({ type: "setAll", mode, paths, open }),
    reviewed: (path, reviewed) => dispatch({ type: "reviewed", path, reviewed }),
  }
}

function useFoldState() {
  return React.useReducer(foldReducer, initialFoldState)
}

function useOwnFolds(mode: FoldMode, given: ChangeFolds | undefined): ChangeFolds {
  const [state, dispatch] = useFoldState()
  return React.useMemo(() => given ?? foldsFor(state, dispatch, mode), [given, state, dispatch, mode])
}

/**
 * Runs a fold that may close a file whose header is stuck at the top of the
 * scroller, then scrolls so that header lands back in view instead of the
 * reader being dropped somewhere further down the list.
 */
function foldKeepingPlace(scroller: HTMLElement | null, path: string, inset: number, apply: () => void) {
  const section = scroller?.querySelector<HTMLElement>(`[data-slot=diff-file][data-path="${CSS.escape(path)}"]`)
  const above = scroller && section ? section.getBoundingClientRect().top - scroller.getBoundingClientRect().top : 0
  flushSync(apply)
  if (scroller && above < 0) scroller.scrollTop += above - inset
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

/**
 * Asks the host for the texts of open files near the visible part of the
 * scroller: once per file until the host's map holds an entry for it, and
 * again if the host later drops that entry.
 */
function useNeedTexts(
  scroller: React.RefObject<HTMLElement | null>,
  texts: ReadonlyMap<string, DiffFileText>,
  onNeedTexts: (paths: readonly string[]) => void,
  watch: unknown,
) {
  const visible = React.useRef(new Set<string>())
  const asked = React.useRef(new Set<string>())
  const latest = React.useRef({ texts, onNeedTexts })
  latest.current = { texts, onNeedTexts }

  const flush = React.useCallback(() => {
    const { texts: known, onNeedTexts: ask } = latest.current
    const want: string[] = []
    for (const path of visible.current) {
      if (!known.has(path) && !asked.current.has(path)) want.push(path)
    }
    if (want.length === 0) return
    for (const path of want) asked.current.add(path)
    ask(want)
  }, [])

  React.useEffect(() => {
    for (const path of asked.current) if (texts.has(path)) asked.current.delete(path)
    flush()
  }, [texts, flush])

  React.useEffect(() => {
    const root = scroller.current
    if (!root || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const path = (entry.target as HTMLElement).dataset.path
          if (path === undefined) continue
          if (entry.isIntersecting && entry.target.getAttribute("data-open") === "true") visible.current.add(path)
          else visible.current.delete(path)
        }
        flush()
      },
      { root, rootMargin: "600px 0px" },
    )
    visible.current.clear()
    for (const section of root.querySelectorAll("[data-slot=diff-file]")) observer.observe(section)
    return () => observer.disconnect()
  }, [scroller, flush, watch])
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

export { foldKeepingPlace, foldsFor, InlineText, Paragraphs, plural, stuckSection, useFoldState, useNeedTexts, useOwnFolds }

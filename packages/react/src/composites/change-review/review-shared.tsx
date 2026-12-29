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

const readerMoves = ["wheel", "touchstart", "pointerdown", "keydown"] as const
const settleMs = 800
const holds = new WeakMap<HTMLElement, AbortController>()

/**
 * Brings a section to the top of its scroller. A near one glides there. A far
 * one is jumped to: gliding past hundreds of files draws each on the way and
 * ends beside the target, whose place was measured before they were drawn. A
 * jump then holds the target still while the files around it take their real
 * heights, until the reader moves or another section is asked for.
 */
function bringToTop(scroller: HTMLElement, target: HTMLElement, inset: number) {
  const away = () => target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - inset
  holds.get(scroller)?.abort()
  const distance = away()
  if (Math.abs(distance) < scroller.clientHeight) {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches
    scroller.scrollTo({ top: scroller.scrollTop + distance, behavior: still ? "auto" : "smooth" })
    return
  }
  const left = new AbortController()
  holds.set(scroller, left)
  for (const kind of readerMoves)
    scroller.ownerDocument.addEventListener(kind, () => left.abort(), { signal: left.signal, capture: true, passive: true })
  const until = performance.now() + settleMs
  const hold = () => {
    if (left.signal.aborted || !target.isConnected || scroller.clientHeight === 0) return left.abort()
    const off = away()
    if (Math.abs(off) >= 1) scroller.scrollTop += off
    if (performance.now() < until) requestAnimationFrame(hold)
    else left.abort()
  }
  hold()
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
 * Asks for the texts of `wanted` files (newline-separated paths) whose
 * sections are near the visible part of the scroller, and marks those
 * sections `data-near` so they are drawn before they are reached. The
 * observer follows every section that mounts or unmounts in the scroller.
 */
function useNeedTexts(
  scroller: React.RefObject<HTMLElement | null>,
  texts: ReadonlyMap<string, DiffFileText>,
  requests: TextRequests,
  wanted: string,
) {
  const near = React.useRef(new Map<Element, string>())
  const wantedPaths = React.useMemo(() => new Set(wanted.split("\n")), [wanted])
  const latest = React.useRef(wantedPaths)
  React.useLayoutEffect(() => {
    latest.current = wantedPaths
  })
  const flush = React.useCallback(
    () => requests.ask([...near.current.values()].filter((path) => latest.current.has(path))),
    [requests],
  )

  React.useEffect(() => {
    flush()
  }, [texts, wantedPaths, flush])

  React.useEffect(() => {
    const root = scroller.current
    if (!root || typeof IntersectionObserver === "undefined") return
    const seen = near.current
    const intersections = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const path = (entry.target as HTMLElement).dataset.path
          entry.target.toggleAttribute("data-near", entry.isIntersecting)
          if (path !== undefined && entry.isIntersecting && entry.target.isConnected) seen.set(entry.target, path)
          else seen.delete(entry.target)
        }
        flush()
      },
      { root, rootMargin: "200% 0px" },
    )
    const sectionsIn = (node: Node) =>
      node instanceof Element
        ? [...(node.matches("[data-slot=diff-file]") ? [node] : []), ...node.querySelectorAll("[data-slot=diff-file]")]
        : []
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.removedNodes) {
          for (const section of sectionsIn(node)) {
            intersections.unobserve(section)
            seen.delete(section)
          }
        }
        for (const node of record.addedNodes) for (const section of sectionsIn(node)) intersections.observe(section)
      }
      flush()
    })
    seen.clear()
    for (const section of sectionsIn(root)) if (section !== root) intersections.observe(section)
    mutations.observe(root, { childList: true, subtree: true })
    return () => {
      mutations.disconnect()
      intersections.disconnect()
    }
  }, [scroller, flush])
}

/**
 * The heights of the files a reader is six screens or more away from, by
 * path. Such a file gives up its drawn lines and holds that height, so a long
 * change costs what is near the screen, not all that was ever scrolled past.
 * A height is of an open file with one text, and counts only for that text.
 */
function useRestingHeights(
  scroller: React.RefObject<HTMLElement | null>,
  paths: readonly string[],
  texts: ReadonlyMap<string, DiffFileText>,
) {
  const [resting, setResting] = React.useState<ReadonlyMap<string, { height: number; text: DiffFileText | undefined }>>(
    () => new Map(),
  )
  const drawn = React.useRef(texts)
  React.useLayoutEffect(() => {
    drawn.current = texts
  })
  React.useEffect(() => {
    const root = scroller.current
    if (!root || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      (entries) => {
        // A hidden mode has no size, and that says nothing about where its files are.
        if (root.clientHeight === 0) return
        setResting((held) => {
          const next = new Map(held)
          for (const { target, isIntersecting, boundingClientRect } of entries) {
            const { path, open } = (target as HTMLElement).dataset
            if (path === undefined || !target.isConnected) continue
            const text = drawn.current.get(path)
            if (isIntersecting) next.delete(path)
            else if (open === "true" && next.get(path)?.text !== text)
              next.set(path, { height: boundingClientRect.height, text })
          }
          return next
        })
      },
      { root, rootMargin: "600% 0px" },
    )
    for (const section of root.querySelectorAll("[data-slot=diff-file]")) observer.observe(section)
    return () => observer.disconnect()
  }, [scroller, paths])
  return (path: string) => {
    const held = resting.get(path)
    return held !== undefined && held.text === texts.get(path) ? held.height : undefined
  }
}

/**
 * Keeps the line being read where it is when a file above it changes height:
 * its text arrived, it was drawn for the first time, or it came back in
 * another layout. Only for browsers that do not anchor scrolling themselves.
 */
function useHeldPlace(scroller: React.RefObject<HTMLElement | null>, paths: readonly string[]) {
  React.useEffect(() => {
    const root = scroller.current
    if (!root || typeof ResizeObserver === "undefined" || CSS.supports("overflow-anchor", "auto")) return
    const known = new WeakMap<Element, number>()
    const observer = new ResizeObserver((entries) => {
      if (root.clientHeight === 0) return
      const top = root.getBoundingClientRect().top
      let moved = 0
      for (const { target } of entries) {
        const now = target.getBoundingClientRect()
        const height = known.get(target)
        known.set(target, now.height)
        if (height !== undefined && now.top - moved + height <= top) moved += now.height - height
      }
      if (moved !== 0) root.scrollTop += moved
    })
    for (const section of root.querySelectorAll("[data-slot=diff-file]")) observer.observe(section)
    return () => observer.disconnect()
  }, [scroller, paths])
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

export { bringToTop, foldKeepingPlace, foldsFor, InlineText, Paragraphs, plural, stuckSection, useFoldState, useHeldPlace, useNeedTexts, useOwnFolds, useOwnTextRequests, useRestingHeights, useTextRequests }

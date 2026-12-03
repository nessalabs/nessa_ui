import * as React from "react"

/**
 * The scroller the elements below scroll in, named by a component that owns
 * one (VirtualStack), so each element need not look for it.
 */
export const NearScreenRoot = React.createContext<React.RefObject<Element | null> | null>(null)

/**
 * Whether an element has come near the screen, and stays true once it has.
 *
 * For work that only pays off when someone can see the result, such as
 * syntax highlighting: a surface draws a cheap stand-in until this turns
 * true, then the real thing. Latched, so scrolling away and back does not
 * redo the work while the element stays mounted.
 *
 * `margin` grows the screen on every side, as an IntersectionObserver
 * `rootMargin` on the nearest scroller around the element: a margin on the
 * page alone would still be clipped by that scroller, so a row just below
 * its edge would only count once it was already showing. The scroller is the
 * one a `NearScreenRoot` names, or else found by reading each ancestor's
 * style, which costs a style pass for every element mounting at once.
 * Elements with the same scroller and margin share one observer. Where there
 * is no IntersectionObserver (a test document) the element counts as near at
 * once, so nothing waits forever.
 */
export function useNearScreen(
  ref: React.RefObject<Element | null>,
  margin = "50% 0px",
): boolean {
  const [near, setNear] = React.useState(false)
  const named = React.useContext(NearScreenRoot)
  React.useLayoutEffect(() => {
    if (near) return
    const element = ref.current
    if (!element) return
    const View = element.ownerDocument.defaultView?.IntersectionObserver
    if (typeof View !== "function") {
      setNear(true)
      return
    }
    const root = named?.current?.contains(element) ? named.current : scrollerAround(element)
    return watch(View, element, root, margin, () => setNear(true))
  }, [near, ref, margin, named])
  return near
}

interface Shared {
  observer: IntersectionObserver
  waiting: Map<Element, Set<() => void>>
}

/** One observer per scroller and margin; the page itself is keyed by its document. */
const observers = new WeakMap<Node, Map<string, Shared>>()

function watch(
  View: typeof IntersectionObserver,
  element: Element,
  root: Element | null,
  margin: string,
  arrived: () => void,
): () => void {
  const key: Node = root ?? element.ownerDocument
  let byMargin = observers.get(key)
  if (!byMargin) {
    byMargin = new Map()
    observers.set(key, byMargin)
  }
  let shared = byMargin.get(margin)
  if (!shared) {
    const waiting = new Map<Element, Set<() => void>>()
    const observer = new View(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const done = waiting.get(entry.target)
          if (!done) continue
          waiting.delete(entry.target)
          observer.unobserve(entry.target)
          for (const each of done) each()
        }
      },
      { root, rootMargin: margin },
    )
    shared = { observer, waiting }
    byMargin.set(margin, shared)
  }
  const { observer, waiting } = shared
  const forElement = waiting.get(element) ?? new Set()
  if (forElement.size === 0) observer.observe(element)
  forElement.add(arrived)
  waiting.set(element, forElement)
  return () => {
    const now = waiting.get(element)
    if (!now?.delete(arrived) || now.size > 0) return
    waiting.delete(element)
    observer.unobserve(element)
  }
}

function scrollerAround(element: Element): Element | null {
  const view = element.ownerDocument.defaultView
  for (let at = element.parentElement; at; at = at.parentElement) {
    const overflow = view?.getComputedStyle(at).overflowY
    if (overflow === "auto" || overflow === "scroll") return at
  }
  return null
}

import * as React from "react"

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
 * its edge would only count once it was already showing. Where there is no IntersectionObserver (a test document) the
 * element counts as near at once, so nothing waits forever.
 */
export function useNearScreen(
  ref: React.RefObject<Element | null>,
  margin = "50% 0px",
): boolean {
  const [near, setNear] = React.useState(false)
  React.useLayoutEffect(() => {
    if (near) return
    const element = ref.current
    if (!element) return
    const View = element.ownerDocument.defaultView?.IntersectionObserver
    if (typeof View !== "function") {
      setNear(true)
      return
    }
    const observer = new View(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          setNear(true)
        }
      },
      { root: scrollerAround(element), rootMargin: margin },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [near, ref, margin])
  return near
}

function scrollerAround(element: Element): Element | null {
  const view = element.ownerDocument.defaultView
  for (let at = element.parentElement; at; at = at.parentElement) {
    const overflow = view?.getComputedStyle(at).overflowY
    if (overflow === "auto" || overflow === "scroll") return at
  }
  return null
}

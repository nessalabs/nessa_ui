import * as React from "react"

import { observeSize } from "@/lib/size-observer"

/**
 * Whether an element's content overflows it, kept current as either changes.
 * A scrolling region holding only text must take focus itself, or a keyboard
 * cannot scroll it: keys scroll the focused element's scrollers, and the
 * dialog's focus starts on the panel above the body.
 */
function useOverflows(node: HTMLElement | null) {
  const [overflows, setOverflows] = React.useState(false)
  React.useLayoutEffect(() => {
    if (!node) return
    // The 1px tolerance keeps a fractional content height from minting a
    // tab stop on a body that cannot actually scroll.
    const measure = () => setOverflows(node.scrollHeight - node.clientHeight > 1)
    measure()
    return observeSize(node, measure)
  }, [node])
  return overflows
}

export { useOverflows }

import type { LiveClock } from "./live-document"

/** Tells the browser's time. A hidden page paints nothing, so its frames come from a timer. */
export const browserClock: LiveClock = {
  now: () => performance.now(),
  frame(run) {
    let done = false
    const once = () => {
      if (done) return
      stop()
      run()
    }
    const frame = requestAnimationFrame(once)
    const timer = setTimeout(once, 250)
    const stop = () => {
      done = true
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
    return stop
  },
  after(milliseconds, run) {
    const timer = setTimeout(run, milliseconds)
    return () => clearTimeout(timer)
  },
}

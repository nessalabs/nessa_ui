/**
 * Where syntax highlighting runs.
 *
 * Highlighting a diff or a long code block is regular-expression work that
 * takes tens of milliseconds, and on the page's own thread it lands in the
 * frame that brings the block near the screen: a long list scrolled quickly
 * drops frames for every block that comes into view. Moved to workers, the
 * block draws its code as plain text at once and takes its colours when a
 * worker answers, so scrolling never waits on it.
 *
 * Only the host can make a worker, because a worker's script is a file its
 * bundler emits. The host names the factory once, before the first code
 * block draws; with none named, highlighting stays on the page's thread.
 * With Vite:
 *
 * ```ts
 * import HighlightWorker from "@pierre/diffs/worker/worker.js?worker"
 * setHighlightWorkers(() => new HighlightWorker())
 * ```
 */
export interface HighlightWorkers {
  create: () => Worker
  /** How many workers share the work. Defaults to 2. */
  count?: number
}

let configured: HighlightWorkers | null = null

/**
 * Names the factory the code surfaces make their workers with. Call it before
 * the first code block draws: the pool is made once, by the first block, from
 * what is named then.
 */
export function setHighlightWorkers(
  create: (() => Worker) | null,
  options: { count?: number } = {},
): void {
  configured = create === null ? null : { create, ...options }
}

/** What the host named, read once by the first code surface. */
export function highlightWorkers(): HighlightWorkers | null {
  return configured
}

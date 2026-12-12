/**
 * Where a step of an agent's plan stands. `pending` waits, `in_progress` is
 * being worked on, `done` finished, `failed` could not be done, and
 * `skipped` was dropped on purpose — the agent decided not to do it.
 */
export type PlanEntryStatus = "pending" | "in_progress" | "done" | "failed" | "skipped"

export interface PlanEntry {
  /** What the step is, in a few words. */
  readonly text: string
  readonly status: PlanEntryStatus
  /** Why a step failed or was skipped, or anything short worth saying. */
  readonly note?: string
}

/** What a plan's steps add up to, for a pill, a header, or a ring. */
export interface PlanProgress {
  /** Steps that need nothing more: done or skipped. */
  readonly settled: number
  readonly total: number
  /** Every step is done or skipped, and there is at least one. */
  readonly finished: boolean
  /** The first step being worked on, or -1. */
  readonly live: number
  /** The first step that failed, or -1. */
  readonly failed: number
  /** The step a reader should see first: the live one, else the first
   * failed, else the first still waiting, else the last. -1 when empty. */
  readonly focus: number
}

const settledStatus = (status: PlanEntryStatus) => status === "done" || status === "skipped"

/**
 * What `steps` add up to. A step being worked on counts as live only while
 * the agent still runs (`running`): once its turn ended, nothing is being
 * worked on, whatever the last update said.
 */
export function planProgress(steps: readonly PlanEntry[], running = true): PlanProgress {
  const total = steps.length
  const settled = steps.filter((step) => settledStatus(step.status)).length
  const live = running ? steps.findIndex((step) => step.status === "in_progress") : -1
  const failed = steps.findIndex((step) => step.status === "failed")
  const waiting = steps.findIndex(
    (step) => step.status === "pending" || step.status === "in_progress",
  )
  const focus = live >= 0 ? live : failed >= 0 ? failed : waiting >= 0 ? waiting : total - 1
  return {
    settled,
    total,
    finished: total > 0 && settled === total,
    live,
    failed,
    focus,
  }
}

/**
 * How a step is drawn. A step the plan says is in progress is drawn as
 * waiting once the agent stopped running, so no spinner turns for work
 * nobody is doing.
 */
export function shownStatus(status: PlanEntryStatus, running: boolean): PlanEntryStatus {
  return status === "in_progress" && !running ? "pending" : status
}

/**
 * The indexes whose step became done since `before`: the rows that draw
 * their check. A plan that changed length is a new list, and draws none.
 */
export function newlyDone(
  before: readonly PlanEntry[] | undefined,
  after: readonly PlanEntry[],
): ReadonlySet<number> {
  const fresh = new Set<number>()
  if (!before || before.length !== after.length) return fresh
  after.forEach((step, index) => {
    if (step.status === "done" && before[index]?.status !== "done") fresh.add(index)
  })
  return fresh
}

/**
 * The rows a folded list shows, `start` up to but not including `end`: at
 * most `rows` of them, keeping the step a reader should see now in view, with
 * the one before it as context when there is room for two. A finished plan shows from its first step.
 */
export function foldedRange(
  progress: PlanProgress,
  rows: number,
): { readonly start: number; readonly end: number } {
  const count = Math.max(0, Math.min(rows, progress.total))
  const start = progress.finished
    ? 0
    : Math.max(0, Math.min(progress.focus - (count > 1 ? 1 : 0), progress.total - count))
  return { start, end: start + count }
}

/**
 * Where a whole plan stands, as one step's status, for its mark on a pill:
 * a failure no step is working past has `failed`, a finished plan is `done`,
 * a plan whose agent still runs is `in_progress`, and one left mid-way is
 * `pending`.
 */
export function planStatus(steps: readonly PlanEntry[], running: boolean): PlanEntryStatus {
  const progress = planProgress(steps, running)
  if (progress.failed >= 0 && progress.live < 0) return "failed"
  if (progress.finished) return "done"
  return running ? "in_progress" : "pending"
}

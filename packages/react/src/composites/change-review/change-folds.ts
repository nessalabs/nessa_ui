export type FoldMode = "guide" | "diff"

export const foldModes: readonly FoldMode[] = Object.freeze(["guide", "diff"])

export interface FoldState {
  readonly closed: Readonly<Record<FoldMode, ReadonlySet<string>>>
}

export type FoldEvent =
  | { type: "setOpen"; mode: FoldMode; path: string; open: boolean }
  | { type: "setAll"; mode: FoldMode; paths: readonly string[]; open: boolean }
  | { type: "reviewed"; path: string; reviewed: boolean }

export const initialFoldState: FoldState = Object.freeze({
  closed: Object.freeze({ guide: new Set<string>(), diff: new Set<string>() }),
})

/** The fold state a review starts in: the files already reviewed are folded in every mode. */
function foldStateFor(reviewed: Iterable<string>): FoldState {
  return { closed: { guide: new Set(reviewed), diff: new Set(reviewed) } }
}

function withPaths(closed: ReadonlySet<string>, paths: readonly string[], open: boolean) {
  const next = new Set(closed)
  for (const path of paths) {
    if (open) next.delete(path)
    else next.add(path)
  }
  return next
}

/**
 * Fold state for the change review: every unreviewed file starts open in every mode;
 * a file folds per mode; marking a file reviewed folds it in every mode and
 * clearing the mark opens it again.
 */
function foldReducer(state: FoldState, event: FoldEvent): FoldState {
  switch (event.type) {
    case "setOpen":
      return { closed: { ...state.closed, [event.mode]: withPaths(state.closed[event.mode], [event.path], event.open) } }
    case "setAll":
      return { closed: { ...state.closed, [event.mode]: withPaths(state.closed[event.mode], event.paths, event.open) } }
    case "reviewed": {
      const open = !event.reviewed
      return {
        closed: {
          guide: withPaths(state.closed.guide, [event.path], open),
          diff: withPaths(state.closed.diff, [event.path], open),
        },
      }
    }
  }
}

function isFoldOpen(state: FoldState, mode: FoldMode, path: string) {
  return !state.closed[mode].has(path)
}

function anyFoldOpen(state: FoldState, mode: FoldMode, paths: readonly string[]) {
  return paths.some((path) => isFoldOpen(state, mode, path))
}

export { anyFoldOpen, foldReducer, foldStateFor, isFoldOpen }

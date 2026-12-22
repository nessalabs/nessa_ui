import type { DocEnded, DocJoined, DocSessionStatus } from "./session"

export interface LiveState {
  readonly phase: "joining" | "open" | "ended"
  readonly status: DocSessionStatus
  readonly canWrite: boolean
  readonly composing: boolean
  readonly waiting: readonly Uint8Array[]
  readonly ended?: DocEnded
}

export type LiveEvent =
  | { readonly type: "joined"; readonly joined: DocJoined }
  | { readonly type: "changed"; readonly update: Uint8Array }
  | { readonly type: "typed"; readonly update: Uint8Array }
  | { readonly type: "access"; readonly canWrite: boolean }
  | { readonly type: "status"; readonly status: DocSessionStatus }
  | { readonly type: "composing"; readonly composing: boolean }
  | { readonly type: "frame" }
  | { readonly type: "ended"; readonly reason: DocEnded }
  | { readonly type: "left" }

export type LiveEffect =
  | { readonly do: "begin"; readonly writer: number; readonly update: Uint8Array }
  | { readonly do: "write-as"; readonly writer: number }
  | { readonly do: "show"; readonly updates: readonly Uint8Array[] }
  | { readonly do: "send"; readonly update: Uint8Array }
  | { readonly do: "schedule" }
  | { readonly do: "clear" }

export type LiveStep = readonly [LiveState, readonly LiveEffect[]]

export const liveStart: LiveState = { phase: "joining", status: "away", canWrite: false, composing: false, waiting: [] }

const hides: ReadonlySet<DocEnded> = new Set<DocEnded>(["no_access", "deleted", "stopped"])

/** Decides what one event does to a live document. O(w) for w updates waiting to be shown. */
export function liveStep(state: LiveState, event: LiveEvent): LiveStep {
  if (state.phase === "ended") return [state, []]
  switch (event.type) {
    case "joined": {
      const { writer, canWrite, update, startOver } = event.joined
      const next: LiveState = { ...state, phase: "open", status: "together", canWrite }
      if (state.phase === "joining" || startOver) return [{ ...next, waiting: [] }, [{ do: "begin", writer, update }]]
      return arrived(next, update, [{ do: "write-as", writer }])
    }
    case "changed":
      return state.phase === "open" ? arrived(state, event.update, []) : [state, []]
    case "typed":
      return [state, state.phase === "open" && state.canWrite ? [{ do: "send", update: event.update }] : []]
    case "access":
      return [{ ...state, canWrite: state.phase === "open" && event.canWrite }, []]
    case "status":
      return [{ ...state, status: event.status }, []]
    case "composing":
      return [{ ...state, composing: event.composing }, !event.composing && state.waiting.length ? [{ do: "schedule" }] : []]
    case "frame":
      if (state.composing || !state.waiting.length) return [state, []]
      return [{ ...state, waiting: [] }, [{ do: "show", updates: state.waiting }]]
    case "ended":
      return [
        { ...state, phase: "ended", status: "away", canWrite: false, waiting: [], ended: event.reason },
        hides.has(event.reason) ? [{ do: "clear" }] : [],
      ]
    case "left":
      return [{ ...state, phase: "ended", status: "away", canWrite: false, waiting: [] }, []]
  }
}

/** Queues an update for the next frame, which is asked for once. */
function arrived(state: LiveState, update: Uint8Array, before: readonly LiveEffect[]): LiveStep {
  const first = !state.waiting.length && !state.composing
  return [{ ...state, waiting: [...state.waiting, update] }, first ? [...before, { do: "schedule" }] : before]
}

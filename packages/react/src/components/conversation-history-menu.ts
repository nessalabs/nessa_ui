/**
 * The state of one row's action menu in ConversationHistory, as a pure
 * machine so every transition can be checked without a DOM.
 *
 * A row's actions open in a menu: right-click, the context-menu key, or
 * Shift+F10. A row never slides and no gesture runs an action. An action
 * that confirms (a destructive one, unless it says otherwise) asks once in
 * the menu and runs on the second choice; anything else runs on the first.
 *
 * States: `closed`; `open` with `confirming` naming the action waiting for
 * its second choice, or `null`. Events: `open`, `close`, `choose`.
 * Choosing runs the action only from `open` with that action already
 * confirming, or with an action that does not confirm. Opening always
 * starts with nothing confirming, so a confirmation never outlives its menu.
 */

export interface RowMenuAction {
  id: string
  tone?: "default" | "destructive"
  confirm?: boolean
}

export type RowMenuState =
  | { kind: "closed" }
  | { kind: "open"; confirming: string | null }

export type RowMenuEvent =
  | { type: "open" }
  | { type: "close" }
  | { type: "choose"; action: RowMenuAction }

export interface RowMenuStep {
  state: RowMenuState
  /** The action to report to the host, when this step runs one. */
  run: string | null
}

export const closedRowMenu: RowMenuState = { kind: "closed" }

/** Whether choosing the action first asks for a second choice. */
export function actionConfirms(action: RowMenuAction) {
  return action.confirm ?? action.tone === "destructive"
}

export function rowMenuStep(state: RowMenuState, event: RowMenuEvent): RowMenuStep {
  switch (event.type) {
    case "open":
      return { state: { kind: "open", confirming: null }, run: null }
    case "close":
      return { state: closedRowMenu, run: null }
    case "choose": {
      if (state.kind === "closed") return { state, run: null }
      const { action } = event
      if (actionConfirms(action) && state.confirming !== action.id)
        return { state: { kind: "open", confirming: action.id }, run: null }
      return { state: closedRowMenu, run: action.id }
    }
  }
}

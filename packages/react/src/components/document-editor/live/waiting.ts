/** Whether a stretch of the screen shows what its Markdown reads as, or waits until Markdown can say what the person is making there. */
export type Screen = "written" | "waiting"

export type ScreenEvent =
  /** The person changed the stretch, and it was written as well as Markdown can. `says` tells whether that reads as what is shown. */
  | { readonly type: "typed"; readonly says: boolean; readonly inside: boolean }
  /** The person's caret stands somewhere else, inside the stretch or not. */
  | { readonly type: "moved"; readonly inside: boolean }
  /** Someone else changed the text, in the stretch or beside it. */
  | { readonly type: "others"; readonly touching: boolean }
  /** The person takes a change back, or may no longer write. */
  | { readonly type: "stopped" }

/**
 * Decides when a stretch is drawn as its Markdown reads.
 * It is never drawn because of a key the person presses in it, so their caret stays in what they are making.
 */
export function screenStep(screen: Screen, event: ScreenEvent): readonly [screen: Screen, draw: boolean] {
  if (event.type === "typed") {
    if (event.says) return ["written", false]
    return event.inside ? ["waiting", false] : ["written", true]
  }
  if (screen === "written") return [screen, false]
  const stays = event.type === "moved" ? event.inside : event.type === "others" && !event.touching
  return stays ? [screen, false] : ["written", true]
}

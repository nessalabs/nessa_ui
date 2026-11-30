import { waitFor } from "storybook/test"

/**
 * Flush pending styles and settle this story's finite CSS transitions before
 * asserting rendered end states. This avoids depending on compositor frame
 * delivery under parallel CI load and leaves no running CSS transitions behind.
 * Call inside the assertion's retry loop so later React commits are covered.
 */
export function finishStoryTransitions(canvasElement: HTMLElement) {
  for (const animation of canvasElement.getAnimations({ subtree: true })) {
    if (animation instanceof CSSTransition) animation.finish()
  }
}

export function finishStoryMotion(root: Element) {
  for (const animation of root.getAnimations({ subtree: true })) {
    if (Number.isFinite(animation.effect?.getComputedTiming().endTime)) {
      animation.finish()
    }
  }
}

export async function waitForSettled(
  root: Element,
  assertion: () => void,
  timeout = 5000,
) {
  await waitFor(
    () => {
      finishStoryMotion(root)
      assertion()
    },
    { timeout },
  )
}

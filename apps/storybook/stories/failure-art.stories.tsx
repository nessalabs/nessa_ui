import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, within } from "storybook/test"
import { Button, EmptyState, FailureArt, FailureState, failureArtScenes } from "@nessalabs/ui"

import { storyDocumentation } from "./story-documentation"

const meta = {
  title: "Primitives/FailureArt",
  component: FailureArt,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "FailureArt is a small isometric picture for a failure screen, picked from a seed so the same failure always draws the same scene. FailureState is the one failure screen built on EmptyState: the picture, a short title with the copy control beside it, an optional line, and the ways forward. The raw error stays behind the copy control.",
      },
    },
  },
} satisfies Meta<typeof FailureArt>

export default meta
type Story = StoryObj<typeof meta>

export const Failure: Story = {
  parameters: storyDocumentation(
    "A failure screen: FailureArt in the media slot above a short title, one sentence and the way forward. One panel per scene. The play test asserts the picture comes first, is hidden from assistive technology, that each scene draws, and that the same seed always picks the same scene.",
  ),
  render: () => (
    <div className="grid grid-cols-2 gap-4">
      {failureArtScenes.map((scene) => (
        <div key={scene} className="w-72 rounded-xl border border-border">
          <EmptyState
            data-testid={scene}
            media={<FailureArt scene={scene} />}
            title="This page didn't load"
            description="Check the address or your connection."
            action={
              <Button size="sm" variant="outline">
                Try again
              </Button>
            }
          />
        </div>
      ))}
      <div className="w-72 rounded-xl border border-border">
        <FailureState
          data-testid="failure-state"
          title="This page didn’t load"
          description="Check the address or your connection."
          copy={
            <Button size="icon-sm" variant="plain" aria-label="Copy error details">
              ⧉
            </Button>
          }
          action={
            <Button size="sm" variant="outline">
              Try again
            </Button>
          }
        />
      </div>
      <div className="w-52 overflow-hidden rounded-xl border border-border">
        <FailureState
          data-testid="failure-state-narrow"
          title="Couldn’t load this part at all"
          copy={
            <Button size="icon-sm" variant="plain" aria-label="Copy narrow error">
              ⧉
            </Button>
          }
        />
      </div>
      <div className="w-72 rounded-xl border border-border">
        <EmptyState
          data-testid="seeded"
          media={<FailureArt seed="This page didn't load" />}
          title="Seeded"
        />
      </div>
      <div className="w-72 rounded-xl border border-border">
        <EmptyState
          data-testid="seeded-again"
          media={<FailureArt seed="This page didn't load" />}
          title="Seeded again"
        />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    for (const scene of failureArtScenes) {
      const state = canvas.getByTestId(scene)
      await expect(state.firstElementChild).toHaveAttribute(
        "data-slot",
        "empty-state-media",
      )
      const art = state.querySelector('[data-slot="failure-art"]')!
      await expect(art).toHaveAttribute("aria-hidden", "true")
      await expect(art).toHaveAttribute("data-scene", scene)
      await expect(art.querySelectorAll("polygon").length).toBeGreaterThan(3)
    }
    const scene = (id: string) =>
      canvas
        .getByTestId(id)
        .querySelector('[data-slot="failure-art"]')!
        .getAttribute("data-scene")
    await expect(scene("seeded")).toBe(scene("seeded-again"))
    const failure = canvas.getByTestId("failure-state")
    const title = failure.querySelector('[data-slot="empty-state-title"]')!
    await expect(
      within(title as HTMLElement).getByRole("button", { name: "Copy error details" }),
    ).toBeVisible()
    const art = failure.querySelector('[data-slot="failure-art"]')!.getBoundingClientRect()
    const box = failure.getBoundingClientRect()
    await expect(Math.abs(art.left + art.width / 2 - (box.left + box.width / 2))).toBeLessThan(1)
    const words = title.firstElementChild!.getBoundingClientRect()
    await expect(Math.abs(words.left + words.width / 2 - (box.left + box.width / 2))).toBeLessThan(1)
    await expect(title.getBoundingClientRect().height).toBeLessThan(25)
    const narrow = canvas.getByTestId("failure-state-narrow").getBoundingClientRect()
    const narrowCopy = canvas
      .getByRole("button", { name: "Copy narrow error" })
      .getBoundingClientRect()
    await expect(narrowCopy.right).toBeLessThanOrEqual(narrow.right)
    await expect(narrowCopy.left).toBeGreaterThanOrEqual(narrow.left)
    const narrowTitle = canvas
      .getByTestId("failure-state-narrow")
      .querySelector('[data-slot="empty-state-title"]')!
      .firstElementChild!.getBoundingClientRect()
    const lineHeight = parseFloat(getComputedStyle(canvas.getByTestId("failure-state-narrow").querySelector('[data-slot="empty-state-title"]')!).lineHeight)
    await expect(narrowTitle.height).toBeGreaterThan(lineHeight * 1.5)
    await expect(Math.abs(narrowCopy.top + narrowCopy.height / 2 - (narrowTitle.top + lineHeight / 2))).toBeLessThan(1.5)
  },
}

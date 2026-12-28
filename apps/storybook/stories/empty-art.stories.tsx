import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, within } from "storybook/test"
import { Button, EmptyArt, EmptyState, emptyArtScenes } from "@nessalabs/ui"

import { storyDocumentation } from "./story-documentation"

const titles = {
  chats: "No chats yet",
  files: "Nothing here yet",
  tasks: "No tasks yet",
  handoffs: "No handoffs yet",
} as const

const meta = {
  title: "Primitives/EmptyArt",
  component: EmptyArt,
  tags: ["autodocs", "test"],
  args: { scene: "chats" },
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "EmptyArt is a small isometric picture for an empty page: the place its things go, with the first one arriving. It goes in EmptyState's media slot and is decoration only. FailureArt is its counterpart for failures.",
      },
    },
  },
} satisfies Meta<typeof EmptyArt>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {
  parameters: storyDocumentation(
    "Every scene above a short title and one action. The play test asserts each picture comes first, is hidden from assistive technology, is centred over its title, and keeps every piece inside its box.",
  ),
  render: () => (
    <div className="grid grid-cols-2 gap-4 bg-background">
      {emptyArtScenes.map((scene) => (
        <EmptyState
          key={scene}
          className="w-72"
          data-testid={scene}
          media={<EmptyArt scene={scene} />}
          title={titles[scene]}
          action={<Button size="sm">New</Button>}
        />
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    for (const scene of emptyArtScenes) {
      const state = canvas.getByTestId(scene)
      await expect(state.firstElementChild).toHaveAttribute("data-slot", "empty-state-media")
      const art = state.querySelector<SVGSVGElement>('[data-slot="empty-art"]')!
      await expect(art).toHaveAttribute("aria-hidden", "true")
      await expect(art).toHaveAttribute("data-scene", scene)
      const frame = art.getBoundingClientRect()
      const box = state.getBoundingClientRect()
      await expect(
        Math.abs(frame.left + frame.width / 2 - (box.left + box.width / 2)),
      ).toBeLessThan(1)
      for (const piece of art.querySelectorAll("polygon, polyline")) {
        const drawn = piece.getBoundingClientRect()
        await expect(drawn.left).toBeGreaterThanOrEqual(frame.left - 0.5)
        await expect(drawn.right).toBeLessThanOrEqual(frame.right + 0.5)
        await expect(drawn.top).toBeGreaterThanOrEqual(frame.top - 0.5)
        await expect(drawn.bottom).toBeLessThanOrEqual(frame.bottom + 0.5)
      }
    }
  },
}

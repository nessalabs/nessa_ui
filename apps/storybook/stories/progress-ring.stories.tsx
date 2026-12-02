import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { ProgressRing } from "@nessalabs/ui";

import { storyDocumentation } from "./story-documentation";

const meta = {
  title: "Agents/ProgressRing",
  component: ProgressRing,
  tags: ["autodocs", "test"],
  args: { value: 2, max: 5 },
  parameters: {
    docs: {
      description: {
        component:
          "A small ring that fills as work finishes, for a pill or a row. Decorative: the host says the numbers in words beside it.",
      },
    },
  },
} satisfies Meta<typeof ProgressRing>;

export default meta;
type Story = StoryObj<typeof meta>;

export const States: Story = {
  parameters: storyDocumentation(
    "Partway, stopped on a failure (red), and complete (a check).",
  ),
  render: () => (
    <div className="flex items-center gap-4 text-foreground">
      <ProgressRing value={2} max={5} />
      <ProgressRing value={2} max={5} tone="failed" />
      <ProgressRing value={5} max={5} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const rings = canvasElement.querySelectorAll("[data-slot=progress-ring]");
    await expect(rings).toHaveLength(3);
    await expect(rings[1]).toHaveAttribute("data-tone", "failed");
    await expect(rings[2]).toHaveAttribute("data-complete", "true");
  },
};

export const Live: Story = {
  tags: ["!test"],
  args: { live: true },
  parameters: storyDocumentation(
    "Something is being worked on: a short arc turns.",
  ),
};

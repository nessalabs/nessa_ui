import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { SequenceDiagram } from "@nessalabs/ui";

import { changeGuide } from "./change-review-fixtures";
import { storyDocumentation } from "./story-documentation";

const before = changeGuide.overview.flow.before!;
const after = changeGuide.overview.flow.after!;

const meta = {
  title: "Content/SequenceDiagram",
  component: SequenceDiagram,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Actors as labelled boxes over dashed lifelines, steps as arrows in order, replies dashed. A new actor is edged green; a removed one is dashed red and struck out. It keeps its natural size and shrinks to fit a narrower column.",
      },
    },
  },
  args: { sequence: after, label: "How a drop works after the change" },
  decorators: [
    (Story) => (
      <div className="w-[46rem] rounded-xl bg-card p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SequenceDiagram>;

export default meta;
type Story = StoryObj<typeof meta>;

export const After: Story = {
  parameters: storyDocumentation("Two new actors and replies coming back."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: "How a drop works after the change" })).toBeVisible();
    await expect(canvasElement.querySelectorAll("[data-slot=sequence-step]")).toHaveLength(7);
    await expect(canvasElement.querySelectorAll("[data-slot=sequence-actor][data-mark=new]")).toHaveLength(2);
  },
};

export const Before: Story = {
  parameters: storyDocumentation("A removed actor, struck out."),
  args: { sequence: before, label: "How a drop worked before the change" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll("[data-slot=sequence-actor][data-mark=removed]")).toHaveLength(1);
  },
};

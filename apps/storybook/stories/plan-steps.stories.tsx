import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { PlanSteps, type PlanEntry } from "@nessalabs/ui";

import { storyDocumentation } from "./story-documentation";

const steps: PlanEntry[] = [
  { text: "List open issues across all repos", status: "done" },
  { text: "Verify each against main", status: "done" },
  {
    text: "Close fixed or obsolete issues with links",
    status: "skipped",
    note: "Nothing was safe to close without a person",
  },
  { text: "Group the rest into chunks", status: "in_progress" },
  {
    text: "Open one PR per chunk",
    status: "failed",
    note: "gh api returned 403 on nessalabs/keel-rt",
  },
  { text: "Update the triage doc and report back", status: "pending" },
];

const meta = {
  title: "Agents/PlanSteps",
  component: PlanSteps,
  tags: ["autodocs", "test"],
  args: { steps, running: false },
  decorators: [
    (Story) => (
      <div className="w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-border bg-popover p-1.5">
        <Story />
      </div>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          "An agent's plan as a list of steps: a dotted ring waits, a turning arc is worked on, a check is done, a cross failed and a struck-through step was dropped on purpose, with its note under it.",
      },
    },
  },
} satisfies Meta<typeof PlanSteps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryStatus: Story = {
  parameters: storyDocumentation(
    "One step in each status. The agent stopped, so the step it was on is drawn as waiting, and every status is announced in words.",
  ),
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByRole("list");
    await expect(list.querySelector("[data-status=in_progress]")).toBeNull();
    await expect(
      list.querySelector("[data-status=failed]")?.textContent,
    ).toContain("Failed");
    await expect(
      list.querySelector("[data-status=skipped]")?.textContent,
    ).toContain("Skipped");
  },
};

export const Running: Story = {
  tags: ["!test"],
  args: { running: true },
  parameters: storyDocumentation(
    "While the agent runs, the step in progress turns.",
  ),
};

const longRun: PlanEntry[] = Array.from({ length: 8 }, (_, index) => ({
  text: `Step ${index + 1} of the migration`,
  status: index < 3 ? "done" : index === 3 ? "in_progress" : "pending",
}));

export const Folded: Story = {
  args: { steps: longRun, running: true, fold: 5 },
  parameters: storyDocumentation(
    "Shown in a chat, a long plan folds to five steps with the one being worked on among them, the step before it as context, and a button for the rest.",
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByRole("list");
    const rows = () => list.querySelectorAll("[data-slot=plan-step]");
    await expect(rows()).toHaveLength(5);
    await expect(rows()[0]?.textContent).toContain("Step 3");
    await expect(list.querySelector("[aria-current=step]")?.textContent).toContain("Step 4");
    const more = canvas.getByRole("button", { name: "Show 3 more" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(more);
    await expect(rows()).toHaveLength(8);
    const less = canvas.getByRole("button", { name: "Show less" });
    await expect(less).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(less);
    await expect(rows()).toHaveLength(5);
  },
};

export const RunningMarkSpinsAlone: Story = {
  args: { steps: longRun.slice(2, 5), running: true },
  parameters: storyDocumentation(
    "The step being worked on is one turning yellow arc with no track and no green: done steps are a plain check.",
  ),
  play: async ({ canvasElement }) => {
    const live = canvasElement.querySelector("[data-slot=plan-step-glyph][data-status=in_progress]");
    await expect(live?.querySelectorAll("path, circle")).toHaveLength(1);
    const done = canvasElement.querySelector("[data-slot=plan-step-glyph][data-status=done]");
    await expect(done?.querySelectorAll("circle")).toHaveLength(0);
  },
};

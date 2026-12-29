import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { DiffFile, type DiffFileProps } from "@nessalabs/ui";

import { changeTexts } from "./change-review-fixtures";
import { storyDocumentation } from "./story-documentation";

const path = "src/desktop/workspace/ui/panes/split-panes.tsx";
const text = changeTexts[path]!;

function Controlled(props: Partial<DiffFileProps>) {
  const [open, setOpen] = React.useState(true);
  const [reviewed, setReviewed] = React.useState(false);
  return (
    <DiffFile
      path={path}
      status="modified"
      additions={11}
      deletions={4}
      text={{ state: "ready", ...text }}
      layout="unified"
      {...props}
      open={open}
      onOpenChange={(next) => {
        props.onOpenChange?.(next);
        setOpen(next);
      }}
      reviewed={reviewed}
      onReviewedChange={(next) => {
        props.onReviewedChange?.(next);
        setReviewed(next);
      }}
    />
  );
}

const meta = {
  title: "Content/DiffFile",
  component: DiffFile,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "padded",
    a11y: { context: { exclude: [["[data-slot=diff-file-body]"]] } },
    docs: {
      description: {
        component:
          "One changed file under the Calm header: fold, icon, path (folder muted, name bright), a status word only when the file is new, deleted, renamed or a submodule, quiet +/− counts, and Reviewed. The header sticks to its scroller on an opaque fill that also covers 4px above it. Set `--nessa-diff-file-surface` to the surface the file sits on; it defaults to the card.",
      },
    },
  },
  args: {
    path,
    status: "modified",
    additions: 11,
    deletions: 4,
    text: { state: "ready", ...text },
    layout: "unified",
    open: true,
    onOpenChange: fn(),
    reviewed: false,
    onReviewedChange: fn(),
  },
  decorators: [
    (Story) => (
      <div className="h-[28rem] w-[52rem] overflow-y-auto rounded-xl border border-hairline bg-card px-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DiffFile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Flush: Story = {
  parameters: storyDocumentation("The Diff mode's form: flush on the code. The header folds the file; Reviewed reports on its own."),
  render: (args) => <Controlled onOpenChange={args.onOpenChange} onReviewedChange={args.onReviewedChange} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("checkbox"));
    await expect(args.onReviewedChange).toHaveBeenCalledWith(true);
    await expect(args.onOpenChange).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: `Fold ${path}` }));
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(canvasElement.querySelector("[data-slot=diff-file-body]")).toBeNull());
  },
};

export const Card: Story = {
  parameters: storyDocumentation("The Guide's form: each file framed on its own, the header a shade lifted."),
  render: () => <Controlled variant="card" status="added" path="src/desktop/workspace/model/pane-layout.ts" additions={16} deletions={0} text={{ state: "ready", ...changeTexts["src/desktop/workspace/model/pane-layout.ts"]! }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("New")).toBeVisible();
  },
};

const onRetry = fn();

export const States: Story = {
  parameters: storyDocumentation(
    "Loading holds a skeleton; binary, too large and failed files say so in one line. A failed read the host can retry offers Try again.",
  ),
  render: () => (
    <div className="flex flex-col gap-3 py-3">
      <DiffFile path="a/loading.ts" status="modified" additions={3} deletions={1} text={{ state: "loading" }} layout="unified" open onOpenChange={() => undefined} reviewed={false} onReviewedChange={() => undefined} variant="card" />
      <DiffFile path="assets/logo.png" status="modified" additions={0} deletions={0} text={{ state: "binary" }} layout="unified" open onOpenChange={() => undefined} reviewed={false} onReviewedChange={() => undefined} variant="card" />
      <DiffFile path="data/dump.json" status="added" additions={0} deletions={0} text={{ state: "tooLarge", limit: 1048576 }} layout="unified" open onOpenChange={() => undefined} reviewed={false} onReviewedChange={() => undefined} variant="card" />
      <DiffFile path="src/gone.ts" status="deleted" additions={0} deletions={5} text={{ state: "error", message: "The file changed while it was read." }} layout="unified" open onOpenChange={() => undefined} reviewed={false} onReviewedChange={() => undefined} variant="card" />
      <DiffFile path="src/flaky.ts" status="modified" additions={2} deletions={2} text={{ state: "error", message: "The file could not be read.", retry: onRetry }} layout="unified" open onOpenChange={() => undefined} reviewed={false} onReviewedChange={() => undefined} variant="card" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    onRetry.mockClear();
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Binary file, not shown.")).toBeVisible();
    await expect(canvas.getAllByRole("button", { name: "Try again" })).toHaveLength(1);
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(onRetry).toHaveBeenCalledTimes(1);
    await expect(canvas.getByText("Too large to show here (over 1 MB).")).toBeVisible();
    await expect(canvas.getByText("The file changed while it was read.")).toBeVisible();
    await expect(canvasElement.querySelector("[data-slot=diff-file-skeleton]")).not.toBeNull();
  },
};

export const LongFileWaiting: Story = {
  parameters: storyDocumentation(
    "A file still waiting for its text holds the same room on the screen as it did below it, so scrolling to a very long one keeps its place.",
  ),
  render: () => (
    <div data-testid="scroller" style={{ height: 400, overflowY: "auto" }}>
      <div style={{ height: 6000 }} />
      <Controlled path="fixtures/recorded-day.jsonl" status="added" additions={26000} deletions={0} text={{ state: "loading" }} />
      <div style={{ height: 6000 }} />
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    const scroller = canvas.getByTestId("scroller");
    const file = canvasElement.querySelector<HTMLElement>("[data-slot=diff-file]")!;
    const height = () => Math.round(file.getBoundingClientRect().height);
    const below = height();
    file.scrollIntoView({ block: "end" });
    for (let frame = 0; frame < 4; frame += 1) await new Promise(requestAnimationFrame);
    await expect(height()).toBe(below);
    const left = file.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom;
    await expect(Math.abs(left)).toBeLessThan(2);
  },
};

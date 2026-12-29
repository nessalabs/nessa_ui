import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  ComposerTray,
  ComposerTrayItems,
  ComposerTrayRow,
  ComposerTrayTrailing,
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerViewport,
  PlanStepGlyph,
  PlanSteps,
  TrayPanel,
  TrayPill,
  planProgress,
  planStatus,
  type PlanEntry,
} from "@nessalabs/ui";
import { Files, Globe, ListChecks, SquareTerminal } from "lucide-react";

import { storyDocumentation } from "./story-documentation";
import { waitForSettled } from "./finish-story-transitions";

const triage: PlanEntry[] = [
  { text: "List open issues across all repos", status: "done" },
  { text: "Verify each against main", status: "done" },
  {
    text: "Close fixed or obsolete issues with links",
    status: "skipped",
    note: "Nothing was safe to close without a person",
  },
  {
    text: "Group the rest into chunks, one PR or parallel",
    status: "in_progress",
  },
  { text: "Update the triage doc and report back", status: "pending" },
];

const long: PlanEntry[] = [
  "Read the failing test output",
  "Find where the retry row is built",
  "Model the retry states as a statechart",
  "Check the model with TLC",
  "Write the reducer",
  "Wire the reducer into the transcript",
  "Add the stress e2e scenario",
  "Run the scenario on Chromium",
  "Run the scenario on WebKit",
  "Take screenshots beside the mock",
  "Open the pull request",
  "Answer review comments",
].map((text, index) => ({
  text,
  status: index < 6 ? "done" : index === 6 ? "in_progress" : "pending",
}));

function PlanItem({
  steps,
  running,
}: {
  steps: PlanEntry[];
  running: boolean;
}) {
  const progress = planProgress(steps, running);
  const stopped = progress.failed >= 0 && progress.live < 0;
  return (
    <TrayPill
      value="plan"
      state={
        stopped
          ? "attention"
          : progress.finished
            ? "done"
            : running
              ? "live"
              : "quiet"
      }
      icon={
        <PlanStepGlyph
          status={planStatus(steps, running)}
          className="size-3.5"
        />
      }
      count={`${progress.settled}/${progress.total}`}
    >
      {progress.finished ? "Plan done" : stopped ? "Plan stopped" : "Plan"}
    </TrayPill>
  );
}

function PlanPanel({
  steps,
  running,
}: {
  steps: PlanEntry[];
  running: boolean;
}) {
  const progress = planProgress(steps, running);
  return (
    <TrayPanel
      value="plan"
      title={progress.finished ? `Plan done · ${progress.total} steps` : "Plan"}
      count={
        progress.finished
          ? undefined
          : `${progress.settled} of ${progress.total}`
      }
    >
      <PlanSteps steps={steps} running={running} />
    </TrayPanel>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-[30rem] w-[min(38rem,calc(100vw-2rem))] flex-col justify-end rounded-2xl bg-background p-4">
      {children}
    </div>
  );
}

function Composer() {
  return (
    <div className="mt-2 rounded-xl border border-border bg-muted/40 px-3.5 py-3 nessa-text-4 text-muted-foreground">
      Steer this chat…
    </div>
  );
}

const meta = {
  title: "Agents/ComposerTray",
  component: ComposerTray,
  tags: ["autodocs", "test"],
  parameters: {
    docs: {
      description: {
        component:
          "The tray on top of a chat's composer: a row of small pills for what the chat has going on — its plan, its outputs, a review, an app — with a trailing slot for scroll-to-latest, and the panel a pill opens just above the row. The tray owns which panel is open, one at most; the host says which items there are.",
      },
    },
  },
} satisfies Meta<typeof ComposerTray>;

export default meta;
type Story = StoryObj<typeof meta>;

function offCentre(panel: HTMLElement, pill: HTMLElement) {
  const tray = panel.offsetParent as HTMLElement;
  const pillBox = pill.getBoundingClientRect();
  const pillMiddle =
    pillBox.left - tray.getBoundingClientRect().left - tray.clientLeft + pillBox.width / 2;
  const centred = Math.max(
    0,
    Math.min(tray.clientWidth - panel.offsetWidth, pillMiddle - panel.offsetWidth / 2),
  );
  const origin = parseFloat(panel.style.getPropertyValue("--tray-panel-origin"));
  return Math.max(
    Math.abs(panel.offsetLeft - centred),
    Math.abs(panel.offsetLeft + origin - pillMiddle),
  );
}

export const Plan: Story = {
  parameters: storyDocumentation(
    "The plan pill opens the agent's steps, centred over the pill and kept inside the tray. Escape, the close button, a second click on the pill or a click outside the tray closes it, and focus goes back to the pill.",
  ),
  render: () => (
    <Frame>
      <ComposerTray>
        <ComposerTrayRow>
          <ComposerTrayItems label="This chat">
            <PlanItem steps={triage} running={false} />
            <TrayPill value="outputs" opens={false} icon={<Files />} count="3">
              Outputs
            </TrayPill>
          </ComposerTrayItems>
        </ComposerTrayRow>
        <PlanPanel steps={triage} running={false} />
      </ComposerTray>
      <Composer />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pill = canvas.getByRole("button", { name: /Plan/ });
    await expect(pill).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(pill);
    const panel = await canvas.findByRole("dialog", { name: "Plan" });
    await waitForSettled(canvasElement, () => {
      expect(panel).toBeVisible();
    });
    await expect(pill).toHaveAttribute("aria-expanded", "true");
    await waitForSettled(canvasElement, () => {
      expect(offCentre(panel, pill)).toBeLessThanOrEqual(1);
    });
    await expect(within(panel).getByText("3 of 5")).toBeVisible();
    await expect(
      within(panel).getByText(/Nothing was safe to close/),
    ).toBeVisible();
    await expect(
      panel.querySelector("[data-status=skipped]")?.textContent,
    ).toContain("Skipped");
    await expect(panel.querySelector("[data-status=in_progress]")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitForSettled(canvasElement, () => {
      expect(canvas.queryByRole("dialog")).toBeNull();
    });
    await expect(pill).toHaveFocus();
    await userEvent.click(pill);
    await canvas.findByRole("dialog", { name: "Plan" });
    await userEvent.click(canvas.getByRole("button", { name: "Close" }));
    await waitForSettled(canvasElement, () => {
      expect(canvas.queryByRole("dialog")).toBeNull();
    });
    await userEvent.click(pill);
    await canvas.findByRole("dialog", { name: "Plan" });
    await userEvent.click(canvasElement.ownerDocument.body);
    await waitForSettled(canvasElement, () => {
      expect(canvas.queryByRole("dialog")).toBeNull();
    });
  },
};

function PillStopsOpening() {
  const [opens, setOpens] = React.useState(true);
  return (
    <Frame>
      <ComposerTray>
        <ComposerTrayRow>
          <ComposerTrayItems label="This chat">
            <TrayPill
              value="plan"
              opens={opens}
              icon={<ListChecks />}
              count="3/5"
            >
              Plan
            </TrayPill>
          </ComposerTrayItems>
        </ComposerTrayRow>
        {opens ? (
          <TrayPanel value="plan" title="Plan">
            <PlanSteps steps={triage} running />
          </TrayPanel>
        ) : null}
      </ComposerTray>
      <button type="button" onClick={() => setOpens((was) => !was)}>
        Toggle
      </button>
      <Composer />
    </Frame>
  );
}

export const StopsOpening: Story = {
  parameters: storyDocumentation(
    "A pill that stops opening a panel while its panel is open closes it: the tray holds no open panel that is not drawn, so Escape goes back to the page and the panel does not come back on its own when the pill opens again.",
  ),
  render: () => <PillStopsOpening />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pill = canvas.getByRole("button", { name: /Plan/ });
    await userEvent.click(pill);
    await canvas.findByRole("dialog", { name: "Plan" });
    const toggle = canvas.getByRole("button", { name: "Toggle" });
    toggle.click();
    await waitFor(() => expect(canvas.queryByRole("dialog")).toBeNull());
    await new Promise((settled) =>
      requestAnimationFrame(() => requestAnimationFrame(settled)),
    );
    const escape = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    canvasElement.ownerDocument.dispatchEvent(escape);
    await expect(escape.defaultPrevented).toBe(false);
    toggle.click();
    await waitForSettled(canvasElement, () => {
      expect(canvas.queryByRole("dialog")).toBeNull();
    });
    await expect(pill).toHaveAttribute("aria-expanded", "false");
  },
};

function trayPanel(canvasElement: HTMLElement) {
  return canvasElement.querySelector<HTMLElement>("[data-slot=tray-panel]");
}

function trayPanelOpacity(canvasElement: HTMLElement) {
  return Number(getComputedStyle(trayPanel(canvasElement)!).opacity);
}

export const Interrupted: Story = {
  parameters: storyDocumentation(
    "A panel turns around from wherever it is. Closing it while it opens fades it out from its current opacity, opening it while it fades out brings it back from there, and any number of quick clicks ends in the state of the last one.",
  ),
  render: (args, context) => (
    <div
      style={
        {
          "--nessa-motion-duration-normal": "4s",
          "--nessa-motion-duration-fast": "4s",
        } as React.CSSProperties
      }
    >
      {Plan.render!(args, context)}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pill = canvas.getByRole("button", { name: /Plan/ });
    await userEvent.click(pill);
    await waitFor(() => {
      expect(trayPanelOpacity(canvasElement)).toBeGreaterThan(0.2);
    });
    const halfOpen = trayPanelOpacity(canvasElement);
    await userEvent.click(pill);
    await expect(trayPanel(canvasElement)).toHaveAttribute(
      "data-state",
      "closing",
    );
    await expect(
      Math.abs(trayPanelOpacity(canvasElement) - halfOpen),
    ).toBeLessThan(0.2);
    await waitFor(() => {
      expect(trayPanelOpacity(canvasElement)).toBeLessThan(halfOpen - 0.1);
    });
    const halfClosed = trayPanelOpacity(canvasElement);
    await userEvent.click(pill);
    await expect(trayPanel(canvasElement)).toHaveAttribute(
      "data-state",
      "open",
    );
    await expect(
      Math.abs(trayPanelOpacity(canvasElement) - halfClosed),
    ).toBeLessThan(0.2);
    await waitForSettled(canvasElement, () => {
      expect(canvas.getByRole("dialog", { name: "Plan" })).toBeVisible();
      expect(getComputedStyle(trayPanel(canvasElement)!).opacity).toBe("1");
    });
    for (let click = 0; click < 4; click += 1) await userEvent.click(pill);
    await waitForSettled(canvasElement, () => {
      expect(canvas.getByRole("dialog", { name: "Plan" })).toBeVisible();
    });
    await userEvent.click(pill);
    await waitForSettled(canvasElement, () => {
      expect(trayPanel(canvasElement)).toBeNull();
    });
    await expect(pill).toHaveAttribute("aria-expanded", "false");
  },
};

const failedPlan: PlanEntry[] = [
  { text: "List open issues across all repos", status: "done" },
  {
    text: "Verify each against main",
    status: "failed",
    note: "gh api returned 403 on nessalabs/keel-rt",
  },
  { text: "Close fixed or obsolete issues with links", status: "pending" },
];

export const Stopped: Story = {
  parameters: storyDocumentation(
    "A step failed and the agent stopped: the ring turns red, the pill says so, and the failed step carries why.",
  ),
  render: () => (
    <Frame>
      <ComposerTray>
        <ComposerTrayRow>
          <ComposerTrayItems label="This chat">
            <PlanItem steps={failedPlan} running={false} />
          </ComposerTrayItems>
        </ComposerTrayRow>
        <PlanPanel steps={failedPlan} running={false} />
      </ComposerTray>
      <Composer />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pill = canvas.getByRole("button", { name: /Plan stopped/ });
    await expect(pill).toHaveAttribute("data-state", "attention");
    await expect(
      pill.querySelector("[data-slot=plan-step-glyph]"),
    ).toHaveAttribute("data-status", "failed");
    await userEvent.click(pill);
    const panel = await canvas.findByRole("dialog");
    await waitForSettled(canvasElement, () => {
      expect(panel).toBeVisible();
    });
    await expect(within(panel).getByText(/403/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitForSettled(canvasElement, () => {
      expect(canvas.queryByRole("dialog")).toBeNull();
    });
  },
};

export const Working: Story = {
  tags: ["!test"],
  parameters: storyDocumentation(
    "While the agent works, the pill's ring carries a turning arc and the step in progress turns in the panel. A long plan scrolls inside the panel, opened at the step being worked on.",
  ),
  render: () => (
    <Frame>
      <ComposerTray defaultOpen="plan">
        <ComposerTrayRow>
          <ComposerTrayItems label="This chat">
            <PlanItem steps={long} running />
          </ComposerTrayItems>
        </ComposerTrayRow>
        <PlanPanel steps={long} running />
      </ComposerTray>
      <Composer />
    </Frame>
  ),
};

function Extras() {
  const [picked, setPicked] = React.useState("");
  return (
    <>
      <output hidden data-picked={picked} />
      <TrayPill value="outputs" opens={false} icon={<Files />} count="3">
        Outputs
      </TrayPill>
      <TrayPill
        value="review"
        opens={false}
        icon={<ListChecks />}
        count="4 files"
      >
        Review
      </TrayPill>
      <TrayPill value="deploy" opens={false} icon={<Globe />} count="2/3">
        Deploy
      </TrayPill>
      <TrayPill value="server" icon={<SquareTerminal />} count="running">
        Dev server
      </TrayPill>
      <TrayPill
        value="preview"
        opens={false}
        disabled
        icon={<Globe />}
        count=":5173"
      >
        Preview
      </TrayPill>
      <TrayPill
        value="doc"
        opens={false}
        icon={<Files />}
        onClick={() => setPicked("doc")}
      >
        Triage doc
      </TrayPill>
    </>
  );
}

function ServerPanel() {
  return (
    <TrayPanel value="server" title="Dev server" count="running">
      <p className="m-0 px-2 py-1.5 font-mono nessa-text-2 text-muted-foreground">
        VITE ready · http://localhost:5173
      </p>
    </TrayPanel>
  );
}

const shownPills = (root: HTMLElement) =>
  Array.from(
    root.querySelectorAll<HTMLElement>("[data-slot=tray-pill]"),
  ).filter((pill) => !pill.closest("[data-stacked]"));

export const ManyItems: Story = {
  parameters: storyDocumentation(
    'More items than fit: the row keeps the ones that fit and a "+N" pill opens the rest stacked as a list, where picking one opens its panel in the same place. Arrow keys move between the pills. The trailing slot keeps scroll-to-latest at the right end of the same row, inline, so it never covers a pill.',
  ),
  render: () => (
    <Frame>
      <MessageScroller className="flex min-h-0 flex-1 flex-col">
        <MessageScrollerViewport className="min-h-0 flex-1">
          <MessageScrollerContent className="flex flex-col gap-3 p-2 nessa-text-4">
            {Array.from({ length: 30 }, (_, i) => (
              <p key={i} className="m-0 text-muted-foreground">
                Message {i + 1}
              </p>
            ))}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <ComposerTray>
          <ComposerTrayRow>
            <ComposerTrayItems label="This chat">
              <PlanItem steps={triage} running={false} />
              <Extras />
            </ComposerTrayItems>
            <ComposerTrayTrailing>
              <MessageScrollerButton placement="inline" />
            </ComposerTrayTrailing>
          </ComposerTrayRow>
          <PlanPanel steps={triage} running={false} />
          <ServerPanel />
        </ComposerTray>
      </MessageScroller>
      <Composer />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const more = await canvas.findByRole("button", { name: /more$/ });
    const pills = shownPills(canvasElement);
    await expect(pills.at(-1)).toBe(more);
    pills[0]!.focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(pills[1]).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect(pills[0]).toHaveFocus();
    const row = canvasElement.querySelector("[data-slot=composer-tray-items]")!;
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    await userEvent.click(more);
    const stack = await canvas.findByRole("dialog", {
      name: "More in this chat",
    });
    await waitForSettled(canvasElement, () => {
      expect(stack).toBeVisible();
    });
    const rows = within(stack).getAllByRole("listitem");
    await expect(more.textContent).toBe(`+${rows.length}`);
    await expect(
      within(stack).getByRole("button", { name: /Preview/ }),
    ).toBeDisabled();
    await userEvent.click(
      within(stack).getByRole("button", { name: /Triage doc/ }),
    );
    await expect(
      canvasElement.querySelector("output[data-picked]"),
    ).toHaveAttribute("data-picked", "doc");
    await userEvent.click(
      within(stack).getByRole("button", { name: /Dev server/ }),
    );
    const plan = await canvas.findByRole("dialog", { name: "Dev server" });
    await expect(more).toHaveFocus();
    await waitForSettled(canvasElement, () => {
      expect(plan).toBeVisible();
    });
    await expect(within(plan).getByText(/localhost:5173/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitForSettled(canvasElement, () => {
      expect(canvas.queryByRole("dialog")).toBeNull();
    });
    await expect(more).toHaveFocus();
    const button = canvasElement.querySelector(
      "[data-slot=message-scroller-button]",
    );
    await expect(button).toHaveAttribute("data-placement", "inline");
    await waitFor(() =>
      expect(
        canvasElement
          .querySelector("[data-slot=composer-tray-trailing]")
          ?.contains(button),
      ).toBe(true),
    );
    // Deleting the row just before a disabled one moves focus past it.
    await userEvent.click(more);
    const again = await canvas.findByRole("dialog", {
      name: "More in this chat",
    });
    await waitForSettled(canvasElement, () => {
      expect(again).toBeVisible();
    });
    // DOM order is the order shown: Tab and screen readers read it so.
    const picks = Array.from(
      again.querySelectorAll<HTMLButtonElement>("[data-slot=tray-stack-pick]"),
    );
    const disabledAt = picks.findIndex((pick) => pick.disabled);
    await expect(disabledAt).toBeGreaterThan(0);
    picks[disabledAt - 1]!.focus();
    await userEvent.keyboard("{Delete}");
    await expect(picks[disabledAt + 1] ?? picks[disabledAt - 2]).toHaveFocus();
    // The deleted row is gone before the story ends, so nothing is checked
    // halfway through its fade.
    await waitForSettled(canvasElement, () => {
      expect(picks[disabledAt - 1]!.isConnected).toBe(false);
    });
  },
};

export const Resizing: Story = {
  parameters: storyDocumentation(
    "When the tray narrows or widens, a pill moves between the row and the stack. Focus follows it: a focused pill that goes into the stack hands focus to the +N pill, and a focused stack row that gets room again hands it to its pill. The stack lists its rows in the order the row holds them, in the DOM too, however they arrived.",
  ),
  render: () => (
    <div data-resize className="w-[38rem]">
      <ComposerTray>
        <ComposerTrayRow>
          <ComposerTrayItems label="This chat">
            <PlanItem steps={triage} running={false} />
            <Extras />
          </ComposerTrayItems>
        </ComposerTrayRow>
        <PlanPanel steps={triage} running={false} />
        <ServerPanel />
      </ComposerTray>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvasElement.querySelector<HTMLElement>("[data-resize]")!;
    const item = (value: string) =>
      canvasElement.querySelector<HTMLElement>(
        `[data-slot=tray-item][data-value="${value}"]`,
      )!;
    const pillOf = (value: string) =>
      item(value).querySelector<HTMLElement>("[data-slot=tray-pill]")!;
    box.style.width = "80rem";
    await waitFor(() =>
      expect(item("doc").hasAttribute("data-stacked")).toBe(false),
    );
    pillOf("doc").focus();
    box.style.width = "34rem";
    const more = await canvas.findByRole("button", { name: /more$/ });
    await waitFor(() => expect(more).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    const stack = await canvas.findByRole("dialog", {
      name: "More in this chat",
    });
    await waitForSettled(canvasElement, () => {
      expect(stack).toBeVisible();
    });
    box.style.width = "20rem";
    const order = ["outputs", "review", "deploy", "server", "preview", "doc"];
    await waitFor(() => {
      const shown = Array.from(
        stack.querySelectorAll<HTMLElement>("[data-slot=tray-stack-row]"),
      ).map((row) => row.dataset.value!);
      expect(shown.length).toBeGreaterThan(2);
      expect(shown).toEqual(order.filter((value) => shown.includes(value)));
    });
    within(stack)
      .getByRole("button", { name: /Triage doc/ })
      .focus();
    box.style.width = "80rem";
    await waitFor(() => expect(pillOf("doc")).toHaveFocus());
  },
};

export const Scrolling: Story = {
  parameters: storyDocumentation(
    'With overflow="scroll" the row scrolls sideways under a fade at the far end instead of stacking.',
  ),
  render: () => (
    <Frame>
      <ComposerTray>
        <ComposerTrayRow>
          <ComposerTrayItems label="This chat" overflow="scroll">
            <PlanItem steps={triage} running={false} />
            <Extras />
          </ComposerTrayItems>
        </ComposerTrayRow>
        <PlanPanel steps={triage} running={false} />
      </ComposerTray>
      <Composer />
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const row = canvasElement.querySelector("[data-slot=composer-tray-items]")!;
    await waitFor(() => expect(row).toHaveAttribute("data-overflowing"));
    await expect(canvasElement.querySelector("[data-stack-pill]")).toBeNull();
    // An open panel follows its pill as the row scrolls under it.
    const pill = within(canvasElement).getByRole("button", { name: /^Plan/ });
    await userEvent.click(pill);
    const panel = await within(canvasElement).findByRole("dialog", { name: "Plan" });
    await waitForSettled(canvasElement, () => {
      expect(panel).toBeVisible();
    });
    row.scrollLeft = 40;
    await waitFor(() => expect(row.scrollLeft).toBeGreaterThan(0));
    await waitFor(() => expect(offCentre(panel, pill)).toBeLessThanOrEqual(1));
    await userEvent.keyboard("{Escape}");
    await waitForSettled(canvasElement, () => {
      expect(within(canvasElement).queryByRole("dialog")).toBeNull();
    });
  },
};

function Removable() {
  const [version, setVersion] = React.useState(1);
  return (
    <Frame>
      <button
        type="button"
        className="mb-auto self-start rounded-md border border-border px-2 py-1 nessa-text-2"
        onClick={() => setVersion((v) => v + 1)}
      >
        Agent updates the plan
      </button>
      <ComposerTray ref={(node) => node?.setAttribute("data-host-ref", "")}>
        <ComposerTrayRow>
          <ComposerTrayItems label="This chat">
            <PlanItemVersioned steps={triage} version={version} />
            <TrayPill value="outputs" opens={false} icon={<Files />} count="3">
              Outputs
            </TrayPill>
            <TrayPill value="deploy" opens={false} disabled icon={<Globe />}>
              Deploy
            </TrayPill>
            <TrayPill
              value="review"
              opens={false}
              icon={<ListChecks />}
              count="4 files"
            >
              Review
            </TrayPill>
          </ComposerTrayItems>
        </ComposerTrayRow>
        <PlanPanel steps={triage} running={false} />
      </ComposerTray>
      <Composer />
    </Frame>
  );
}

function PlanItemVersioned({
  steps,
  version,
}: {
  steps: PlanEntry[];
  version: number;
}) {
  const progress = planProgress(steps, false);
  return (
    <TrayPill
      value="plan"
      version={version}
      icon={
        <PlanStepGlyph status={planStatus(steps, false)} className="size-3.5" />
      }
      count={`${progress.settled}/${progress.total}`}
    >
      Plan
    </TrayPill>
  );
}

export const Remove: Story = {
  parameters: storyDocumentation(
    "Hovering a pill turns its icon into a ×; clicking it, or Delete on a focused pill, takes the pill off the tray and focus moves to the next one. A removed pill stays gone while the tray is mounted, until its item moves on: the plan comes back when the agent updates it. Key the tray by chat and every pill is back on the next visit.",
  ),
  render: () => <Removable />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // A host's own ref rides along with the tray's: removal below only
    // works while the tray still holds its root.
    await expect(
      canvasElement.querySelector("[data-slot=composer-tray]"),
    ).toHaveAttribute("data-host-ref");
    const firstPlan = canvas.getByRole("button", { name: /^Plan/ });
    await userEvent.click(firstPlan);
    const panel = await canvas.findByRole("dialog", { name: "Plan" });
    const outputs = canvas.getByRole("button", { name: /Outputs/ });
    const item = outputs.closest<HTMLElement>("[data-slot=tray-item]")!;
    // The × shows on hover (checked in real-pointer screenshots); a click
    // on it is what removes the pill.
    within(item)
      .getByRole("button", { name: "Remove from tray", hidden: true })
      .click();
    await waitForSettled(canvasElement, () => {
      expect(canvas.queryByRole("button", { name: /Outputs/ })).toBeNull();
    });
    // The row closed up around the removed pill, and the open panel moved
    // with its pill though nothing it watches changed size.
    await expect(panel).toBeVisible();
    await expect(offCentre(panel, firstPlan)).toBeLessThanOrEqual(1);
    await userEvent.keyboard("{Escape}");
    await waitForSettled(canvasElement, () => {
      expect(canvas.queryByRole("dialog")).toBeNull();
    });
    const plan = canvas.getByRole("button", { name: /^Plan/ });
    plan.focus();
    await userEvent.keyboard("{Delete}");
    await waitForSettled(canvasElement, () => {
      expect(canvas.queryByRole("button", { name: /^Plan/ })).toBeNull();
    });
    await expect(canvas.getByRole("button", { name: /Review/ })).toHaveFocus();
    await userEvent.click(
      canvas.getByRole("button", { name: "Agent updates the plan" }),
    );
    await waitForSettled(canvasElement, () => {
      expect(canvas.getByRole("button", { name: /^Plan/ })).toBeVisible();
    });
    await expect(canvas.queryByRole("button", { name: /Outputs/ })).toBeNull();
    // Arrow keys pass over a disabled pill.
    canvas.getByRole("button", { name: /^Plan/ }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("button", { name: /Review/ })).toHaveFocus();
    // The agent updating the plan while its pill fades out keeps the new
    // plan: the removal was of the version the person dismissed.
    const planItem = canvas
      .getByRole("button", { name: /^Plan/ })
      .closest<HTMLElement>("[data-slot=tray-item]")!;
    within(planItem)
      .getByRole("button", { name: "Remove from tray", hidden: true })
      .click();
    await userEvent.click(
      canvas.getByRole("button", { name: "Agent updates the plan" }),
    );
    await waitForSettled(canvasElement, () => {
      const plan = canvas.getByRole("button", { name: /^Plan/ });
      expect(
        plan.closest("[data-slot=tray-item]")?.hasAttribute("data-leaving"),
      ).toBe(false);
      expect(plan).toBeVisible();
    });
  },
};

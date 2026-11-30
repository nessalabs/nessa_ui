import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { AppWindow, Pin, RefreshCw, Trash2 } from "lucide-react";
import {
  Button,
  DropdownMenuItem,
  DropdownMenuSeparator,
  FileTree,
  FocusView,
  type FocusViewProps,
} from "@nessalabs/ui";

import { finishStoryTransitions } from "./finish-story-transitions";
import { storyDocumentation } from "./story-documentation";

const paths = [
  "data/pane-sizes.csv",
  "data/drag-trace.json",
  "data/benchmarks.html",
  "docs/pane-layout-plan.md",
  "docs/release-notes.md",
  "docs/checklist.md",
  "images/drop-target.png",
  "logs/pane-tests.log",
];

const chatLines = [
  { from: "you", text: "Let the workspace hold two or three conversations side by side." },
  { from: "agent", text: "The shell already owns one SplitView for the sidebars, so I'd keep panes in a second, nested group." },
  { from: "you", text: "Good. Cap it at four — past that nothing is readable at 1440." },
];

function ChatTranscript() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pb-5 nessa-text-4 text-foreground">
      {chatLines.map((line, index) => (
        <p
          key={index}
          className={line.from === "you" ? "m-0 self-end rounded-2xl bg-muted px-4 py-2.5" : "m-0"}
        >
          {line.text}
        </p>
      ))}
    </div>
  );
}

const menu = (
  <>
    <DropdownMenuItem>
      <AppWindow aria-hidden="true" />
      Open in new window
    </DropdownMenuItem>
    <DropdownMenuItem>
      <Pin aria-hidden="true" />
      Pin to sidebar
    </DropdownMenuItem>
    <DropdownMenuSeparator />
    <DropdownMenuItem>
      <RefreshCw aria-hidden="true" />
      Refresh
    </DropdownMenuItem>
    <DropdownMenuSeparator />
    <DropdownMenuItem variant="destructive">
      <Trash2 aria-hidden="true" />
      Delete
    </DropdownMenuItem>
  </>
);

interface ExampleProps {
  onOpenChange?: (open: boolean) => void;
  startHidden?: boolean;
  available?: boolean;
  withChat?: boolean;
  chatShown?: boolean;
  withMenu?: boolean;
  withSidebar?: boolean;
}

function Example({
  onOpenChange,
  startHidden = false,
  available = true,
  withChat = true,
  chatShown = false,
  withMenu = true,
  withSidebar = true,
}: ExampleProps) {
  const [open, setOpen] = React.useState(true);
  const [hidden, setHidden] = React.useState(startHidden);
  const [shown, setShown] = React.useState(chatShown);
  const [selected, setSelected] = React.useState<string | null>("docs/pane-layout-plan.md");
  const props: FocusViewProps = {
    open,
    onOpenChange: (next) => {
      setOpen(next);
      onOpenChange?.(next);
    },
    title: "Outputs",
    description: "Split panes for the chat workspace",
    ...(withSidebar
      ? {
          sidebar: {
            label: "Files",
            available,
            hidden,
            onHiddenChange: setHidden,
            content: <FileTree paths={paths} label="Outputs" selected={selected} onSelect={setSelected} />,
          },
        }
      : {}),
    ...(withMenu ? { menu } : {}),
    ...(withChat
      ? {
          sideChat: {
            label: "Split panes for the chat workspace",
            shown,
            onShownChange: setShown,
            content: <ChatTranscript />,
          },
        }
      : {}),
    toolbar: <span className="nessa-text-3 text-muted-foreground">{selected}</span>,
    children: (
      <div className="max-w-[47.5rem] py-4 nessa-text-4 text-foreground">
        <h2 className="m-0 mb-3 nessa-text-6 font-semibold">Pane layout plan</h2>
        <p className="m-0">
          Panes are kept as fractions of the chat area, so resizing the window keeps every pane's share.
        </p>
      </div>
    ),
  };
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open outputs</Button>
      <FocusView {...props} />
    </>
  );
}

const meta = {
  title: "Workspace/FocusView",
  component: FocusView,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "One large view over the window, for a chat's Decisions, Outputs or Changes. Every part is optional and owned by the host: a sidebar whose toggle sits pinned at the top-left corner and folds the column open and shut, a ⋯ menu, the chat it came from shown beside it, a toolbar row, and close. ⌥⌘S folds the sidebar, ⌥⌘C shows or hides the chat, Escape closes. The title names the view and sits above the sidebar; with the sidebar folded it is still the dialog's name.",
      },
    },
  },
  args: {
    open: true,
    onOpenChange: fn(),
    title: "Outputs",
    children: null,
  },
} satisfies Meta<typeof FocusView>;

export default meta;
type Story = StoryObj<typeof meta>;

function view() {
  return within(document.body).getByRole("dialog", { name: "Outputs" });
}

function surface() {
  return document.querySelector<HTMLElement>("[data-slot=focus-view-surface]")!;
}

function finishMotion() {
  finishStoryTransitions(document.body);
  for (const animation of document.body.getAnimations({ subtree: true })) {
    if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish();
  }
}

async function settled(expectation: () => void) {
  await waitFor(() => {
    finishMotion();
    expectation();
  });
}

function firstTrack() {
  return getComputedStyle(surface()).gridTemplateColumns.split(" ")[0];
}

export const Outputs: Story = {
  parameters: storyDocumentation(
    "The Outputs frame: the tree in the sidebar, the ⋯ menu, the chat toggle and close. The toggle and ⌥⌘S fold the sidebar; the column animates because both of its states are `minmax()` tracks.",
  ),
  render: (args) => <Example onOpenChange={args.onOpenChange} />,
  play: async ({ args }) => {
    const dialog = await waitFor(() => view());
    await expect(dialog).toHaveAccessibleDescription("Split panes for the chat workspace");
    await settled(() => expect(firstTrack()).toBe("280px"));
    const toggle = within(dialog).getByRole("button", { name: "Hide sidebar" });
    await expect(toggle).not.toHaveAttribute("aria-expanded");
    await expect(toggle).toHaveAttribute("aria-keyshortcuts", "Alt+Meta+S");
    const offset = () => toggle.getBoundingClientRect().left - surface().getBoundingClientRect().left;
    const before = offset();
    await userEvent.click(toggle);
    await settled(() => expect(firstTrack()).toBe("0px"));
    await expect(within(dialog).getByRole("button", { name: "Show sidebar" })).toBe(toggle);
    await expect(offset()).toBe(before);
    await expect(document.querySelector("[data-slot=focus-view-sidebar-content]")).toHaveAttribute("inert");
    await expect(dialog).toHaveAccessibleName("Outputs");
    await userEvent.keyboard("{Alt>}{Meta>}s{/Meta}{/Alt}");
    await settled(() => expect(firstTrack()).toBe("280px"));
    await expect(document.querySelector("[data-slot=focus-view-sidebar-content]")).not.toHaveAttribute("inert");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(args.onOpenChange).toHaveBeenCalledWith(false));
    await waitFor(() => expect(document.querySelector("[data-slot=focus-view]")).toBeNull());
  },
};

export const SidebarFolds: Story = {
  parameters: storyDocumentation(
    "Mid-fold, the column is between its two widths: the change runs as an animation, not a jump at the halfway point.",
  ),
  render: () => <Example withChat={false} withMenu={false} />,
  play: async () => {
    const dialog = await waitFor(() => view());
    await settled(() => expect(firstTrack()).toBe("280px"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Hide sidebar" }));
    const transition = await waitFor(() => {
      const running = surface()
        .getAnimations()
        .find((animation) => animation instanceof CSSTransition && animation.transitionProperty === "grid-template-columns");
      expect(running).toBeDefined();
      return running as CSSTransition;
    });
    transition.pause();
    transition.currentTime = 130;
    const middle = Number.parseFloat(firstTrack());
    await expect(middle).toBeGreaterThan(0);
    await expect(middle).toBeLessThan(280);
    transition.finish();
    await settled(() => expect(firstTrack()).toBe("0px"));
  },
};

export const SideChat: Story = {
  parameters: storyDocumentation(
    "The chat it came from, beside the view. The toggle and ⌥⌘C show and hide it; its own close hands focus back to the toggle.",
  ),
  render: () => <Example />,
  play: async () => {
    const dialog = await waitFor(() => view());
    const toggle = within(dialog).getByRole("button", { name: "Show chat" });
    await expect(toggle).not.toHaveAttribute("aria-pressed");
    const chat = document.querySelector<HTMLElement>("[data-slot=focus-view-side-chat]")!;
    await expect(chat).toHaveAttribute("inert");
    await userEvent.keyboard("{Alt>}{Meta>}c{/Meta}{/Alt}");
    await settled(() => expect(getComputedStyle(chat).opacity).toBe("1"));
    await expect(chat).not.toHaveAttribute("inert");
    await expect(toggle).toHaveAccessibleName("Hide chat");
    await expect(within(chat).getByText("From")).toBeVisible();
    await expect(surface().getBoundingClientRect().right).toBeLessThan(chat.getBoundingClientRect().left);
    await userEvent.click(within(chat).getByRole("button", { name: "Hide chat" }));
    await settled(() => expect(getComputedStyle(chat).visibility).toBe("hidden"));
    await expect(toggle).toHaveFocus();
    await expect(toggle).toHaveAccessibleName("Show chat");
  },
};

export const Menu: Story = {
  parameters: storyDocumentation("The ⋯ menu holds the view's own actions; with no `menu` there is no button."),
  render: () => <Example />,
  play: async () => {
    const dialog = await waitFor(() => view());
    await userEvent.click(within(dialog).getByRole("button", { name: "More" }));
    const opened = await waitFor(() => within(document.body).getByRole("menu"));
    await expect(within(opened).getByRole("menuitem", { name: "Delete" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(document.body).queryByRole("menu")).toBeNull());
    await expect(view()).toBeInTheDocument();
    await settled(() =>
      expect(
        document.body.getAnimations({ subtree: true }).filter((animation) => animation.playState === "running"),
      ).toEqual([]),
    );
  },
};

export const SidebarUnavailable: Story = {
  parameters: storyDocumentation(
    "A view mode with no sidebar (Changes in Overview or Guide): no column and no toggle, and ⌥⌘S does nothing. The toolbar heads the view; the title still names the dialog.",
  ),
  render: () => <Example available={false} withMenu={false} />,
  play: async () => {
    const dialog = await waitFor(() => view());
    await settled(() => expect(firstTrack()).toBe("0px"));
    await expect(within(dialog).queryByRole("button", { name: /sidebar/ })).toBeNull();
    await expect(dialog).toHaveAccessibleName("Outputs");
    await expect(dialog).toHaveAccessibleDescription("Split panes for the chat workspace");
    const toolbar = document.querySelector<HTMLElement>("[data-slot=focus-view-toolbar]")!;
    await expect(toolbar.getBoundingClientRect().top - surface().getBoundingClientRect().top).toBeLessThan(16);
    await userEvent.keyboard("{Alt>}{Meta>}s{/Meta}{/Alt}");
    await settled(() => expect(firstTrack()).toBe("0px"));
  },
};

export const NoSidebar: Story = {
  parameters: storyDocumentation("Without a sidebar the title heads the view, clear of the actions."),
  render: () => <Example withSidebar={false} withMenu={false} />,
  play: async () => {
    const dialog = await waitFor(() => view());
    await settled(() => expect(within(dialog).getByRole("heading", { name: "Outputs" })).toBeVisible());
  },
};

function HostHides() {
  const [hidden, setHidden] = React.useState(false);
  const [shown, setShown] = React.useState(true);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "F2") setHidden(true);
      if (event.key === "F4") setShown(false);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);
  return (
    <FocusView
      open
      onOpenChange={() => {}}
      title="Outputs"
      sidebar={{
        label: "Files",
        available: true,
        hidden,
        onHiddenChange: setHidden,
        content: <Button variant="ghost">Inside the sidebar</Button>,
      }}
      sideChat={{ label: "Split panes", shown, onShownChange: setShown, content: <ChatTranscript /> }}
    >
      <p className="m-0">Body</p>
    </FocusView>
  );
}

export const HostHidesWithFocusInside: Story = {
  parameters: storyDocumentation(
    "The host folds the sidebar, or hides the chat, itself while focus is inside it: focus moves to that part's toggle instead of falling to the page.",
  ),
  render: () => <HostHides />,
  play: async () => {
    const dialog = await waitFor(() => view());
    const inside = within(dialog).getByRole("button", { name: "Inside the sidebar" });
    inside.focus();
    await expect(inside).toHaveFocus();
    await userEvent.keyboard("{F2}");
    await settled(() => expect(within(dialog).getByRole("button", { name: "Show sidebar" })).toHaveFocus());
    const hideChat = document.querySelector<HTMLElement>("[data-slot=focus-view-side-chat-hide]")!;
    hideChat.focus();
    await expect(hideChat).toHaveFocus();
    await userEvent.keyboard("{F4}");
    await settled(() => expect(within(dialog).getByRole("button", { name: "Show chat" })).toHaveFocus());
  },
};

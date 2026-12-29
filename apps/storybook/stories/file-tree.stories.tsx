import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor, within } from "storybook/test";
import { Button, FileIcon, FileTree } from "@nessalabs/ui";

import { storyDocumentation } from "./story-documentation";

const outputs = [
  "data/pane-sizes.csv",
  "data/drag-trace.json",
  "data/benchmarks.html",
  "docs/pane-layout-plan.md",
  "docs/release-notes.md",
  "docs/checklist.md",
  "images/drop-target.png",
  "images/focus-ring.png",
  "images/frame-budget.svg",
  "logs/pane-tests.log",
  "split-demo.mov",
  "layout-v2.fig",
];

const changes = [
  { path: "src/desktop/workspace/ui/panes/split-panes.tsx", status: "modified" as const },
  { path: "src/desktop/workspace/model/pane-layout.ts", status: "added" as const },
  { path: "src/desktop/workspace/model/drop-target.test.ts", status: "added" as const },
  { path: "src/desktop/workspace/model/focus.ts", status: "modified" as const },
  { path: "src/desktop/workspace/ui/panes/pane.css", status: "modified" as const },
  { path: "src/desktop/workspace/ui/legacy-columns.tsx", status: "deleted" as const },
];

function treeRoot(canvasElement: HTMLElement) {
  const host = [...canvasElement.querySelectorAll("[data-slot=file-tree] *")].find(
    (node) => node.shadowRoot,
  );
  return host?.shadowRoot ?? null;
}

function row(canvasElement: HTMLElement, path: string) {
  return treeRoot(canvasElement)?.querySelector<HTMLElement>(
    `[data-item-path="${CSS.escape(path)}"]`,
  ) ?? null;
}

const meta = {
  title: "Content/FileTree",
  component: FileTree,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A file tree drawn by @pierre/trees in the kit's tokens. Folders stay nested unless `joinFolders` puts a chain of single folders on one row, the selected and the hovered row take a soft fill, and a status per path marks changes. The host owns `selected`: a click reports the file through `onSelect`, and the tree always settles back on what the host says. `fileIconFor(path)` and `FileIcon` draw the same icon outside the tree, for tabs and file headers.",
      },
    },
  },
  args: {
    paths: outputs,
    label: "Outputs",
    onSelect: fn(),
  },
  decorators: [
    (Story, context) => (
      <div
        className="flex h-[26rem] flex-col rounded-xl border border-hairline bg-sidebar p-3 [--file-tree-surface:var(--sidebar)]"
        style={{ width: context.parameters.sidebarWidth ?? "17.5rem" }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FileTree>;

export default meta;
type Story = StoryObj<typeof meta>;

function Controlled(props: Partial<React.ComponentProps<typeof FileTree>> & { accept?: boolean }) {
  const { accept = true, onSelect, ...rest } = props;
  const [selected, setSelected] = React.useState<string | null>("docs/pane-layout-plan.md");
  return (
    <FileTree
      paths={outputs}
      label="Outputs"
      {...rest}
      selected={selected}
      onSelect={(path) => {
        onSelect?.(path);
        if (accept) setSelected(path);
      }}
    />
  );
}

export const Outputs: Story = {
  parameters: storyDocumentation(
    "A chat's published files. Clicking a file reports it and the host selects it; the pill moves with the host's choice.",
  ),
  render: (args) => <Controlled onSelect={args.onSelect} />,
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(row(canvasElement, "docs/pane-layout-plan.md")).not.toBeNull());
    await expect(row(canvasElement, "docs/pane-layout-plan.md")).toHaveAttribute("data-item-selected");
    await waitFor(() => expect(treeRoot(canvasElement)?.querySelector("[role=tree]")).toHaveAttribute("aria-label", "Outputs"));
    row(canvasElement, "data/drag-trace.json")!.click();
    await waitFor(() => expect(args.onSelect).toHaveBeenCalledWith("data/drag-trace.json"));
    await waitFor(() => expect(row(canvasElement, "data/drag-trace.json")).toHaveAttribute("data-item-selected"));
    await expect(row(canvasElement, "docs/pane-layout-plan.md")).not.toHaveAttribute("data-item-selected");
  },
};

export const HostRefuses: Story = {
  parameters: storyDocumentation(
    "A host that keeps its selection: the click is reported, and the pill returns to the file the host still holds.",
  ),
  render: (args) => <Controlled onSelect={args.onSelect} accept={false} />,
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(row(canvasElement, "docs/checklist.md")).not.toBeNull());
    row(canvasElement, "docs/checklist.md")!.click();
    await waitFor(() => expect(args.onSelect).toHaveBeenCalledWith("docs/checklist.md"));
    await waitFor(() => expect(row(canvasElement, "docs/pane-layout-plan.md")).toHaveAttribute("data-item-selected"));
    await expect(row(canvasElement, "docs/checklist.md")).not.toHaveAttribute("data-item-selected");
  },
};

export const PressedAgain: Story = {
  parameters: storyDocumentation(
    "Pressing the selected file again reports it again, once, so a reader who scrolled away gets back to it.",
  ),
  render: (args) => <Controlled onSelect={args.onSelect} />,
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(row(canvasElement, "data/drag-trace.json")).not.toBeNull());
    row(canvasElement, "data/drag-trace.json")!.click();
    await waitFor(() => expect(row(canvasElement, "data/drag-trace.json")).toHaveAttribute("data-item-selected"));
    await expect(args.onSelect).toHaveBeenCalledTimes(1);
    row(canvasElement, "data/drag-trace.json")!.click();
    await expect(args.onSelect).toHaveBeenCalledTimes(2);
    await expect(args.onSelect).toHaveBeenLastCalledWith("data/drag-trace.json");
  },
};

export const FolderClick: Story = {
  parameters: storyDocumentation(
    "A folder folds and unfolds; it is never reported as a selection, and the selected file keeps its pill.",
  ),
  render: (args) => <Controlled onSelect={args.onSelect} />,
  play: async ({ canvasElement, args }) => {
    await waitFor(() => expect(row(canvasElement, "images/")).not.toBeNull());
    row(canvasElement, "images/")!.click();
    await Promise.resolve();
    await expect(row(canvasElement, "images/")).not.toHaveAttribute("data-item-selected");
    await waitFor(() => expect(row(canvasElement, "images/drop-target.png")).toBeNull());
    await expect(args.onSelect).not.toHaveBeenCalled();
    await waitFor(() => expect(row(canvasElement, "docs/pane-layout-plan.md")).toHaveAttribute("data-item-selected"));
  },
};

export const StickyFolders: Story = {
  parameters: storyDocumentation(
    "`stickyFolders` keeps the folders of the topmost row in view while their files scroll; pressing one folds it. The fill of a row starts at its icon, held at the top or not.",
  ),
  args: {
    paths: Array.from({ length: 80 }, (_, index) => `services/queue/${index < 40 ? "jobs" : "leases"}/file-${String(index).padStart(2, "0")}.ts`),
    label: "Changed files",
    selected: null,
    stickyFolders: true,
  },
  play: async ({ canvasElement }) => {
    const held = () => [...(treeRoot(canvasElement)?.querySelectorAll<HTMLElement>("[data-file-tree-sticky-row]") ?? [])];
    const fillStart = (node: HTMLElement) => node.getBoundingClientRect().left + parseFloat(getComputedStyle(node, "::before").left);
    const iconStart = (node: HTMLElement) => node.querySelector("[data-item-section='icon']")!.getBoundingClientRect().left;
    await waitFor(() => expect(row(canvasElement, "services/queue/jobs/")).not.toBeNull());
    const scroller = treeRoot(canvasElement)!.querySelector<HTMLElement>("[data-file-tree-virtualized-scroll]")!;
    scroller.scrollTop = 400;
    await waitFor(() => expect(held().map((node) => node.dataset.itemPath)).toEqual(["services/", "services/queue/", "services/queue/jobs/"]));
    const shown = [...treeRoot(canvasElement)!.querySelectorAll<HTMLElement>("button[data-type='item']")];
    for (const node of shown) await expect(Math.abs(iconStart(node) - fillStart(node) - 8)).toBeLessThan(1);
    for (const node of held()) await expect(getComputedStyle(node).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    await waitFor(() => {
      const entry = treeRoot(canvasElement)?.querySelector("button[data-type='item'][tabindex='0']");
      expect(entry).not.toBeNull();
      expect(entry!.getBoundingClientRect().top).toBeGreaterThanOrEqual(held()[2]!.getBoundingClientRect().bottom - 1);
    });
    await expect(scroller.scrollTop).toBe(400);
    held()[2]!.click();
    await waitFor(() => expect(treeRoot(canvasElement)?.querySelector("[data-item-path='services/queue/jobs/']:not([data-file-tree-sticky-row])")).toHaveAttribute("aria-expanded", "false"));
  },
};

function Growing() {
  const [paths, setPaths] = React.useState(["services/queue/worker.ts"]);
  return (
    <>
      <Button size="sm" onClick={() => setPaths([...Array.from({ length: 60 }, (_, index) => `docs/page-${String(index).padStart(2, "0")}.md`), "services/queue/worker.ts"])}>
        Load the rest
      </Button>
      <FileTree paths={paths} label="Changed files" stickyFolders />
    </>
  );
}

export const FilesArriving: Story = {
  parameters: storyDocumentation(
    "Files that arrive above push the row that takes Tab out of view; a row in view takes its place.",
  ),
  render: () => <Growing />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(row(canvasElement, "services/queue/worker.ts")).not.toBeNull());
    within(canvasElement).getByRole("button", { name: "Load the rest" }).click();
    await waitFor(() => expect(row(canvasElement, "docs/")).not.toBeNull());
    await waitFor(() => expect(treeRoot(canvasElement)?.querySelector("button[tabindex='0']")).toHaveAttribute("data-item-path", "docs/"));
  },
};

export const Changes: Story = {
  parameters: {
    ...storyDocumentation(
      "A change's files with their status, every folder its own row, in the wider 21rem sidebar. A name too long for its row is cut at its end, never in the middle.",
    ),
    sidebarWidth: "21rem",
  },
  args: {
    paths: [...changes.map((change) => change.path), "src/desktop/workspace/ui/panes/a-very-long-component-name-that-runs-past-the-edge.tsx"],
    status: changes,
    label: "Changed files",
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(row(canvasElement, "src/desktop/workspace/model/pane-layout.ts")).not.toBeNull());
    await expect(row(canvasElement, "src/")).not.toBeNull();
    await expect(row(canvasElement, "src/desktop/")).not.toBeNull();
  },
};

export const JoinedFolders: Story = {
  parameters: {
    ...storyDocumentation(
      "`joinFolders` puts folders that hold only one folder on one row, so deep paths leave room for names. A row too long is cut at its end.",
    ),
    sidebarWidth: "21rem",
  },
  args: {
    paths: [...changes.map((change) => change.path), "packages/a-package-with-a-long-name/src/features/background/adapters/registry.ts"],
    status: changes,
    label: "Changed files",
    joinFolders: true,
    selected: "src/desktop/workspace/ui/panes/pane.css",
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(row(canvasElement, "src/desktop/workspace/ui/panes/pane.css")).not.toBeNull());
    await expect(row(canvasElement, "src/")).toBeNull();
    await expect(row(canvasElement, "src/desktop/workspace/")).toHaveAccessibleName("src / desktop / workspace");
    const long = row(canvasElement, "packages/a-package-with-a-long-name/src/features/background/adapters/")!;
    const content = long.querySelector<HTMLElement>("[data-item-section=content]")!;
    await expect(content.scrollWidth).toBeGreaterThan(content.clientWidth);
    await expect(getComputedStyle(content.querySelector("[data-item-flattened-subitems]")!).display).toBe("inline");
  },
};

export const Icons: Story = {
  parameters: storyDocumentation(
    "`FileIcon` draws the tree's icon for a path anywhere else, in the same colours.",
  ),
  render: () => (
    <ul className="m-0 grid list-none gap-2 p-0 nessa-text-3 text-foreground">
      {[...outputs, "src/app.tsx", "src/model.ts", "Cargo.toml"].map((path) => (
        <li key={path} className="flex items-center gap-2">
          <FileIcon path={path} className="size-3" />
          {path}
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvasElement }) => {
    const icons = canvasElement.querySelectorAll("[data-slot=file-icon]");
    await expect(icons.length).toBe(outputs.length + 3);
    await expect(canvasElement.querySelector("[data-icon-token=markdown]")).not.toBeNull();
    await expect(canvasElement.querySelector("[data-icon-token=react]")).not.toBeNull();
  },
};

function PublishAndOpen() {
  const [state, setState] = React.useState<{ paths: string[]; selected: string | null }>({
    paths: outputs,
    selected: null,
  });
  React.useEffect(() => {
    const timer = setTimeout(
      () => setState({ paths: [...outputs, "docs/handoff.md"], selected: "docs/handoff.md" }),
      50,
    );
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="flex h-[22rem] w-[17.5rem] flex-col">
      <FileTree
        paths={state.paths}
        selected={state.selected}
        onSelect={() => {}}
        label="Outputs"
        initialExpansion="closed"
      />
    </div>
  );
}

export const PublishedAndOpened: Story = {
  parameters: storyDocumentation(
    "A file arrives and the host selects it in the same render, inside a folded folder: the tree opens the folder and shows the selected row.",
  ),
  render: () => <PublishAndOpen />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(row(canvasElement, "docs/handoff.md")).toHaveAttribute("data-item-selected"));
    await expect(row(canvasElement, "docs/")).toHaveAttribute("aria-expanded", "true");
  },
};

function KeepsFolders() {
  const [paths, setPaths] = React.useState(outputs);
  const treeRef = React.useRef<HTMLDivElement | null>(null);
  return (
    <div className="flex h-[22rem] w-[17.5rem] flex-col">
      <Button variant="outline" size="sm" onClick={() => setPaths((current) => [...current, "docs/handoff.md"])}>
        Publish
      </Button>
      <FileTree ref={treeRef} paths={paths} selected="docs/release-notes.md" onSelect={() => {}} label="Outputs" />
    </div>
  );
}

export const PublishKeepsFolders: Story = {
  parameters: storyDocumentation(
    "A new file arrives while the person has folded a folder: the folder stays folded, the selected row stays in view, and the new file appears.",
  ),
  render: () => <KeepsFolders />,
  play: async ({ canvasElement }) => {
    const images = await waitFor(() => {
      const found = row(canvasElement, "images/");
      expect(found).toHaveAttribute("aria-expanded", "true");
      return found!;
    });
    images.click();
    await waitFor(() => expect(row(canvasElement, "images/")).toHaveAttribute("aria-expanded", "false"));
    within(canvasElement).getByRole("button", { name: "Publish" }).click();
    await waitFor(() => expect(row(canvasElement, "docs/handoff.md")).not.toBeNull());
    await expect(row(canvasElement, "images/")).toHaveAttribute("aria-expanded", "false");
    await expect(row(canvasElement, "docs/release-notes.md")).toHaveAttribute("data-item-selected");
    await waitFor(() => expect(treeRoot(canvasElement)?.querySelector("[role=tree]")).toHaveAttribute("aria-label", "Outputs"));
  },
};

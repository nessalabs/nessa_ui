import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { AppWindow, Pin, RefreshCw, Trash2 } from "lucide-react";
import {
  Button,
  DropdownMenuItem,
  DropdownMenuSeparator,
  FileBrowser,
  FileBrowserMarkdown,
  FocusView,
  closeFileTab,
  openFileTab,
  activateFileTab,
  type FileBrowserFile,
  type FileBrowserMarkdownProps,
  type FileTabs,
} from "@nessalabs/ui";

import { storyDocumentation } from "./story-documentation";

const planMarkdown = `# Pane layout plan

Panes are kept as **fractions** of the chat area, so resizing the window keeps every pane's share. A dropped chat opens beside the pane under the pointer; past four panes the drop *replaces* that pane instead.

## Steps

1. Nested \`SplitView\` group inside the chat area
2. Drop targets with a live outline
3. Focus ring on the focused pane (\`--desktop-light-edge\`)

## Open questions

- [x] Cap at four panes
- [ ] Keep sizes per channel?

| Pane | Fraction | Min width |
| --- | --- | --- |
| left | 0.25 | 320 px |
| middle | 0.45 | 480 px |
| right | 0.30 | 360 px |

> Past four, nothing is readable at 1440.

\`\`\`ts
export const MAX_PANES = 4
\`\`\`
`;

const contents: Record<string, string> = {
  "docs/pane-layout-plan.md": planMarkdown,
  "docs/release-notes.md": planMarkdown.replace("Pane layout plan", "Release notes"),
  "docs/checklist.md": planMarkdown.replace("Pane layout plan", "Checklist"),
  "data/pane-sizes.csv": "pane,fraction,min px\nleft,.25,320\nmiddle,.45,480\nright,.30,360\n",
  "data/drag-trace.json": '{\n  "drag": "chat:split-panes",\n  "over": "pane:2",\n  "edge": "right",\n  "frames": 58,\n  "dropped": true\n}\n',
  "data/benchmarks.html": "<table><tr><td>open pane</td><td>11 ms</td></tr></table>\n",
  "logs/pane-tests.log": "PASS panes/fraction.test.ts (12)\nPASS panes/drop-target.test.ts (8)\n\nTests: 25 passed\n",
  "images/frame-budget.svg":
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" rx="12" fill="#6b7280"/></svg>',
};

const mimeTypes: Record<string, string> = {
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  html: "text/html",
  log: "text/plain",
  svg: "image/svg+xml",
  png: "image/png",
  mov: "video/quicktime",
  fig: "application/octet-stream",
};

const times = ["06:51 AM", "06:40 AM", "06:22 AM", "05:58 AM", "05:41 AM", "05:30 AM", "05:12 AM", "05:02 AM", "04:50 AM", "04:31 AM", "04:12 AM", "03:55 AM"];

const files: FileBrowserFile[] = [
  "docs/pane-layout-plan.md",
  "docs/release-notes.md",
  "data/pane-sizes.csv",
  "docs/checklist.md",
  "images/drop-target.png",
  "images/focus-ring.png",
  "data/drag-trace.json",
  "data/benchmarks.html",
  "images/frame-budget.svg",
  "logs/pane-tests.log",
  "split-demo.mov",
  "layout-v2.fig",
].map((path, index) => ({
  id: `output-${index}`,
  path,
  mimeType: mimeTypes[path.split(".").pop()!]!,
  size: [4200, 2100, 640, 1800, 88000, 96000, 41000, 120000, 3400, 2600, 4800000, 230000][index]!,
  version: "1",
  meta: `Published by Claude · Today ${times[index]}`,
}));

function loadFile(id: string): Promise<Blob> {
  const file = files.find((each) => each.id === id)!;
  return Promise.resolve(new Blob([contents[file.path] ?? ""], { type: file.mimeType }));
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

const chatLines = [
  "Let the workspace hold two or three conversations side by side. Dragging a session onto the chat area should open it in a split.",
  "The shell already owns one SplitView for the sidebars, so I'd keep panes in a second, nested group. Each pane stores a fraction of the chat area rather than a pixel width.",
  "Good. Cap it at four — past that nothing is readable at 1440.",
];

function ChatTranscript() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5 nessa-text-4 text-foreground">
      {chatLines.map((text, index) => (
        <p key={index} className={index % 2 === 0 ? "m-0 ms-16 rounded-2xl bg-muted px-4 py-2.5" : "m-0"}>
          {text}
        </p>
      ))}
    </div>
  );
}

function useTabs(initial: FileTabs) {
  const [tabs, setTabs] = React.useState(initial);
  return {
    tabs,
    onOpen: (id: string) => setTabs((current) => openFileTab(current, id)),
    onClose: (id: string) => setTabs((current) => closeFileTab(current, id)),
    onActivate: (id: string) => setTabs((current) => activateFileTab(current, id)),
  };
}

const actions = () => (
  <>
    <Button variant="ghost" size="sm">
      Open
    </Button>
    <Button variant="ghost" size="sm">
      Save…
    </Button>
  </>
);

const InDocs = React.createContext(false);

interface OutputsViewProps {
  files?: readonly FileBrowserFile[];
  chatShown?: boolean;
  load?: (id: string) => Promise<Blob>;
  onOpen?: (id: string) => void;
  initial?: FileTabs;
  total?: number;
}

function OutputsView({
  files: shownFiles = files,
  chatShown = false,
  load = loadFile,
  onOpen,
  initial = { open: ["output-0", "output-1"], active: "output-0" },
  total = files.length,
}: OutputsViewProps) {
  const inDocs = React.useContext(InDocs);
  const [open, setOpen] = React.useState(!inDocs);
  const [hidden, setHidden] = React.useState(false);
  const [shown, setShown] = React.useState(chatShown);
  const state = useTabs(initial);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open outputs</Button>
      <FileBrowser
        files={shownFiles}
        total={total}
        open={state.tabs.open}
        active={state.tabs.active}
        onOpen={(id) => {
          onOpen?.(id);
          state.onOpen(id);
        }}
        onClose={state.onClose}
        onActivate={state.onActivate}
        load={load}
        actions={actions}
        label="Outputs"
      >
        {({ tree, tabs, preview }) => (
          <FocusView
            open={open}
            onOpenChange={setOpen}
            title="Outputs"
            description="Split panes for the chat workspace"
            sidebar={{ label: "Files", content: tree, available: true, hidden, onHiddenChange: setHidden }}
            menu={menu}
            sideChat={{
              label: "Split panes for the chat workspace",
              shown,
              onShownChange: setShown,
              content: <ChatTranscript />,
            }}
            toolbar={tabs}
          >
            {preview}
          </FocusView>
        )}
      </FileBrowser>
    </>
  );
}

const meta = {
  title: "Workspace/FileBrowser",
  component: FileBrowser,
  tags: ["autodocs", "test"],
  decorators: [
    (Story, context) => (
      <InDocs.Provider value={context.viewMode === "docs"}>
        <Story />
      </InDocs.Provider>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "A chat's files: a FileTree, the open files as plain ChatTabs wearing the tree's icons, and the active file through FilePreview, Markdown read like a reply (Words, in ReplyMarkdown's classes). The host owns which files are open and which is active (`openFileTab`, `closeFileTab`, `pruneFileTabs` give it the rules), and loads bytes on request; an answer for a file shows only if it is the latest request for that file as it is now. Pass `children` to place the tree, tabs and preview in a FocusView.",
      },
    },
  },
  args: {
    files,
    total: files.length,
    open: [],
    active: null,
    onOpen: fn(),
    onClose: fn(),
    onActivate: fn(),
    load: loadFile,
  },
} satisfies Meta<typeof FileBrowser>;

export default meta;
type Story = StoryObj<typeof meta>;

const FIRST_LOAD = { timeout: 5000 };

async function previewSettled(view: HTMLElement) {
  await waitFor(() => {
    expect(view.querySelector("[data-slot=file-preview-text-loading], [data-slot=reply-markdown][data-loading]")).toBeNull();
    for (const scroller of view.querySelectorAll<HTMLElement>("[data-slot=markdown-table] [tabindex]")) {
      const scrolls = scroller.scrollWidth > scroller.clientWidth || scroller.scrollHeight > scroller.clientHeight;
      expect(scroller).toHaveAttribute("tabindex", scrolls ? "0" : "-1");
    }
  }, FIRST_LOAD);
}

function dialog() {
  return within(document.body).getByRole("dialog", { name: "Outputs" });
}

export const Outputs: Story = {
  parameters: storyDocumentation(
    "The Outputs view: the tree in a FocusView's sidebar, the open files as tabs in its top row, the active Markdown file rendered like a reply with its meta line and Open / Save….",
  ),
  render: (args) => <OutputsView onOpen={args.onOpen} />,
  play: async ({ args }) => {
    const view = await waitFor(() => dialog());
    const tablist = within(view).getByRole("tablist", { name: "Open files" });
    await expect(within(tablist).getByRole("tab", { name: "pane-layout-plan.md" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(within(view).getByRole("heading", { name: "Pane layout plan" })).toBeInTheDocument(), FIRST_LOAD);
    await expect(view).toHaveTextContent("docs/pane-layout-plan.md · 4.2 KB · Published by Claude · Today 06:51 AM");
    await expect(within(view).getByRole("button", { name: "Save…" })).toBeInTheDocument();
    await userEvent.click(within(tablist).getByRole("tab", { name: "release-notes.md" }));
    await waitFor(() => expect(within(view).getByRole("heading", { name: "Release notes" })).toBeInTheDocument(), FIRST_LOAD);
    await expect(args.onOpen).not.toHaveBeenCalled();
    await previewSettled(view);
  },
};

const REMOTE_FILE_PATH = "/nessa-file-browser-request/";

const hostDrawnRenderers = {
  markdown: (props: FileBrowserMarkdownProps) => (
    <FileBrowserMarkdown
      {...props}
      components={{
        a: ({ node: _node, ...link }) => <a {...link} data-host-link />,
        img: ({ alt }) => <Button type="button">{`Load ${alt}`}</Button>,
      }}
    />
  ),
};

const agentFiles: FileBrowserFile[] = [{ id: "plan", path: "PLAN.mdx", mimeType: "", size: 90, version: "1" }];

export const HostDrawnMarkdown: Story = {
  parameters: storyDocumentation(
    "Give FileBrowserMarkdown a components map, as ReplyMarkdown takes, and register it in `renderers` for the markdown kind to draw elements in the host's own way. Here a file from an agent asks no site for its pictures or link icons.",
  ),
  args: {
    files: agentFiles,
    total: 1,
    open: ["plan"],
    active: "plan",
    renderers: hostDrawnRenderers,
    load: () =>
      Promise.resolve(
        new Blob([`A ![plan](${window.location.origin}${REMOTE_FILE_PATH}plan.png) and [a site](https://example.com/a).`]),
      ),
  },
  beforeEach: () => {
    performance.clearResourceTimings();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("button", { name: "Load plan" }, FIRST_LOAD)).toBeVisible();
    const site = canvas.getByRole("link", { name: "a site" });
    await expect(site).toBeVisible();
    await expect(site).toHaveAttribute("data-host-link");
    await expect(canvasElement.querySelectorAll("img")).toHaveLength(0);
    await expect(
      performance.getEntriesByType("resource").filter((entry) => entry.name.includes(REMOTE_FILE_PATH)),
    ).toEqual([]);
  },
};

export const OpenFromTree: Story = {
  parameters: storyDocumentation("A file picked in the tree opens as a new tab and becomes the active one."),
  render: (args) => <OutputsView onOpen={args.onOpen} />,
  play: async ({ args }) => {
    const view = await waitFor(() => dialog());
    const row = await waitFor(() => {
      const host = [...view.querySelectorAll("[data-slot=file-tree] *")].find((node) => node.shadowRoot);
      const found = host?.shadowRoot?.querySelector<HTMLElement>('[data-item-path="data/drag-trace.json"]');
      expect(found).toBeTruthy();
      return found!;
    });
    row.click();
    await waitFor(() => expect(args.onOpen).toHaveBeenCalledWith("output-6"));
    const tab = await waitFor(() => within(view).getByRole("tab", { name: "drag-trace.json" }));
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(view).toHaveTextContent('"frames": 58'));
  },
};

export const CloseTab: Story = {
  parameters: storyDocumentation("Closing the active tab moves to its neighbour; closing the last leaves the view empty."),
  render: () => <OutputsView />,
  play: async () => {
    const view = await waitFor(() => dialog());
    const close = within(view)
      .getAllByRole("tab")[0]!
      .closest("[data-slot=chat-tab]")!
      .querySelector<HTMLButtonElement>("[data-slot=chat-tab-close]")!;
    await userEvent.click(close);
    await waitFor(() => expect(within(view).getByRole("tab", { name: "release-notes.md" })).toHaveAttribute("aria-selected", "true"));
    await userEvent.click(
      within(view).getByRole("tab").closest("[data-slot=chat-tab]")!.querySelector<HTMLButtonElement>("[data-slot=chat-tab-close]")!,
    );
    await waitFor(() => expect(within(view).queryByRole("tablist")).toBeNull());
    await expect(view).toHaveTextContent("Pick a file on the left.");
  },
};

function EditedWhileLoading() {
  const [version, setVersion] = React.useState(1);
  React.useEffect(() => {
    const timer = setTimeout(() => setVersion(2), 100);
    return () => clearTimeout(timer);
  }, []);
  const edited = files.map((file) => (file.id === "output-0" ? { ...file, version: String(version) } : file));
  const load = (id: string) => {
    if (id !== "output-0") return loadFile(id);
    if (version === 1) {
      return new Promise<Blob>((resolve) => setTimeout(() => resolve(new Blob(["# Stale"], { type: "text/markdown" })), 400));
    }
    return Promise.resolve(new Blob(["# Pane layout plan, edited"], { type: "text/markdown" }));
  };
  return <OutputsView files={edited} load={load} />;
}

export const StaleAnswer: Story = {
  parameters: storyDocumentation(
    "The file changes while its first load is still out: the new version loads, and the first answer, arriving later, is dropped.",
  ),
  render: () => <EditedWhileLoading />,
  play: async () => {
    const view = await waitFor(() => dialog());
    await waitFor(() => expect(within(view).getByRole("heading", { name: "Pane layout plan, edited" })).toBeInTheDocument(), FIRST_LOAD);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await expect(within(view).queryByRole("heading", { name: "Stale" })).toBeNull();
    await expect(within(view).getByRole("heading", { name: "Pane layout plan, edited" })).toBeInTheDocument();
  },
};

export const LoadFails: Story = {
  parameters: storyDocumentation("A failed load says so and offers to try again."),
  render: () => {
    let attempts = 0;
    const flaky = (id: string) => (attempts++ === 0 ? Promise.reject(new Error("offline")) : loadFile(id));
    return <OutputsView load={flaky} />;
  },
  play: async () => {
    const view = await waitFor(() => dialog());
    const alert = await waitFor(() => within(view).getByRole("alert"));
    await expect(alert).toHaveTextContent("pane-layout-plan.md could not be loaded.");
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(within(view).getByRole("heading", { name: "Pane layout plan" })).toBeInTheDocument(), FIRST_LOAD);
  },
};

export const MoreThanShown: Story = {
  parameters: storyDocumentation("When the host holds more files than it passed, the tree says how many are shown."),
  render: () => <OutputsView total={40} />,
  play: async () => {
    const view = await waitFor(() => dialog());
    await expect(within(view).getByText(`Showing ${files.length} of 40 files`)).toBeInTheDocument();
    await waitFor(() => expect(within(view).getByRole("heading", { name: "Pane layout plan" })).toBeInTheDocument(), FIRST_LOAD);
    await previewSettled(view);
  },
};

export const WithChat: Story = {
  parameters: storyDocumentation("The Outputs view with the chat it came from beside it."),
  render: () => <OutputsView chatShown />,
  play: async () => {
    const view = await waitFor(() => dialog());
    await expect(view.querySelector("[data-slot=focus-view-side-chat-toggle]")).toHaveAccessibleName("Hide chat");
    await expect(within(view).getByRole("region", { name: "Split panes for the chat workspace" })).toHaveTextContent("Cap it at four");
    await waitFor(() => expect(view.querySelector("[data-slot=markdown-table]")).not.toBeNull());
    await previewSettled(view);
  },
};

export const Standalone: Story = {
  parameters: storyDocumentation("Without `children`, FileBrowser lays out its own tree, tabs and preview."),
  render: () => {
    const state = useTabs({ open: ["output-2"], active: "output-2" });
    return (
      <FileBrowser
        className="h-[32rem] rounded-xl border border-hairline bg-card"
        files={files}
        total={files.length}
        open={state.tabs.open}
        active={state.tabs.active}
        onOpen={state.onOpen}
        onClose={state.onClose}
        onActivate={state.onActivate}
        load={loadFile}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("tab", { name: "pane-sizes.csv" })).toHaveAttribute("aria-selected", "true"));
    await waitFor(() => expect(canvas.getByRole("table")).toBeInTheDocument());
  },
};

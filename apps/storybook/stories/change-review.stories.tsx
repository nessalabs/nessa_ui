import * as React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test";
import {
  Button,
  ChangeDiffView,
  ChangeGuideView,
  ChangeOverview,
  ChangesView,
  FocusView,
  type ChangedFile,
  type ChangeGuide,
  type ChangeReviewMode,
  type ChangesViewHandle,
  type DiffFileText,
} from "@nessalabs/ui";

import { allChangedFiles, changedFiles, changeGuide, changeTexts, manyFilesGuide } from "./change-review-fixtures";
import { storyDocumentation } from "./story-documentation";

const repository = { name: "nessa-agent", branch: "claude/split-panes", baseRef: "main" };

function totalsOf(files: readonly ChangedFile[]) {
  return {
    files: files.length,
    additions: files.reduce((sum, file) => sum + file.additions, 0),
    deletions: files.reduce((sum, file) => sum + file.deletions, 0),
  };
}

function useHostTexts(onNeed?: (paths: readonly string[]) => void) {
  const [texts, setTexts] = React.useState<ReadonlyMap<string, DiffFileText>>(() => new Map());
  const onNeedTexts = React.useCallback(
    (paths: readonly string[]) => {
      onNeed?.(paths);
      setTexts((known) => {
        const next = new Map(known);
        for (const path of paths) {
          const text = changeTexts[path];
          next.set(path, text ? { state: "ready", ...text } : { state: "error", message: "Not found" });
        }
        return next;
      });
    },
    [onNeed],
  );
  return { texts, onNeedTexts };
}

interface HostProps {
  files?: readonly ChangedFile[];
  guide?: ChangeGuide | null;
  guideStale?: boolean;
  intro?: React.ComponentProps<typeof ChangesView>["intro"];
  guideOffer?: React.ComponentProps<typeof ChangesView>["guideOffer"];
  truncated?: boolean;
  hideModes?: boolean;
  scope?: React.ReactNode;
  afterFiles?: React.ReactNode;
  initialMode?: ChangeReviewMode;
  sidebarShown?: boolean;
  initialReviewed?: readonly string[];
  onNeedTexts?: (paths: readonly string[]) => void;
  onReviewedChange?: (path: string, reviewed: boolean) => void;
}

function ChangesHost({
  files = changedFiles,
  guide = changeGuide,
  guideStale = false,
  guideOffer,
  intro,
  truncated = false,
  hideModes = false,
  scope,
  afterFiles,
  initialMode = "overview",
  sidebarShown = false,
  initialReviewed = ["crates/nessa-workspace/src/layout.rs"],
  onNeedTexts: onNeed,
  onReviewedChange,
}: HostProps) {
  const [mode, setMode] = React.useState<ChangeReviewMode>(initialMode);
  const [layout, setLayout] = React.useState<"unified" | "split">("unified");
  const [reviewed, setReviewed] = React.useState<ReadonlySet<string>>(() => new Set(initialReviewed));
  const [sidebarHidden, setSidebarHidden] = React.useState(!sidebarShown);
  const [open, setOpen] = React.useState(true);
  const { texts, onNeedTexts } = useHostTexts(onNeed);
  const view = React.useRef<ChangesViewHandle>(null);
  return (
    <ChangesView
      ref={view}
      repository={repository}
      totals={totalsOf(files)}
      files={files}
      guide={guide}
      guideStale={guideStale}
      {...(guideOffer && { guideOffer })}
      {...(intro && { intro })}
      truncated={truncated}
      texts={texts}
      onNeedTexts={onNeedTexts}
      reviewed={reviewed}
      onReviewedChange={(path, next) => {
        onReviewedChange?.(path, next);
        setReviewed((marks) => {
          const copy = new Set(marks);
          if (next) copy.add(path);
          else copy.delete(path);
          return copy;
        });
      }}
      mode={mode}
      onModeChange={setMode}
      hideModes={hideModes}
      scope={scope}
      afterFiles={afterFiles}
      layout={layout}
      onLayoutChange={setLayout}
    >
      {({ toolbar, sidebar, main }) => (
        <FocusView
          open={open}
          onOpenChange={setOpen}
          title="Changes"
          toolbar={toolbar}
          sidebar={{
            content: sidebar,
            label: "Changed files",
            width: "21rem",
            available: sidebar !== null,
            hidden: sidebarHidden,
            onHiddenChange: setSidebarHidden,
          }}
        >
          {main}
        </FocusView>
      )}
    </ChangesView>
  );
}

function scroller(name: string) {
  return document.querySelector<HTMLElement>(`[data-slot=${name}]:not([hidden])`);
}

function diffSection(path: string, within: ParentNode = document) {
  return within.querySelector<HTMLElement>(`[data-slot=diff-file][data-path="${CSS.escape(path)}"]`);
}

const meta = {
  title: "Content/ChangeReview",
  component: ChangesView,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "fullscreen",
    a11y: { context: { exclude: [["[data-slot=diff-file-body]"]] } },
    docs: {
      description: {
        component:
          "A change reviewed three ways over one fold state. Overview: the agent's title, summary, points, before and after sequence diagrams, and the Guide's parts. Guide: the change as a story, each part's sticky story beside its diffs, ending with Smaller changes. Diff: every file under the Calm sticky header, with the file tree in the sidebar. Reviewed marks stay in sync across modes, and marking a file folds it. ChangesView renders nothing itself: the host places its toolbar, sidebar and main area, here in a FocusView. ChangeOverview, ChangeGuideView and ChangeDiffView also stand alone.",
      },
    },
  },
  args: {
    repository,
    totals: totalsOf(changedFiles),
    files: changedFiles,
    guide: changeGuide,
    guideStale: false,
    truncated: false,
    texts: new Map(),
    onNeedTexts: fn(),
    reviewed: new Set<string>(),
    onReviewedChange: fn(),
    mode: "overview",
    onModeChange: fn(),
    layout: "unified",
    onLayoutChange: fn(),
    children: () => null,
  },
} satisfies Meta<typeof ChangesView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Review: Story = {
  parameters: storyDocumentation(
    "The whole review to explore by hand: a six-file change with a three-part guide, one file already reviewed.",
  ),
  render: () => <ChangesHost />,
};

export const Overview: Story = {
  parameters: storyDocumentation(
    "Overview: where the change is, what it does, how the flow moved, and the Guide's parts. A part opens the Guide at that part.",
  ),
  render: () => <ChangesHost />,
  play: async () => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByRole("heading", { name: "Split panes for the chat workspace" })).toBeVisible());
    await expect(body.getAllByRole("img", { name: /How it (worked|works)/ })).toHaveLength(2);
    await waitFor(() => expect(body.getByText("Read it in 3 parts")).toBeVisible());
    await expect(document.querySelector("[data-slot=focus-view-sidebar-toggle]")).toBeNull();
    await userEvent.click(body.getByRole("button", { name: /Old columns removed/ }));
    await waitFor(() => expect(scroller("change-guide-view")).not.toBeNull());
    const part = document.querySelector<HTMLElement>("[data-slot=change-guide-part][data-part='2']")!;
    const box = scroller("change-guide-view")!;
    await waitFor(() => {
      const wanted = Math.min(part.offsetTop - box.offsetTop, box.scrollHeight - box.clientHeight);
      expect(box.scrollTop).toBeGreaterThan(0);
      expect(Math.abs(box.scrollTop - wanted)).toBeLessThan(2);
    });
  },
};

export const Guide: Story = {
  parameters: storyDocumentation(
    "Guide: each part's story sticks beside its diffs. Every diff not yet reviewed starts open; the counter and the part's d/N follow the Reviewed marks, and marking a file folds it in every mode.",
  ),
  args: { onReviewedChange: fn() },
  render: (args) => <ChangesHost initialMode="guide" onReviewedChange={args.onReviewedChange} />,
  play: async ({ args }) => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByRole("heading", { name: "Pane rules" })).toBeVisible());
    await waitFor(() => expect(body.getByText("01 / 03")).toBeVisible());
    await waitFor(() => expect(body.getByText("Also changed")).toBeVisible());
    const sections = [...document.querySelectorAll<HTMLElement>("[data-slot=change-guide-view] [data-slot=diff-file]")];
    await expect(sections.map((section) => [section.dataset.path, section.dataset.open]).filter(([, open]) => open !== "true")).toEqual([
      ["crates/nessa-workspace/src/layout.rs", "false"],
    ]);
    await expect(document.querySelector("[data-slot=changes-view-progress]")).toHaveTextContent("1/6");
    const first = diffSection("src/desktop/workspace/model/pane-layout.ts", scroller("change-guide-view")!)!;
    await waitFor(() => expect(first.querySelector("[data-slot=diff-file-body] [data-slot=diff-file-skeleton]")).toBeNull());
    await userEvent.click(within(first).getByRole("checkbox"));
    await expect(args.onReviewedChange).toHaveBeenCalledWith("src/desktop/workspace/model/pane-layout.ts", true);
    await waitFor(() => expect(first).toHaveAttribute("data-open", "false"));
    await expect(document.querySelector("[data-slot=changes-view-progress]")).toHaveTextContent("2/6");
    await userEvent.click(body.getByRole("button", { name: "Diff" }));
    await waitFor(() => expect(scroller("change-diff-view")).not.toBeNull());
    await expect(diffSection("src/desktop/workspace/model/pane-layout.ts", scroller("change-diff-view")!)).toHaveAttribute("data-open", "false");
    await expect(within(diffSection("src/desktop/workspace/model/pane-layout.ts", scroller("change-diff-view")!)!).getByRole("checkbox")).toBeChecked();
  },
};

export const Diff: Story = {
  parameters: storyDocumentation(
    "Diff: every file under the Calm header. The sidebar starts hidden; the tree jumps to a file. Collapse all folds every file and becomes Expand all.",
  ),
  render: () => <ChangesHost initialMode="diff" />,
  play: async () => {
    const body = within(document.body);
    const view = await waitFor(() => {
      const found = scroller("change-diff-view");
      expect(found).not.toBeNull();
      return found!;
    });
    await expect(view.querySelectorAll("[data-slot=diff-file]")).toHaveLength(6);
    await expect(diffSection("crates/nessa-workspace/src/layout.rs", view)!.dataset.open).toBe("false");
    const header = diffSection("src/desktop/workspace/ui/panes/split-panes.tsx", view)!.querySelector("[data-slot=diff-file-header]")!;
    await expect(getComputedStyle(header).position).toBe("sticky");
    await userEvent.click(body.getByRole("button", { name: "Split" }));
    await expect(body.getByRole("button", { name: "Split" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(body.getByRole("button", { name: "Collapse all" }));
    await waitFor(() =>
      expect([...view.querySelectorAll<HTMLElement>("[data-slot=diff-file]")].every((section) => section.dataset.open === "false")).toBe(true),
    );
    await waitFor(() => expect(body.getByRole("button", { name: "Expand all" })).toBeVisible());
    await userEvent.click(body.getByRole("button", { name: "Expand all" }));
    await waitFor(() =>
      expect([...view.querySelectorAll<HTMLElement>("[data-slot=diff-file]")].every((section) => section.dataset.open === "true")).toBe(true),
    );
  },
};

export const PartOfAChange: Story = {
  parameters: storyDocumentation(
    "A change that only has a diff, such as what one turn of a chat changed. The host names what it covers at the start of the toolbar, leaves out the choice of Overview, Guide and Diff, and adds its own lines after the last file.",
  ),
  render: () => (
    <ChangesHost
      initialMode="diff"
      guide={null}
      hideModes
      scope={<Button variant="tinted" size="sm">Latest turn</Button>}
      afterFiles={<p className="px-1 pt-5 nessa-text-2 text-muted-foreground">README.md changed too</p>}
    />
  ),
  play: async () => {
    const body = within(document.body);
    const view = await waitFor(() => {
      const found = scroller("change-diff-view");
      expect(found).not.toBeNull();
      return found!;
    });
    const toolbar = document.querySelector<HTMLElement>("[data-slot=changes-view-toolbar]")!;
    await expect(toolbar.firstElementChild).toBe(body.getByRole("button", { name: "Latest turn" }));
    await expect(body.queryByRole("group", { name: "Review mode" })).toBeNull();
    await waitFor(() => expect(body.getByRole("button", { name: "Collapse all" })).toBeVisible());
    await expect(view.lastElementChild).toHaveTextContent("README.md changed too");
  },
};

export const ManyFiles: Story = {
  parameters: storyDocumentation(
    "A part with seven files lists five, then Show 2 more opens a fixed-height list you scroll, and Show fewer closes it. Smaller changes groups the rest under labels.",
  ),
  render: () => <ChangesHost files={allChangedFiles} guide={manyFilesGuide} initialMode="guide" initialReviewed={[]} />,
  play: async () => {
    const body = within(document.body);
    const more = await body.findByRole("button", { name: "Show 2 more" });
    const list = document.querySelector<HTMLElement>("[data-slot=change-guide-files][data-big]")!;
    const visibleRows = () => [...list.querySelectorAll("li")].filter((row) => getComputedStyle(row).display !== "none").length;
    await expect(visibleRows()).toBe(5);
    const before = list.getBoundingClientRect().height;
    await userEvent.click(more);
    await expect(visibleRows()).toBe(7);
    await expect(list.getBoundingClientRect().height).toBeLessThanOrEqual(360);
    await expect(list.getBoundingClientRect().height).toBeGreaterThan(before);
    await userEvent.click(body.getByRole("button", { name: "Show fewer" }));
    await expect(visibleRows()).toBe(5);
    await waitFor(() => expect(body.getByText("Tests")).toBeVisible());
    await waitFor(() => expect(body.getByText("Refactors")).toBeVisible());
  },
};

const restGuide: ChangeGuide = {
  ...manyFilesGuide,
  parts: [{ ...manyFilesGuide.parts[0]!, files: allChangedFiles.slice(0, 3).map((file) => ({ path: file.path })) }],
  smaller: { summary: "Everything else in this change.", groups: [], rest: { label: "Other files" } },
};

export const RestGroup: Story = {
  parameters: storyDocumentation(
    "A guide that names only the files that matter puts the rest under its own label: the last group of Smaller changes, in path order, five shown, then Show N more.",
  ),
  render: () => <ChangesHost files={allChangedFiles} guide={restGuide} initialMode="guide" initialReviewed={[]} />,
  play: async () => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("Other files")).toBeVisible());
    const rest = allChangedFiles.length - 3;
    const more = await body.findByRole("button", { name: `Show ${rest - 5} more` });
    const list = document.querySelector<HTMLElement>("[data-slot=change-guide-files][data-big]")!;
    const shownFiles = () =>
      [...list.querySelectorAll<HTMLElement>("[data-slot=change-guide-file]")].filter((row) => row.offsetParent !== null).length;
    await expect(shownFiles()).toBe(5);
    await userEvent.click(more);
    await waitFor(() => expect(shownFiles()).toBe(rest));
    const names = [...list.querySelectorAll<HTMLElement>("[data-slot=change-guide-file]")].map((row) => row.textContent ?? "");
    await expect(names).toHaveLength(rest);
    await userEvent.click(body.getByRole("button", { name: "Show fewer" }));
    await waitFor(() => expect(shownFiles()).toBe(5));
  },
};

export const NoGuide: Story = {
  parameters: storyDocumentation("No guide yet: Overview and Guide say so, and Diff works as usual."),
  render: () => <ChangesHost guide={null} />,
  play: async () => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("No guide yet")).toBeVisible());
  },
};

const pullTexts: ReadonlyMap<string, DiffFileText> = new Map<string, DiffFileText>([
  [
    changedFiles[0]!.path,
    {
      state: "patch",
      patch: "@@ -118204,3 +118204,4 @@ export function panes() {\n const first = 1\n-const second = 2\n+const second = 3\n+const third = 4\n return first",
      cut: "The rest is too long to show here.",
    },
  ],
  [changedFiles[1]!.path, { state: "absent", message: "This file is too large to show here." }],
]);

function PullHost({ onCreate }: { onCreate: () => void }) {
  const [mode, setMode] = React.useState<ChangeReviewMode>("overview");
  return (
    <ChangesView
      repository={repository}
      totals={totalsOf(changedFiles)}
      files={changedFiles}
      guide={null}
      guideStale={false}
      guideOffer={{ message: "Nobody has written a guide yet.", actions: [{ label: "Create guide", onPress: onCreate }] }}
      intro={{ title: "Split panes", body: <p className="m-0">What its author wrote.</p> }}
      truncated={false}
      texts={pullTexts}
      onNeedTexts={() => undefined}
      reviewed={new Set()}
      onReviewedChange={() => undefined}
      mode={mode}
      onModeChange={setMode}
      layout="unified"
      onLayoutChange={() => undefined}
    >
      {({ toolbar, main }) => (
        <div className="flex h-[40rem] flex-col gap-3 bg-card p-4">
          <div>{toolbar}</div>
          <div className="min-h-0 flex-1">{main}</div>
        </div>
      )}
    </ChangesView>
  );
}

export const PullRequest: Story = {
  parameters: storyDocumentation(
    "A change from a code host: Overview shows what its author wrote and the changed files, Guide offers to create one, and each diff is drawn from hunks alone, with the reason where lines are missing.",
  ),
  args: { onNeedTexts: fn() },
  render: (args) => <PullHost onCreate={() => args.onNeedTexts([])} />,
  play: async ({ args }) => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByRole("heading", { name: "Split panes" })).toBeVisible());
    await expect(body.getByText("What its author wrote.")).toBeVisible();
    await userEvent.click(body.getByRole("button", { name: "Guide" }));
    await userEvent.click(await body.findByRole("button", { name: "Create guide" }));
    await expect(args.onNeedTexts).toHaveBeenCalledTimes(1);
    await userEvent.click(body.getByRole("button", { name: "Overview" }));
    await userEvent.click(await body.findByRole("button", { name: new RegExp(changedFiles[0]!.path.split("/").at(-1)!) }));
    const view = await waitFor(() => {
      const found = scroller("change-diff-view");
      expect(found).not.toBeNull();
      return found!;
    });
    const drawn = diffSection(changedFiles[0]!.path, view)!;
    await waitFor(() => {
      const numbers = [...(drawn.querySelector("diffs-container")?.shadowRoot?.querySelectorAll<HTMLElement>("[data-column-number]") ?? [])];
      expect(numbers.map((number) => number.textContent?.trim())).toEqual(["118204", "118205", "118205", "118206", "118207"]);
      for (const number of numbers) expect(number.scrollWidth).toBeLessThanOrEqual(number.clientWidth);
    });
    await expect(within(drawn).getByText("The rest is too long to show here.")).toBeInTheDocument();
    await expect(within(diffSection(changedFiles[1]!.path, view)!).getByText("This file is too large to show here.")).toBeInTheDocument();
  },
};

const longFileList: ChangedFile[] = Array.from({ length: 200 }, (_, index) => ({
  path: `packages/part-${index}/index.ts`,
  oldPath: null,
  status: "modified",
  additions: 2,
  deletions: 1,
  binary: false,
  newBlob: null,
  oldBlob: null,
}));

export const LongFileList: Story = {
  parameters: storyDocumentation(
    "A change of two hundred files: a mouse wheel over the file list moves the list, inside the dialog's scroll lock, and moves nothing once the list is at its end.",
  ),
  render: () => <ChangesHost files={longFileList} guide={null} initialMode="diff" sidebarShown />,
  play: async () => {
    const rows = await waitFor(() => {
      const root = document.querySelector("[data-slot=file-tree] > *")?.shadowRoot;
      const found = [...(root?.querySelectorAll<HTMLElement>("*") ?? [])].find(
        (node) => node.scrollHeight > node.clientHeight + 200 && getComputedStyle(node).overflowY !== "hidden",
      );
      expect(found).toBeDefined();
      return found!;
    });
    const canceled = (deltaY: number) =>
      !rows.firstElementChild!.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true, composed: true }));
    await expect(canceled(120)).toBe(false);
    await expect(canceled(-120)).toBe(true);
    rows.scrollTop = 200;
    await expect(canceled(-120)).toBe(false);
    await waitFor(() => {
      const entry = rows.querySelector("button[tabindex='0']");
      expect(entry).not.toBeNull();
      expect(entry!.getBoundingClientRect().top).toBeGreaterThanOrEqual(rows.getBoundingClientRect().top);
    });
  },
};

export const LongOverview: Story = {
  parameters: storyDocumentation(
    "The overview of two hundred files ends with its last row: nothing around the list scrolls any further.",
  ),
  render: () => <ChangesHost files={longFileList} guide={null} intro={{ title: "Many files", body: null }} />,
  play: async () => {
    const list = await waitFor(() => {
      const found = scroller("change-overview");
      expect(found!.scrollHeight).toBeGreaterThan(found!.clientHeight * 2);
      return found!;
    });
    for (let around = list.parentElement; around !== null; around = around.parentElement)
      await expect(around.scrollHeight).toBeLessThanOrEqual(around.clientHeight + 2);
  },
};

const restingFiles: ChangedFile[] = Array.from({ length: 40 }, (_, index) => ({
  path: `resting/file-${index}.ts`,
  oldPath: null,
  status: "modified",
  additions: 40,
  deletions: 40,
  binary: false,
  newBlob: null,
  oldBlob: null,
}));
const numbered = (word: string) => Array.from({ length: 40 }, (_, line) => `const ${word}${line} = ${line};\n`).join("");
const restingTexts: ReadonlyMap<string, DiffFileText> = new Map(
  restingFiles.map((file) => [file.path, { state: "ready", oldText: numbered("before"), newText: numbered("after") }]),
);

function RestingHost() {
  const [layout, setLayout] = React.useState<"unified" | "split">("unified");
  return (
    <div className="h-80">
      <button type="button" onClick={() => setLayout("split")}>
        Side by side
      </button>
      <ChangeDiffView
        className="h-72"
        files={restingFiles}
        texts={restingTexts}
        onNeedTexts={() => {}}
        layout={layout}
        reviewed={new Set()}
        onReviewedChange={() => {}}
      />
    </div>
  );
}

export const FarFilesRest: Story = {
  parameters: storyDocumentation(
    "Files far from the screen give up their drawn lines and hold their height. They come back before they are read, and a file that comes back at another height does not move the line being read, also in a browser without scroll anchoring.",
  ),
  beforeEach: () => {
    const supports = CSS.supports;
    CSS.supports = (...asked: string[]) => asked[0] !== "overflow-anchor" && Reflect.apply(supports, CSS, asked);
    return () => {
      CSS.supports = supports;
    };
  },
  render: () => <RestingHost />,
  play: async () => {
    const list = await waitFor(() => {
      const found = scroller("change-diff-view");
      expect(found!.scrollHeight).toBeGreaterThan(found!.clientHeight * 20);
      return found!;
    });
    list.style.setProperty("overflow-anchor", "none");
    const file = (index: number) => list.querySelector<HTMLElement>(`[data-path="resting/file-${index}.ts"]`)!;
    const rests = (index: number) => file(index).dataset.resting === "true";
    await waitFor(() => expect(rests(39)).toBe(true));
    await expect(rests(0)).toBe(false);
    await waitFor(() =>
      expect(file(0).querySelector("diffs-container")?.shadowRoot?.querySelectorAll("[data-column-number]").length).toBeGreaterThanOrEqual(80),
    );
    const full = file(0).getBoundingClientRect().height;

    file(30).scrollIntoView();
    await waitFor(() => expect(rests(0)).toBe(true));
    await waitFor(() => expect(rests(30)).toBe(false));
    await expect(file(0).getBoundingClientRect().height).toBeCloseTo(full, 0);

    await userEvent.click(within(document.body).getByRole("button", { name: "Side by side" }));
    await waitFor(() => expect(file(30).getBoundingClientRect().height).toBeLessThan(full * 0.8));
    file(16).scrollIntoView();
    await waitFor(() => expect(rests(15)).toBe(false));
    await waitFor(() => expect(file(15).getBoundingClientRect().height).toBeLessThan(full * 0.8));
    await expect(Math.abs(file(16).getBoundingClientRect().top - list.getBoundingClientRect().top)).toBeLessThanOrEqual(2);
  },
};

export const StaleGuide: Story = {
  parameters: storyDocumentation(
    "A guide written for an earlier version: one quiet line says so, whole files show, and changed files it does not name are listed as Not in the guide.",
  ),
  render: () => (
    <ChangesHost
      guideStale
      initialMode="guide"
      guide={{ overview: changeGuide.overview, parts: changeGuide.parts.slice(0, 2) }}
    />
  ),
  play: async () => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("Written for an earlier version of this change.")).toBeVisible());
    await waitFor(() => expect(body.getByText("Not in the guide")).toBeVisible());
  },
};

const onUpdateGuide = fn();

export const StaleGuideOffer: Story = {
  parameters: storyDocumentation(
    "The host can offer to bring an out of date guide up to date: its line and its button stand over the guide.",
  ),
  render: () => (
    <ChangesHost
      guideStale
      guideOffer={{ message: "New commits came in after this guide.", actions: [{ label: "Update guide", onPress: onUpdateGuide }] }}
      initialMode="guide"
    />
  ),
  play: async () => {
    onUpdateGuide.mockClear();
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("New commits came in after this guide.")).toBeVisible());
    await userEvent.click(body.getByRole("button", { name: "Update guide" }));
    await expect(onUpdateGuide).toHaveBeenCalledTimes(1);
  },
};

function WritingHost({ onOpenChat }: { onOpenChat: () => void }) {
  const [writing, setWriting] = React.useState(false);
  return (
    <ChangesHost
      guideStale
      guideOffer={
        writing
          ? { message: "An agent is updating the guide.", actions: [{ label: "Open chat", onPress: onOpenChat }] }
          : {
              message: "The agent stopped.",
              actions: [
                { label: "Update guide", onPress: () => setWriting(true) },
                { label: "Open chat", onPress: onOpenChat },
              ],
            }
      }
    />
  );
}

export const GuideBeingWritten: Story = {
  parameters: storyDocumentation(
    "Overview and Guide make the same offer. What a press starts is announced, and the button that takes its place keeps the focus.",
  ),
  render: () => <WritingHost onOpenChat={onUpdateGuide} />,
  play: async () => {
    onUpdateGuide.mockClear();
    const body = within(document.body);
    const update = await body.findByRole("button", { name: "Update guide" });
    update.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(body.getByRole("status")).toHaveTextContent("An agent is updating the guide."));
    await expect(body.getAllByRole("button", { name: "Open chat" })).toHaveLength(1);
    await expect(body.getByRole("button", { name: "Open chat" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(onUpdateGuide).toHaveBeenCalledTimes(1);
  },
};

export const GuidePressedTwice: Story = {
  parameters: storyDocumentation(
    "The second half of a double click, and a key held down, do not press the button that took the first one's place.",
  ),
  render: () => <WritingHost onOpenChat={onUpdateGuide} />,
  play: async () => {
    onUpdateGuide.mockClear();
    const body = within(document.body);
    await userEvent.dblClick(await body.findByRole("button", { name: "Update guide" }));
    const chat = await body.findByRole("button", { name: "Open chat" });
    await expect(chat).toHaveFocus();
    await expect(fireEvent.keyDown(chat, { key: "Enter", repeat: true })).toBe(false);
    await expect(onUpdateGuide).not.toHaveBeenCalled();
    await userEvent.click(chat);
    await expect(onUpdateGuide).toHaveBeenCalledTimes(1);
  },
};

export const GuideUnread: Story = {
  parameters: storyDocumentation("The host can say why no guide is shown, in place of \"No guide yet\"."),
  render: () => (
    <ChangesHost
      guide={null}
      guideOffer={{ title: "The guide could not be read", message: "The computer did not answer.", actions: [{ label: "Try again", onPress: onUpdateGuide }] }}
      initialMode="guide"
    />
  ),
  play: async () => {
    const body = within(document.body);
    await waitFor(() => expect(body.getByText("The guide could not be read")).toBeVisible());
    await expect(body.queryByText("No guide yet")).toBeNull();
  },
};

export const Reveal: Story = {
  parameters: storyDocumentation(
    "`reveal(path)` from the host switches to Diff, unfolds the file and scrolls to it; the tree selects it.",
  ),
  render: () => <RevealHost />,
  play: async () => {
    const body = within(document.body);
    await userEvent.click(await body.findByRole("button", { name: "Reveal legacy-columns.tsx" }));
    const view = await waitFor(() => {
      const found = scroller("change-diff-view");
      expect(found).not.toBeNull();
      return found!;
    });
    const target = diffSection("src/desktop/workspace/ui/panes/legacy-columns.tsx", view)!;
    await waitFor(
      () => {
        const offset = target.getBoundingClientRect().top - view.getBoundingClientRect().top;
        const atBottom = view.scrollTop >= view.scrollHeight - view.clientHeight - 1;
        expect(Math.abs(offset - 4) <= 1 || (atBottom && offset >= 4)).toBe(true);
      },
    );
    await expect(target).toHaveAttribute("data-open", "true");
  },
};

const farFiles: ChangedFile[] = Array.from({ length: 120 }, (_, index) => ({
  path: `far/file-${String(index).padStart(3, "0")}.ts`,
  oldPath: null,
  status: "modified",
  additions: 12 + (index % 7) * 9,
  deletions: 0,
  binary: false,
  newBlob: null,
  oldBlob: null,
}));
const farTexts: ReadonlyMap<string, DiffFileText> = new Map(
  farFiles.map((file, index) => [
    file.path,
    {
      state: "ready",
      oldText: "",
      newText: Array.from({ length: 12 + (index % 7) * 9 }, (_, line) => `const far${line} = ${line};\n`).join(""),
    },
  ]),
);

function FarHost() {
  const view = React.useRef<ChangesViewHandle>(null);
  return (
    <ChangesView
      ref={view}
      repository={repository}
      totals={totalsOf(farFiles)}
      files={farFiles}
      guide={null}
      guideStale={false}
      truncated={false}
      texts={farTexts}
      onNeedTexts={() => undefined}
      reviewed={new Set()}
      onReviewedChange={() => undefined}
      mode="diff"
      onModeChange={() => undefined}
      layout="unified"
      onLayoutChange={() => undefined}
    >
      {({ main }) => (
        <div className="flex h-[40rem] flex-col gap-3 bg-card p-4">
          <button type="button" onClick={() => view.current?.reveal("far/file-090.ts")}>
            Go far
          </button>
          <button
            type="button"
            onClick={() => {
              view.current?.reveal("far/file-084.ts");
              setTimeout(() => view.current?.reveal("far/file-085.ts"), 150);
            }}
          >
            Go far, then near
          </button>
          <div className="min-h-0 flex-1">{main}</div>
        </div>
      )}
    </ChangesView>
  );
}

export const RevealFar: Story = {
  parameters: storyDocumentation(
    "A file many screens away is jumped to, and stays at the top while the files around it are drawn at their real heights.",
  ),
  render: () => <FarHost />,
  play: async () => {
    const list = await waitFor(() => {
      const found = scroller("change-diff-view");
      expect(found).not.toBeNull();
      return found!;
    });
    await userEvent.click(within(document.body).getByRole("button", { name: "Go far" }));
    const target = diffSection("far/file-090.ts", list)!;
    const offset = () => target.getBoundingClientRect().top - list.getBoundingClientRect().top;
    await waitFor(() =>
      expect(target.querySelector("diffs-container")?.shadowRoot?.querySelectorAll("[data-column-number]").length).toBeGreaterThan(10),
    );
    await waitFor(() => expect(Math.abs(offset() - 4)).toBeLessThanOrEqual(1));
    await new Promise((done) => setTimeout(done, 900));
    await expect(Math.abs(offset() - 4)).toBeLessThanOrEqual(1);
  },
};

export const RevealAgain: Story = {
  parameters: storyDocumentation(
    "A second file asked for while the first is still held at the top wins: the first lets go.",
  ),
  render: () => <FarHost />,
  play: async () => {
    const list = await waitFor(() => {
      const found = scroller("change-diff-view");
      expect(found).not.toBeNull();
      return found!;
    });
    await userEvent.click(within(document.body).getByRole("button", { name: "Go far, then near" }));
    await new Promise((done) => setTimeout(done, 1200));
    const offset = diffSection("far/file-085.ts", list)!.getBoundingClientRect().top - list.getBoundingClientRect().top;
    await expect(Math.abs(offset - 4)).toBeLessThanOrEqual(1);
  },
};

function RevealHost() {
  const [mode, setMode] = React.useState<ChangeReviewMode>("overview");
  const { texts, onNeedTexts } = useHostTexts();
  const view = React.useRef<ChangesViewHandle>(null);
  return (
    <ChangesView
      ref={view}
      repository={repository}
      totals={totalsOf(changedFiles)}
      files={changedFiles}
      guide={changeGuide}
      guideStale={false}
      truncated
      texts={texts}
      onNeedTexts={onNeedTexts}
      reviewed={new Set()}
      onReviewedChange={() => undefined}
      mode={mode}
      onModeChange={setMode}
      layout="unified"
      onLayoutChange={() => undefined}
    >
      {({ toolbar, main }) => (
        <div className="flex h-[40rem] flex-col gap-3 bg-card p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-md bg-muted px-3 py-1 nessa-text-2"
              onClick={() => view.current?.reveal("src/desktop/workspace/ui/panes/legacy-columns.tsx")}
            >
              Reveal legacy-columns.tsx
            </button>
            {toolbar}
          </div>
          <div className="min-h-0 flex-1">{main}</div>
        </div>
      )}
    </ChangesView>
  );
}

export const Standalone: Story = {
  parameters: storyDocumentation(
    "Each mode stands alone on any surface, keeping its own folds: here Overview, Guide and Diff side by side in plain boxes.",
  ),
  render: () => <Standalones />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Split panes for the chat workspace" })).toBeVisible();
    await expect(canvasElement.querySelector("[data-slot=change-guide-view]")).not.toBeNull();
    await expect(canvasElement.querySelector("[data-slot=change-diff-view]")).not.toBeNull();
  },
};

function Standalones() {
  const { texts, onNeedTexts } = useHostTexts();
  const reviewed = React.useMemo(() => new Set<string>(), []);
  return (
    <div className="grid h-[44rem] grid-cols-3 gap-3 bg-background p-3">
      <div className="min-h-0 rounded-xl border border-hairline bg-card">
        <ChangeOverview repository={repository} totals={totalsOf(changedFiles)} files={changedFiles} guide={changeGuide} guideStale={false} />
      </div>
      <div className="min-h-0 rounded-xl border border-hairline bg-card">
        <ChangeGuideView
          files={changedFiles}
          guide={changeGuide}
          guideStale={false}
          texts={texts}
          onNeedTexts={onNeedTexts}
          reviewed={reviewed}
          onReviewedChange={() => undefined}
          layout="unified"
        />
      </div>
      <div className="min-h-0 rounded-xl border border-hairline bg-card">
        <ChangeDiffView
          files={changedFiles}
          texts={texts}
          onNeedTexts={onNeedTexts}
          reviewed={reviewed}
          onReviewedChange={() => undefined}
          layout="unified"
        />
      </div>
    </div>
  );
}

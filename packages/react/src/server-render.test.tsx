/** @responsibility Verifies that components render on a server, where no browser global exists. */

import assert from "node:assert/strict";
import test from "node:test";

import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerenderToNodeStream } from "react-dom/static";

// Imported by module rather than through the barrel, deliberately. The barrel
// pulls in every rich-content surface, and one of those imports a stylesheet —
// which Node cannot load at all. That is worth knowing (it is why a server
// importing the package needs a bundler that handles CSS side effects) but it
// is not what this file is testing, and going through it would mean this
// never ran.
import { AgentBackdrop, AgentCard } from "./components/agent-card";
import { AgentFigure } from "./components/agent-figure/agent-figure";
import { AvatarStack } from "./components/avatar-stack";
import { Badge } from "./components/badge";
import { BarChart } from "./components/bar-chart";
import { BloomField } from "./components/bloom-field";
import { Breadcrumb } from "./components/breadcrumb";
import { Button } from "./components/button";
import { Card, CardContent } from "./components/card";
import { ChartTooltip } from "./components/chart-tooltip";
import { Checkbox } from "./components/checkbox";
import { CheckboxList } from "./components/checkbox-list";
import { Dialog } from "./components/dialog";
import { DocumentPeople } from "./components/document-people";
import { EmptyState } from "./components/empty-state";
import { FilePreviewRoot } from "./components/file-preview/file-preview-root";
import { FilePreviewImage } from "./components/file-preview/file-preview-image";
import { FolderTile } from "./components/folder-tile";
import { PluginTile } from "./components/plugin-tile";
import { UsageMeter } from "./components/usage-meter";
import { Favicon } from "./components/favicon";
import { Input } from "./components/input";
import { LoadingText } from "./components/loading-text";
import { Terminal } from "./components/terminal";
import { preloadReplyMarkdown, ReplyMarkdown } from "./components/reply-markdown";
import { DeviceFigure } from "./components/device-figure";
import { UndoCard } from "./components/undo-card";
import { ToolTrace } from "./components/tool-trace";
import { GradientText } from "./components/gradient-text";
import { PageHeader } from "./components/page-header";
import { TypeIn } from "./components/type-in";
import { StepDots } from "./components/step-dots";
import { Message } from "./components/message";
import { ProportionBar } from "./components/proportion-bar";
import { SearchableListbox } from "./components/searchable-listbox";
import { SectionedListbox } from "./components/sectioned-listbox";
import { Sparkline } from "./components/sparkline";
import { ConversationHistory } from "./components/conversation-history";
import { Tooltip } from "./components/tooltip";
import {
  SegmentedControl,
  SegmentedControlOption,
} from "./components/segmented-control";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/tabs";

/**
 * The environment no browser test can reach.
 *
 * Every Nessa component carries `"use client"`, which says where it *hydrates*
 * — not that it is exempt from being rendered on a server first. A Next.js or
 * Remix app renders the client component's initial HTML in Node, where there
 * is no `window`, no `document`, and no `matchMedia`. A component that reads
 * one of those during render does not degrade there; it throws, and the page
 * fails to render at all.
 *
 * The Storybook suite runs in a browser, so every global is present and this
 * class of defect is invisible to it no matter how many engines it covers.
 * That is the gap this file exists for: the assertion is simply that the
 * render completes and produces markup.
 *
 * Effects are deliberately not covered. `useEffect` does not run on the
 * server, so a component reading `window` inside one is correct; the defect is
 * reading it in the render body, in a `useState` initializer, or in a
 * `useMemo` — all of which run here.
 */

/** Renders one element and returns its markup, letting a throw fail the test. */
function server(element: React.ReactElement): string {
  return renderToStaticMarkup(element);
}

test("an explicit preview registry renders only registered kinds", () => {
  const file = { src: "/a.png", name: "a.png" };
  const renderers = { image: FilePreviewImage };
  assert.match(server(<FilePreviewRoot file={file} renderers={renderers} />), /data-slot="file-preview-image"/);
  const custom = server(<FilePreviewRoot file={file} kind="diagram" renderers={{
    diagram: ({ kind }) => <span>{kind === "diagram" && "Custom diagram"}</span>,
  }} />);
  assert.match(custom, /Custom diagram/);
  for (const kind of ["pdf", "constructor"]) {
    assert.match(server(<FilePreviewRoot file={file} kind={kind} renderers={renderers} />), /No preview available/);
  }
});

test("a pending renderer leaves the header visible and shows the loading skeleton", () => {
  const pending = React.lazy(() => new Promise<{ default: typeof FilePreviewImage }>(() => {}));
  const markup = server(<FilePreviewRoot file={{ src: "/a.png", name: "a.png" }} renderers={{ image: pending }} />);
  assert.match(markup, /Download a.png/);
  assert.match(markup, /data-slot="file-preview-text-loading"/);
  assert.doesNotMatch(markup, /No preview available/);
});

test("primitives render without a browser global", async () => {
  assert.ok(server(<Button>Continue</Button>).includes("Continue"));
  assert.ok(server(<Badge>New</Badge>).includes("New"));
  assert.ok(
    server(<Input aria-label="Name" defaultValue="Ada" />).includes("Ada"),
  );
  assert.ok(server(<Checkbox aria-label="Agree" />).length > 0);
  assert.ok(
    server(<LoadingText>Loading Files</LoadingText>).includes("Loading Files"),
  );
  assert.ok(
    server(
      <Terminal aria-label="Shell" subscribe={() => () => {}} onInput={() => {}} />,
    ).includes('data-slot="terminal"'),
  );
  {
    // Words loads on first draw: until it has, the reply is plain text.
    const early = server(<ReplyMarkdown>{"## Soon"}</ReplyMarkdown>);
    assert.ok(early.includes("data-loading") && early.includes("## Soon"));
    await preloadReplyMarkdown();
  }
  {
    // Words parses on the server too, and the tail of a streaming reply has
    // its unfinished syntax completed.
    const reply = server(
      <ReplyMarkdown streaming>{"## Done\n\n| a | b |\n|---|--:|\n| 1 | 2 |\n\nSee $x^2$ and **bol"}</ReplyMarkdown>,
    );
    assert.ok(reply.includes("<h2>"));
    assert.ok(
      server(<ReplyMarkdown>{"## Done"}</ReplyMarkdown>).includes("<h2>Done</h2>"),
    );
    assert.ok(reply.includes('data-slot="markdown-table"'));
    assert.ok(reply.includes("<svg"));
    assert.ok(reply.includes("<strong>"));
    // Words' session keeps addresses as written; only safe ones are drawn.
    const links = server(
      <ReplyMarkdown>{"[a](javascript:alert(1)) [b](JaVa\tScript:1) [c](data:text/html,1) ![d](javascript:1) [e](https://ok.example) [f](/docs)"}</ReplyMarkdown>,
    );
    assert.ok(!/javascript|data:text/i.test(links));
    assert.ok(links.includes('href="https://ok.example"'));
    assert.ok(links.includes('href="/docs"'));
    // `$$x$$` in a line stays in the line; one that is its whole paragraph is a block.
    const maths = server(
      <ReplyMarkdown>{"see **$$x$$** more\n\n$$\ny^2\n$$"}</ReplyMarkdown>,
    );
    const [inLine, alone] = maths.split("</p>");
    assert.ok(inLine.includes("<code>x</code>") && !inLine.includes("<pre"));
    assert.ok(alone.includes('<pre class="my-3">y^2</pre>') && !alone.includes("<p>"));
    // Display maths Words writes straight into a list item or a quote is a block there too.
    const nested = server(
      <ReplyMarkdown>{"- item\n\n  $$\n  y\n  $$\n\n> $$\n> z\n> $$"}</ReplyMarkdown>,
    );
    assert.ok(nested.includes('<pre class="my-3">y</pre>'));
    assert.ok(nested.includes('<pre class="my-3">z</pre>'));
    // Only footnote ids are made unique per reply; the agent's own anchors stay.
    const anchors = server(<ReplyMarkdown>{"[top](#top) and a note[^1]\n\n[^1]: n"}</ReplyMarkdown>);
    assert.ok(anchors.includes('href="#top"'));
    assert.ok(!anchors.includes('href="#fn-1"') && /href="#[^"]+-fn-1"/.test(anchors));
    // A table's copy keeps what its cells hold, escaped as Markdown.
    const table = server(
      <ReplyMarkdown>{"| a | b |\n|---|---|\n| `x\\|y` | 2*3 ![i](https://i.example/a.png) |"}</ReplyMarkdown>,
    );
    assert.ok(table.includes("Copy table"));
  }
  assert.ok(
    server(
      <UndoCard action="Archived" title="Release notes" onUndo={() => {}} />,
    ).includes("Release notes"),
  );
  assert.ok(
    server(
      <BloomField spread={{ to: 1, duration: 600 }} ripple={1} />,
    ).includes('data-slot="bloom-field"'),
  );
  assert.ok(server(<TypeIn text="Nessa" />).includes("Nessa"));
  assert.ok(
    server(<DeviceFigure kind="server" dimmed />).includes('data-dimmed="true"'),
  );
  assert.ok(server(<GradientText>Nessa</GradientText>).includes(">Nessa</span>"));
  assert.ok(server(<PageHeader title="Devices" />).includes(">Devices</h1>"));
  assert.ok(server(<StepDots count={3} current={1} />).includes("Step 2 of 3"));
  assert.ok(
    server(<AgentCard agent="clawd" name="Claude" />).includes(
      'data-agent="clawd"',
    ),
  );
  assert.ok(
    server(<AgentBackdrop agent="codex" />).includes(
      'data-slot="agent-backdrop"',
    ),
  );
  assert.ok(
    server(<AgentFigure agent="codex" lively />).includes(
      'data-slot="agent-figure"',
    ),
  );
  assert.ok(
    server(
      <ToolTrace
        now={0}
        steps={[
          {
            id: "a",
            label: "Read",
            detail: "README.md",
            status: "completed",
            startedAtMs: 0,
            endedAtMs: 100,
          },
        ]}
      />,
    ).includes("Ran 1 tool"),
  );
  // A running trace without a host clock draws against its own calls' times
  // on the server, so the server and the first client render agree.
  const running = () =>
    server(
      <ToolTrace
        status="running"
        steps={[
          {
            id: "a",
            label: "Ran",
            status: "running",
            startedAtMs: 1_000,
          },
          {
            id: "b",
            label: "Read",
            status: "completed",
            startedAtMs: 0,
            endedAtMs: 1_500,
          },
        ]}
      />,
    );
  const first = running();
  assert.ok(first.includes("Working"));
  assert.equal(running(), first);
  assert.ok(
    server(<Favicon href="https://example.com/a" />).includes(
      "https://example.com/favicon.ico",
    ),
  );
  assert.ok(
    server(<Favicon href="mailto:ada@example.com" fallback="@" />).includes(
      "@",
    ),
  );
  assert.ok(
    !server(<Favicon href="setup.html" fallback="@" />).includes("<img"),
  );
  assert.ok(
    !server(<Favicon href="http://printer.local/" fallback="@" />).includes(
      "<img",
    ),
  );
  assert.ok(
    server(<Favicon href="http://example.com." />).includes(
      "https://example.com/favicon.ico",
    ),
  );
  assert.ok(
    server(<Favicon href="https://docs.example.com:8443/a" />).includes(
      "https://docs.example.com:8443/favicon.ico",
    ),
  );
  assert.ok(
    !server(<Favicon href="http://example.com:8080/" fallback="@" />).includes(
      "<img",
    ),
  );
  assert.ok(
    server(
      <Card>
        <CardContent>Body</CardContent>
      </Card>,
    ).includes("Body"),
  );
});

test("a tooltip renders its trigger on the server, open or not", () => {
  const markup = server(
    <Tooltip content="Search" shortcut="Meta+K" defaultOpen>
      <Button label="Search">S</Button>
    </Tooltip>,
  );
  assert.ok(markup.includes('aria-label="Search"'));
  assert.ok(markup.includes('aria-keyshortcuts="Meta+K"'));
});

test("a dialog renders on the server, open or not", () => {
  const closed = server(
    <Dialog title="Share" trigger={<Button>Share</Button>}>
      Body
    </Dialog>,
  );
  assert.ok(closed.includes("Share"));
  // An open dialog portals, and a portal has nowhere to go without a
  // document; what matters is that rendering it does not throw.
  assert.doesNotThrow(() =>
    server(
      <Dialog title="Share" description="Pick hosts" defaultOpen>
        Body
      </Dialog>,
    ),
  );
});

test("a checkbox list renders its rows, count and states on the server", () => {
  const markup = server(
    <CheckboxList
      label="Hosts"
      options={[
        { value: "a", label: "Alpha", description: "SSH" },
        { value: "b", label: "Beta" },
        {
          value: "c",
          label: "Gamma",
          disabled: true,
          disabledReason: "Offline",
        },
      ]}
      value={["a"]}
      onValueChange={() => {}}
      max={1}
    />,
  );
  assert.ok(markup.includes('role="group"'));
  assert.ok(markup.includes("1 of 1 selected"));
  assert.ok(markup.includes('checked=""'));
  assert.ok(markup.includes("Offline"));
  assert.ok(markup.includes('aria-disabled="true"'));
});

test("a Radix-backed composite renders its initial tab on the server", () => {
  const markup = server(
    <Tabs defaultValue="one">
      <TabsList>
        <TabsTrigger value="one">One</TabsTrigger>
        <TabsTrigger value="two">Two</TabsTrigger>
      </TabsList>
      <TabsContent value="one">First panel</TabsContent>
      <TabsContent value="two">Second panel</TabsContent>
    </Tabs>,
  );
  assert.ok(markup.includes("First panel"));
  assert.ok(markup.includes("One"));
});

test("the listboxes render their rows on the server", () => {
  const items = [
    { id: "a", label: "Alpha" },
    { id: "b", label: "Beta" },
  ];
  const searchable = server(
    <SearchableListbox
      items={items}
      getItemId={(item) => item.id}
      getItemKeywords={(item) => [item.label]}
      renderItem={(item) => item.label}
      listLabel="Items"
    />,
  );
  assert.ok(searchable.includes("Alpha"));
  assert.ok(searchable.includes("Beta"));

  const sectioned = server(
    <SectionedListbox
      sections={[{ id: "s", label: "Section", items }]}
      getItemId={(item) => item.id}
      renderItem={(item) => item.label}
      listLabel="Items"
    />,
  );
  assert.ok(sectioned.includes("Section"));
  assert.ok(sectioned.includes("Alpha"));
});

test("identity and navigation primitives render on the server", () => {
  const stack = server(
    <AvatarStack
      label="4 agents"
      items={[
        { seed: "a", name: "Ada" },
        { seed: "b", name: "Grace" },
        { seed: "c", name: "Linus" },
        { seed: "d", name: "Edsger" },
      ]}
    />,
  );
  assert.ok(stack.includes('aria-label="4 agents"'));
  assert.ok(stack.includes("+1"));
  const trail = server(
    <Breadcrumb
      label="Trail"
      items={[{ label: "Home", onSelect: () => {} }, { label: "Here" }]}
    />,
  );
  assert.ok(trail.includes('aria-current="page"'));
  assert.ok(server(<EmptyState title="Nothing yet" />).includes("Nothing yet"));
});

/**
 * The glass lens is measured in the browser, so a server render has no lens
 * to draw. The pressed option has to carry the selection itself until it is
 * placed, or the control would render with nothing chosen.
 */
test("a glass segmented control marks its selection before the lens exists", () => {
  const markup = server(
    <SegmentedControl variant="glass" aria-label="View" defaultValue="b">
      <SegmentedControlOption value="a">A</SegmentedControlOption>
      <SegmentedControlOption value="b">B</SegmentedControlOption>
    </SegmentedControl>,
  );
  assert.ok(markup.includes('data-lens="pending"'));
  assert.ok(!markup.includes("segmented-control-lens"));
  assert.ok(markup.includes('aria-pressed="true"'));
});

test("the chart primitives render on the server, measuring nothing until hydrated", () => {
  const sparkline = server(
    <Sparkline
      points={[
        { x: 0, y: 1 },
        { x: 1, y: 2 },
      ]}
      aria-label="Trend"
    />,
  );
  assert.ok(sparkline.includes('aria-label="Trend"'));
  assert.ok(!sparkline.includes("<svg"));
  const bar = server(
    <ProportionBar
      legend
      formatValue={String}
      segments={[
        { id: "a", label: "Alpha", value: 3 },
        { id: "b", label: "Beta", value: 1 },
      ]}
    />,
  );
  assert.ok(bar.includes("Alpha") && bar.includes("Beta"));
  assert.ok(
    server(
      <ChartTooltip anchor={{ x: 10, y: 20 }}>Reading</ChartTooltip>,
    ).includes("Reading"),
  );
});

test("a conversation surface renders its content on the server", () => {
  assert.ok(server(<Message>Hello</Message>).includes("Hello"));
});

/**
 * The guard is only worth having if it fails on the thing it guards against,
 * so this proves the environment really is bare rather than quietly polyfilled
 * by the test runner.
 */
test("the render really does happen without a DOM", () => {
  assert.equal(typeof globalThis.document, "undefined");
  assert.equal(typeof globalThis.window, "undefined");
  function ReadsTheDom() {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    return <span>{String(window.innerWidth)}</span>;
  }
  assert.throws(() => server(<ReadsTheDom />));
});

test("a conversation list with row actions renders its rows on the server, with no swipe tray", () => {
  const markup = server(
    <ConversationHistory
      conversations={[{ id: "notes", title: "Release notes" }]}
      rowActions={() => [{ id: "archive", label: "Archive" }]}
    />,
  );
  assert.ok(markup.includes("Release notes"));
  assert.ok(!markup.includes("swipe"));
  assert.ok(!markup.includes("Archive"));
});

test("document editor and review render with stable server HTML", async () => {
  const { DocumentEditor } = await import("./components/document-editor");
  const { DocumentReview } = await import("./composites/document-review");
  const markdown = "# Brief\n\n| One | Two |\n| --- | --- |\n| Cell | |"
  const first = renderToStaticMarkup(<DocumentEditor defaultMarkdown={markdown} />)
  const second = renderToStaticMarkup(<DocumentEditor defaultMarkdown={markdown} />)
  assert.equal(first, second)
  assert.ok(first.includes("<table"))
  const review = renderToStaticMarkup(<DocumentReview title="Review brief" defaultMarkdown={markdown} />)
  assert.ok(review.includes("Review brief"))
  assert.ok(review.includes("Comments"))
})


test("public document surfaces stream their content on the server", async () => {
  const { DocumentEditor } = await import("./components/lazy/document-editor")
  const { DocumentReview } = await import("./composites/lazy/document-review")
  const { prelude } = await prerenderToNodeStream(<>
    <DocumentEditor defaultMarkdown="# Streamed document" />
    <DocumentReview title="Streamed review" defaultMarkdown="Review text" />
  </>)
  let markup = ""
  for await (const chunk of prelude) markup += chunk.toString()
  assert.ok(markup.includes("Streamed document"))
  assert.ok(markup.includes("Streamed review"))
  assert.ok(markup.includes("Review text"))
})

test("a live document shows its first text on the server and joins nothing there", async () => {
  const { LiveDocumentEditor } = await import("./components/live-document-editor")
  const session = { open: () => { throw new Error("joined on the server") } }
  assert.match(renderToStaticMarkup(<LiveDocumentEditor session={session} markdown="# Trip" />), /Trip/)
  assert.equal(renderToStaticMarkup(<DocumentPeople people={[]} />), "")
  assert.match(renderToStaticMarkup(<DocumentPeople people={[{ key: "1", id: "maya", name: "Maya", kind: "person", color: 1 }]} />), /Maya is here/)
})

test("the tests of live documents run on an editor that shows what the real one shows", async () => {
  const { listedPlugins } = await import("./components/document-editor")
  const { livePlugins } = await import("./components/document-editor/live/markdown")
  const { headlessEditor } = await import("./components/document-editor/live/testing-editor")
  const { createPlateEditor } = await import("platejs/react")
  const shown = (editor: { plugins: Record<string, { node?: { type?: string; isElement?: boolean; isLeaf?: boolean; isInline?: boolean; isVoid?: boolean } }> }) => Object.values(editor.plugins)
    .filter(({ node }) => node?.isElement || node?.isLeaf).map(({ node }) => [node!.type, !!node!.isInline, !!node!.isVoid].join()).sort()
  assert.deepEqual(shown(headlessEditor() as never), shown(createPlateEditor({ plugins: listedPlugins(livePlugins) as never }) as never))
})

test("folder, plugin, usage and bar chart render without a browser global", () => {
  assert.match(server(<FolderTile name="Trips" count={4} />), /Trips/);
  assert.match(server(<FolderTile name="Trips" renaming />), /value="Trips"/);
  assert.match(server(<PluginTile icon={null} name="GitHub" installed={false} />), /aria-label="Add GitHub"/);
  assert.match(server(<UsageMeter label="Published" used={2} limit={3} />), /aria-valuetext="2 of 3"/);
  assert.match(
    server(<BarChart aria-label="Opens" bars={[{ id: "a", label: "Today", value: 3 }]} />),
    /aria-valuetext="Today, 3"/,
  );
});

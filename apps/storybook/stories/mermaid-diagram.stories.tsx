import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, userEvent, waitFor, within } from "storybook/test"
import { MermaidDiagram } from "@nessalabs/ui"

import { storyDocumentation } from "./story-documentation"

function DiagramFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex w-[min(40rem,calc(100vw-2rem))] flex-col gap-4 rounded-3xl border border-border bg-background p-6">
      {children}
    </div>
  )
}

const flowchart = `graph TD
  A[Chunk arrives] --> B{Backlog?}
  B -- yes --> C[Ease velocity toward backlog / trail]
  B -- no --> D[Hold position]
  C --> E[Reveal characters]
  E --> B
  D --> B`

const sequence = `sequenceDiagram
  participant H as Host app
  participant S as useMessageStreamText
  participant D as Display
  H->>S: text so far (bursty chunks)
  S->>S: pace reveal to arrival rate
  S->>D: smoothed text + static prefix
  D->>D: fade in new characters`

const meta = {
  title: "Charts/MermaidDiagram",
  component: MermaidDiagram,
  tags: ["autodocs", "test"],
  parameters: {
    docs: {
      description: {
        component:
          "A Mermaid diagram rendered to SVG — one component for every Mermaid grammar: flowcharts, sequence diagrams, state and class diagrams, gantt charts, and the rest. It follows the nearest CodeBlockProvider's mode so diagrams switch light and dark with the app, keeps the last successful render on screen while streaming source is momentarily invalid, and carries a copy control for the Mermaid source. MessageMarkdown composes it automatically for ```mermaid fences.",
      },
    },
  },
} satisfies Meta<typeof MermaidDiagram>

export default meta
type Story = StoryObj<typeof meta>

export const Flowchart: Story = {
  args: { chart: flowchart },
  argTypes: {
    chart: { control: "text", description: "The Mermaid source." },
    mode: {
      control: "select",
      options: ["system", "light", "dark"],
      description:
        "Theme side; falls back to the nearest CodeBlockProvider's mode.",
    },
  },
  parameters: storyDocumentation(
    "A flowchart from plain Mermaid source. The diagram theme follows the CodeBlockProvider mode — flip the Storybook theme toolbar and the diagram re-renders to match. Hovering reveals two controls: expand opens a fullscreen viewer with drag-to-pan and wheel zoom for diagrams too large to read inline, and copy copies the Mermaid source itself.",
  ),
  render: (args) => (
    <DiagramFrame>
      <MermaidDiagram {...args} />
    </DiagramFrame>
  ),
  // No dialog interaction here: the flagship story rests on the drawn
  // diagram, so watching it in the dev canvas never flashes the viewer.
  // The fullscreen flow lives in the FullscreenViewer story.
  play: async ({ canvasElement }) => {
    const diagram = canvasElement.querySelector('[data-slot="mermaid-diagram"]')!
    // The expand control only renders once Mermaid has produced the SVG and
    // the reveal settled, so waiting for it also proves the diagram
    // rendered (the copy icon is an svg too, so a bare svg query would
    // pass early).
    await waitFor(
      () =>
        expect(
          diagram.querySelector('button[aria-label="Expand diagram"]'),
        ).toBeTruthy(),
      { timeout: 15000 },
    )
    await expect(
      diagram.querySelector('[data-slot="copy-button"]'),
    ).toHaveAttribute("aria-label", "Copy diagram source")
    const drawing = [...diagram.querySelectorAll("svg")]
      .find((svg) => !svg.closest("button"))!
      .getBoundingClientRect()
    for (const control of diagram.querySelectorAll("button")) {
      const box = control.getBoundingClientRect()
      await expect(box.right).toBeLessThanOrEqual(drawing.right)
      await expect(box.top).toBeGreaterThanOrEqual(drawing.top)
      await expect(box.left).toBeGreaterThanOrEqual(drawing.left)
      await expect(box.bottom).toBeLessThanOrEqual(drawing.bottom)
    }
  },
}

export const FullscreenViewer: Story = {
  args: { chart: flowchart },
  parameters: storyDocumentation(
    "The pan-and-zoom viewer, a panel over the page opened from the hover expand control: drag to pan, wheel-zoom toward the cursor, and reset to refit. It keeps a margin on every side; a host with taller chrome at the top of its window sets `--nessa-viewer-top`. Escape or a click outside closes it. Kept as its own story so the flagship diagram stories rest on the inline drawing instead of flashing a dialog while their interaction test runs.",
  ),
  render: (args) => (
    <DiagramFrame>
      <MermaidDiagram {...args} />
    </DiagramFrame>
  ),
  play: async ({ canvasElement }) => {
    const diagram = canvasElement.querySelector('[data-slot="mermaid-diagram"]')!
    await waitFor(
      () =>
        expect(
          diagram.querySelector('button[aria-label="Expand diagram"]'),
        ).toBeTruthy(),
      { timeout: 15000 },
    )
    // Expand opens the pan-and-zoom viewer as a modal dialog.
    const expand = diagram.querySelector<HTMLButtonElement>(
      'button[aria-label="Expand diagram"]',
    )!
    expand.click()
    await waitFor(() => {
      const viewer = document.querySelector('[data-slot="mermaid-viewer"]')
      expect(viewer).toBeTruthy()
      expect((viewer as HTMLDialogElement).open).toBe(true)
      expect(viewer!.querySelector("svg")).toBeTruthy()
    })
    const viewer = document.querySelector('[data-slot="mermaid-viewer"]')!
    // The panel keeps clear of every edge of the window, and of more at the
    // top where the host asks for it.
    const panel = viewer.getBoundingClientRect()
    await expect(panel.left).toBeGreaterThanOrEqual(24)
    await expect(panel.top).toBeGreaterThanOrEqual(24)
    await expect(window.innerWidth - panel.right).toBeGreaterThanOrEqual(24)
    await expect(window.innerHeight - panel.bottom).toBeGreaterThanOrEqual(24)
    document.documentElement.style.setProperty("--nessa-viewer-top", "80px")
    await expect(viewer.getBoundingClientRect().top).toBe(80)
    document.documentElement.style.removeProperty("--nessa-viewer-top")
    // Escape closes the viewer and reaches nothing behind it, not even a
    // listener that takes keys on the document in the capture phase.
    const pageKeys = fn()
    document.addEventListener("keydown", pageKeys, true)
    await userEvent.keyboard("{Escape}")
    document.removeEventListener("keydown", pageKeys, true)
    await expect(pageKeys).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(document.querySelector('[data-slot="mermaid-viewer"]')).toBeNull(),
    )
    expand.click()
    const again = await waitFor(() => {
      const dialog = document.querySelector<HTMLDialogElement>(
        '[data-slot="mermaid-viewer"]',
      )
      expect(dialog?.open).toBe(true)
      return dialog!
    })
    // A drag that starts on the panel and ends on the dimmed page also
    // clicks the dialog, and leaves it open. A click out there closes it.
    const click = (down: number, up: number) => {
      const at = (clientX: number) => ({ bubbles: true, clientX, clientY: 200 })
      again.dispatchEvent(new PointerEvent("pointerdown", at(down)))
      again.dispatchEvent(new MouseEvent("click", at(up)))
    }
    click(200, 4)
    click(4, 200)
    await expect(again.open).toBe(true)
    click(4, 4)
    await waitFor(() =>
      expect(document.querySelector('[data-slot="mermaid-viewer"]')).toBeNull(),
    )
    expand.click()
    const close = await waitFor(() => {
      const button = document.querySelector<HTMLButtonElement>(
        '[data-slot="mermaid-viewer"] button[aria-label="Close viewer"]',
      )
      expect(button).toBeTruthy()
      return button!
    })
    close.click()
    await waitFor(() =>
      expect(document.querySelector('[data-slot="mermaid-viewer"]')).toBeNull(),
    )
  },
}

const smallChart = `flowchart TD
  a[One] --> b[Two]`
const wideChart = `flowchart LR
${Array.from({ length: 12 }, (_, step) => `  s${step}[Step ${step} of the work] --> s${step + 1}[Step ${step + 1} of the work]`).join("\n")}`

export const SmallAndWide: Story = {
  args: { chart: smallChart },
  parameters: storyDocumentation(
    "A diagram narrower than the page is drawn at its own size in the middle. One too wide for the page shrinks only as far as its labels stay readable, then scrolls sideways. One too small to hold the two controls keeps them beside it.",
  ),
  render: (args) => (
    <DiagramFrame>
      <MermaidDiagram {...args} />
      <MermaidDiagram chart={wideChart} />
      <MermaidDiagram chart={"graph TD\n  a[A]"} />
    </DiagramFrame>
  ),
  play: async ({ canvasElement }) => {
    const drawing = async (index: number) =>
      waitFor(
        () => {
          const svg = canvasElement
            .querySelectorAll('[data-slot="mermaid-diagram"]')
            [index]!.querySelector<SVGSVGElement>('svg[id^="nessa-mermaid"]')
          expect(svg).toBeTruthy()
          return svg!
        },
        { timeout: 15000 },
      )
    const small = await drawing(0)
    const box = small.getBoundingClientRect()
    const page = small.parentElement!.getBoundingClientRect()
    await expect(Math.abs(box.width - small.viewBox.baseVal.width)).toBeLessThan(1)
    await expect(
      Math.abs(box.left - page.left - (page.right - box.right)),
    ).toBeLessThan(2)
    const wide = await drawing(1)
    const port = wide.parentElement!
    await expect(
      wide.getBoundingClientRect().width / wide.viewBox.baseVal.width,
    ).toBeGreaterThanOrEqual(0.59)
    await expect(port.scrollWidth).toBeGreaterThan(port.clientWidth)
    await waitFor(() => expect(port).toHaveAttribute("tabindex", "0"))
    await expect(small.parentElement!).not.toHaveAttribute("tabindex")
    const tiny = await drawing(2)
    const host = tiny.closest('[data-slot="mermaid-diagram"]')!
    await waitFor(
      () => expect(host.querySelectorAll("button").length).toBe(2),
      { timeout: 15000 },
    )
    for (const control of host.querySelectorAll("button"))
      await expect(control.getBoundingClientRect().left).toBeGreaterThanOrEqual(
        tiny.getBoundingClientRect().right,
      )
  },
}

export const SequenceDiagram: Story = {
  args: { chart: sequence },
  parameters: storyDocumentation(
    "A sequence diagram — the same component, a different Mermaid grammar: participants, ordered messages, and self-calls all render from the source block, so hosts need no separate sequence-diagram component.",
  ),
  render: (args) => (
    <DiagramFrame>
      <MermaidDiagram {...args} />
    </DiagramFrame>
  ),
  play: async ({ canvasElement }) => {
    const diagram = canvasElement.querySelector('[data-slot="mermaid-diagram"]')!
    // Wait for the expand control — proof the SVG rendered — before reading
    // the participant names out of the drawn diagram.
    await waitFor(
      () =>
        expect(
          diagram.querySelector('button[aria-label="Expand diagram"]'),
        ).toBeTruthy(),
      { timeout: 15000 },
    )
    // The drawn diagram mounts a render tick after the SVG lands (the
    // generating placeholder morphs out first), so poll for its text.
    await waitFor(() =>
      expect(diagram.textContent).toMatch(/useMessageStreamText/),
    )
  },
}

export const InvalidSource: Story = {
  args: { chart: "graph TD\n  A[Chunk arrives] -->" },
  parameters: storyDocumentation(
    "Source that never parses — a truncated or malformed diagram from a model. Instead of shimmering forever, the surface settles into the muted raw source once the render fails, so the reader can still see (and copy) what was emitted.",
  ),
  render: (args) => (
    <DiagramFrame>
      <MermaidDiagram {...args} />
    </DiagramFrame>
  ),
  play: async ({ canvasElement }) => {
    const diagram = canvasElement.querySelector('[data-slot="mermaid-diagram"]')!
    const surface = diagram.querySelector<HTMLElement>(
      '[data-slot="generating-surface"]',
    )!
    // The failed render settles the surface into the raw-source fallback.
    await waitFor(
      () => expect(surface).toHaveAttribute("data-phase", "settled"),
      { timeout: 15000 },
    )
    const fallback = surface.querySelector("pre")!
    await expect(fallback.textContent).toContain("Chunk arrives")
    // The reveal finished: the content wrapper is fully opaque, not
    // mid-fade.
    const content = surface.querySelector<HTMLElement>(
      '[data-slot="generating-surface-content"]',
    )!
    await waitFor(() => expect(getComputedStyle(content).opacity).toBe("1"))
    // No drawn diagram means no expand control.
    await expect(
      diagram.querySelector('button[aria-label="Expand diagram"]'),
    ).toBeNull()
    await waitFor(() =>
      expect(surface.getAnimations({ subtree: true }).length).toBe(0),
    )
  },
}

/**
 * Story scaffolding: replays the sequence source arriving in chunks, the
 * way a model streams a ```mermaid fence, so the generating placeholder
 * and its morph into the drawn diagram are visible on demand.
 */
function StreamingDiagramDemo() {
  const [chart, setChart] = React.useState("")
  const [arriving, setArriving] = React.useState(true)
  const timer = React.useRef(0)
  const start = React.useCallback(() => {
    window.clearInterval(timer.current)
    setChart("")
    setArriving(true)
    let cursor = 0
    timer.current = window.setInterval(() => {
      cursor = Math.min(cursor + 9, sequence.length)
      setChart(sequence.slice(0, cursor))
      if (cursor >= sequence.length) {
        window.clearInterval(timer.current)
        setArriving(false)
      }
    }, 60)
  }, [])
  React.useEffect(() => {
    start()
    return () => window.clearInterval(timer.current)
  }, [start])
  return (
    <DiagramFrame>
      <MermaidDiagram chart={chart} streaming={arriving} />
    </DiagramFrame>
  )
}

export const StreamingSource: Story = {
  args: { chart: sequence },
  parameters: storyDocumentation(
    "Diagram source streaming in the way a model emits a ```mermaid fence. While the source is still arriving, a GeneratingSurface placeholder — drifting smoke behind a shimmering label — holds the space instead of flashing raw source text or a half-streamed diagram; once the fence completes (`streaming` flips off — MessageMarkdown does this automatically when the fence closes), the placeholder morphs into the drawn diagram in two beats: the surface first resizes to the diagram's height, then the smoke fades through into the diagram as it sharpens in from a soft blur.",
  ),
  render: () => <StreamingDiagramDemo />,
  play: async ({ canvasElement }) => {
    const diagram = canvasElement.querySelector('[data-slot="mermaid-diagram"]')!
    const surface = diagram.querySelector<HTMLElement>(
      '[data-slot="generating-surface"]',
    )!
    // While source streams, the placeholder holds the space — no raw
    // Mermaid text is ever visible.
    await expect(surface).toHaveAttribute("data-phase", "generating")
    await expect(diagram.textContent).not.toMatch(/sequenceDiagram/)
    const widths = new Set<number>()
    await waitFor(
      () => {
        if (surface.dataset.phase === "generating") widths.add(surface.offsetWidth)
        expect(
          diagram.querySelector('button[aria-label="Expand diagram"]'),
        ).toBeTruthy()
      },
      { timeout: 15000 },
    )
    await expect(widths.size).toBeLessThanOrEqual(1)
    // The reveal morph completes and tears its animations down.
    await waitFor(
      () => expect(surface).toHaveAttribute("data-phase", "settled"),
      { timeout: 15000 },
    )
    await waitFor(() =>
      expect(surface.getAnimations({ subtree: true }).length).toBe(0),
    )
    await expect(diagram.querySelector("svg")).toBeTruthy()
  },
}

const REMOTE_PATH = "/nessa-diagram-request/"

function remoteCharts(remote: string) {
  return {
    drawn: [
      `graph TD\n  A["Label<img src='${remote}label.png'/>"] --> B`,
      `graph TD\n  A["Media<video poster='${remote}poster.png'></video><input type='image' src='${remote}input.png'>"]`,
      `graph TD\n  A["Svg<svg><image href='${remote}svg.png'/></svg>"]`,
      `%%{init: {"dompurifyConfig": {"FORBID_TAGS": []}, "securityLevel": "loose"}}%%\ngraph TD\n  A["Loose<img src='${remote}loose.png'/>"]`,
    ],
    refused: [
      `graph TD\n  A@{ img: "${remote}node.png", w: 60, h: 60 }`,
      `graph TD\n  A["<span style='background:url(${remote}style.png)'>x</span>"]`,
      `%%{init: {"themeCSS": "span{background:\\u0075rl(${remote}theme.png)}"}}%%\ngraph TD\n  A`,
      `---\nconfig:\n  themeCSS: "span{background:\\x75rl(${remote}matter.png)}"\n---\ngraph TD\n  A`,
      `stateDiagram-v2\n  S\n  classDef k background:url(${remote}class.png)\n  class S k`,
      `sequenceDiagram\n  participant A\n  properties A: {"icon": "${remote}icon.png"}\n  A->>A: hi`,
      `stateDiagram-v2\n  S\n  classDef k fill:#fff,background:u;rl(${remote}semicolon.png)\n  class S k`,
      `graph TD\n  A["<span style='color:#fff;background:u;rl(${remote}label-semicolon.png)'>x</span>"]`,
      `graph TD\n  A@{ label: "style :#", im;g: "${remote}node-semicolon.png", w: 60, h: 60 }`,
      `stateDiagram-v2\n  S: <span style='background#58;url(#Tab;${remote}entity.png)'>x</span>`,
      `---\nconfig:\n  fontFamily: "x; background:u/**/rl(${remote}comment.png)"\n---\ngraph TD\n  A`,
      `sequenceDiagram\n  participant A\n  A->>A: style:#a;propert;ies A: {"icon": "${remote}icon-semicolon.png"}`,
    ],
  }
}

export const RemoteContent: Story = {
  args: { chart: flowchart },
  parameters: storyDocumentation(
    "Diagram source is often written by a model, so drawing it never requests anything: pictures inside labels are dropped, and a chart that names a node image, a CSS url(), or a sequence actor icon stays as its source text.",
  ),
  beforeEach: () => {
    performance.clearResourceTimings()
  },
  render: () => {
    const { drawn, refused } = remoteCharts(window.location.origin + REMOTE_PATH)
    return (
      <DiagramFrame>
        {[...drawn, ...refused].map((chart) => (
          <MermaidDiagram key={chart} chart={chart} />
        ))}
      </DiagramFrame>
    )
  },
  play: async ({ canvasElement }) => {
    const { drawn, refused } = remoteCharts(window.location.origin + REMOTE_PATH)
    const diagrams = [
      ...canvasElement.querySelectorAll('[data-slot="mermaid-diagram"]'),
    ]
    await waitFor(
      () => {
        for (const diagram of diagrams) {
          expect(
            diagram.querySelector('svg[id^="nessa-mermaid"], pre'),
          ).toBeTruthy()
        }
      },
      { timeout: 30000 },
    )
    const requested = () =>
      performance
        .getEntriesByType("resource")
        .filter((entry) => entry.name.includes(REMOTE_PATH))
        .map((entry) => entry.name)
    const probe = `${window.location.origin}${REMOTE_PATH}probe.png`
    new Image().src = probe
    await waitFor(() => expect(requested()).toContain(probe))
    await expect(requested()).toEqual([probe])
    await expect(
      diagrams.filter((diagram) => diagram.querySelector("pre")).length,
    ).toBe(refused.length)
    await expect(
      diagrams.filter((diagram) =>
        diagram.querySelector('svg[id^="nessa-mermaid"]'),
      ).length,
    ).toBe(drawn.length)
  },
}

export const RefusedAfterDrawn: Story = {
  args: { chart: flowchart },
  parameters: storyDocumentation(
    "When a drawn diagram's source changes to one that would request something, the new source is shown instead of the old drawing.",
  ),
  render: function RefusedAfterDrawnExample() {
    const [chart, setChart] = React.useState(flowchart)
    const refused = remoteCharts(window.location.origin + REMOTE_PATH).refused[0]
    return (
      <DiagramFrame>
        <button type="button" onClick={() => setChart(refused)}>Change source</button>
        <MermaidDiagram chart={chart} />
      </DiagramFrame>
    )
  },
  play: async ({ canvasElement }) => {
    const drawing = () => canvasElement.querySelector('svg[id^="nessa-mermaid"]')
    await waitFor(() => expect(drawing()).toBeTruthy(), { timeout: 30000 })
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Change source" }))
    await waitFor(() => expect(canvasElement.querySelector("pre")).toHaveTextContent("node.png"))
    await expect(drawing()).toBeNull()
  },
}

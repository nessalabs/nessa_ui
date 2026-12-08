import * as React from "react"
import { Button, ToolTrace, VirtualStack } from "@nessalabs/ui"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { storyDocumentation } from "./story-documentation"

interface Row {
  id: string
  lines: number
}

const lineCounts = [1, 3, 2, 8, 1, 5, 14, 2, 4, 1, 6, 22]
const row = (index: number): Row => ({ id: `row-${index}`, lines: lineCounts[index % lineCounts.length]! })
const rows = (from: number, to: number) => Array.from({ length: to - from }, (_, at) => row(from + at))

function Card({ item, action = false, trace = false }: { item: Row; action?: boolean; trace?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3 font-sans nessa-text-3 text-foreground">
      <div className="font-medium">{item.id}</div>
      {trace && (
        <ToolTrace
          aria-label={`Work in ${item.id}`}
          steps={[
            { id: `${item.id}-read`, label: `Read ${item.id}.ts`, status: "completed" },
            { id: `${item.id}-edit`, label: `Edit ${item.id}.ts`, status: "completed" },
          ]}
        />
      )}
      {action && (
        <>
          <Button size="sm" variant="ghost">Open {item.id}</Button>
          {/* A roving group's other option: a button Tab does not stop on. */}
          <Button size="sm" variant="ghost" tabIndex={-1}>More {item.id}</Button>
        </>
      )}
      {Array.from({ length: item.lines }, (_, line) => (
        <p key={line} className="text-muted-foreground">
          Line {line + 1} of a row whose height is only known once it is drawn.
        </p>
      ))}
    </div>
  )
}

function Stack({
  initial,
  label,
  footer = false,
  actions,
  virtualize,
  traces = false,
}: {
  initial: Row[]
  label: string
  footer?: boolean
  actions?: (index: number) => boolean
  virtualize?: boolean
  traces?: boolean
}) {
  const scroller = React.useRef<HTMLDivElement>(null)
  const [items, setItems] = React.useState(initial)
  const [grown, setGrown] = React.useState(0)
  const added = React.useRef(0)
  const getKey = React.useCallback((item: Row) => item.id, [])
  // Counts the stack's layout reports on the scroller, from the next frame:
  // inside one it may only schedule.
  const layouts = React.useRef(0)
  const onLayout = React.useCallback(() => {
    layouts.current += 1
    requestAnimationFrame(() => {
      if (scroller.current) scroller.current.dataset.layouts = String(layouts.current)
    })
  }, [])
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button
          onClick={() => {
            added.current += 1
            const next = added.current
            setItems((now) => [...Array.from({ length: 20 }, (_, at) => ({ id: `above-${next}-${at}`, lines: (at % 4) + 1 })), ...now])
          }}
        >
          Add 20 above
        </Button>
        <Button onClick={() => setItems((now) => [...now, { id: `below-${now.length}`, lines: 3 }])}>Add a row</Button>
        <Button onClick={() => setGrown((now) => now + 4)}>Grow the last row</Button>
      </div>
      <div ref={scroller} role="region" aria-label={label} tabIndex={0} className="h-[480px] overflow-auto rounded-xl border border-border bg-background p-3">
        <VirtualStack debug virtualize={virtualize} items={items} getKey={getKey} scrollRef={scroller} gap={12} onLayout={onLayout}>
          {(item, index) => (
            <Card
              item={index === items.length - 1 ? { ...item, lines: item.lines + grown } : item}
              action={actions?.(index) ?? false}
              trace={traces}
            />
          )}
        </VirtualStack>
        {footer && (
          <div className="mt-3 rounded-lg border border-border bg-muted p-3 font-sans nessa-text-3 text-muted-foreground">
            A card after the rows, like a live reply or an approval.
          </div>
        )}
      </div>
    </div>
  )
}

const meta = {
  title: "Layout/Virtual Stack",
  component: VirtualStack,
  tags: ["autodocs", "test"],
  parameters: {
    docs: {
      description: {
        component:
          "A stack of rows of any height inside a scroller you own, drawing only the rows near the screen. Rows are measured as they draw; rows not drawn keep their measured or estimated space. The reader's place is held when rows are added or grow above it, the end is followed while the reader stays at it, and rows under a selection or focus stay drawn. Pass virtualize={false} when every row must be in the document.",
      },
    },
  },
} satisfies Meta<typeof VirtualStack>
export default meta
type Story = StoryObj

const region = (canvasElement: HTMLElement, name: string) => within(canvasElement).getByRole("region", { name })
const drawn = (scroller: HTMLElement) => [...scroller.querySelectorAll<HTMLElement>("[data-virtual-row]")]
const followWithin = 24
const firstShown = (scroller: HTMLElement) => {
  const view = scroller.getBoundingClientRect()
  return drawn(scroller).find((element) => element.getBoundingClientRect().bottom > view.top + 40)!
}
/** The stack has laid out and shows its last row at the end: `toBeVisible` alone does not look at the scroll. */
const opened = (scroller: HTMLElement, last: string) =>
  waitFor(() => {
    expect(within(scroller).getByText(last)).toBeVisible()
    expect(scroller.scrollTop).toBeGreaterThan(0)
    expect(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop).toBeLessThan(1)
  })
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)))

/**
 * Every row whose box meets the scroller's visible area is drawn, and nothing
 * is blank but the gaps between rows: an edge of the screen can fall in one.
 */
async function expectScreenDrawn(scroller: HTMLElement, gap = 12) {
  const box = scroller.getBoundingClientRect()
  const style = getComputedStyle(scroller)
  const view = {
    top: box.top + scroller.clientTop + parseFloat(style.paddingTop),
    bottom: box.top + scroller.clientTop + scroller.clientHeight - parseFloat(style.paddingBottom),
  }
  const covered = drawn(scroller)
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.bottom + gap > view.top && box.top - gap < view.bottom)
  await expect(covered.length).toBeGreaterThan(0)
  await expect(Math.min(...covered.map((box) => box.top))).toBeLessThanOrEqual(view.top + 1)
  await expect(Math.max(...covered.map((box) => box.bottom))).toBeGreaterThanOrEqual(view.bottom - 1)
}

export const Playground: Story = {
  parameters: storyDocumentation("Five thousand rows of mixed height, opened at the end. Only the rows near the screen are in the document, and large jumps in both directions find the screen already drawn."),
  render: () => <Stack initial={rows(0, 5000)} label="Rows" />,
  play: async ({ canvasElement }) => {
    const scroller = region(canvasElement, "Rows")
    await opened(scroller, "row-4999")
    await expect(drawn(scroller).length).toBeLessThan(80)
    for (const share of [0.5, 0.02, 0.9, 0, 0.33, 1]) {
      scroller.scrollTop = share * (scroller.scrollHeight - scroller.clientHeight)
      scroller.dispatchEvent(new Event("scroll"))
      await frame()
      await expectScreenDrawn(scroller)
      await expect(drawn(scroller).length).toBeLessThan(80)
    }
  },
}

export const HeldPlace: Story = {
  parameters: storyDocumentation("Rows added above the screen leave the row the reader is looking at exactly where it was."),
  render: () => <Stack initial={rows(0, 400)} label="Held rows" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const scroller = region(canvasElement, "Held rows")
    await opened(scroller, "row-399")
    scroller.scrollTop = scroller.scrollHeight / 2
    scroller.dispatchEvent(new Event("scroll"))
    await frame()
    const watched = firstShown(scroller)
    const before = watched.getBoundingClientRect().top
    await userEvent.click(canvas.getByRole("button", { name: "Add 20 above" }))
    await frame()
    const again = scroller.querySelector<HTMLElement>(`[data-key="${watched.dataset.key}"]`)!
    await expect(Math.abs(again.getBoundingClientRect().top - before)).toBeLessThan(1)
    await expectScreenDrawn(scroller)
  },
}

export const KeepsWhatTheReaderOpened: Story = {
  parameters: storyDocumentation(
    "A trace the reader opened is still open after its row is scrolled out of the window, unmounted, and scrolled back.",
  ),
  render: () => <Stack initial={rows(0, 300)} label="Kept rows" traces />,
  play: async ({ canvasElement }) => {
    const scroller = region(canvasElement, "Kept rows")
    await opened(scroller, "row-299")
    const watched = firstShown(scroller)
    const key = watched.dataset.key!
    const line = () =>
      scroller.querySelector<HTMLElement>(`[data-key="${key}"] [data-slot="tool-trace-line"]`)
    await userEvent.click(line()!)
    await waitFor(() => expect(line()).toHaveAttribute("aria-expanded", "true"))
    // Focus leaves the row, so nothing but the kept state holds it open.
    scroller.focus()
    scroller.scrollTop = 0
    scroller.dispatchEvent(new Event("scroll"))
    await waitFor(() => expect(scroller.querySelector(`[data-key="${key}"]`)).toBeNull())
    scroller.scrollTop = scroller.scrollHeight
    scroller.dispatchEvent(new Event("scroll"))
    await waitFor(() => expect(line()).toHaveAttribute("aria-expanded", "true"))
    // A row never opened is still closed.
    const other = await waitFor(
      () => drawn(scroller).find((element) => element.dataset.key !== key) ?? Promise.reject(new Error("only the watched row is drawn")),
    )
    await expect(other.querySelector('[data-slot="tool-trace-line"]')).toHaveAttribute("aria-expanded", "false")
  },
}

const passes = () => {
  const stacks = (window as typeof window & { __nessaVirtualStack?: Record<string, { events: unknown[] }> }).__nessaVirtualStack ?? {}
  return Object.values(stacks).reduce((sum, stack) => sum + stack.events.length, 0)
}

const atRest = () =>
  waitFor(async () => {
    const before = passes()
    for (let frames = 0; frames < 6; frames += 1) await frame()
    expect(passes()).toBe(before)
  })

export const FollowsTheEnd: Story = {
  parameters: storyDocumentation("A reader at the end stays at the end while rows arrive and the last row grows, and while a row is shorter for a moment or for good or the screen gets taller, even for a moment, or what sits before the rows gets taller or shorter; one who scrolled up is left where they are."),
  render: () => <Stack initial={rows(0, 200)} label="Following rows" footer />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const scroller = region(canvasElement, "Following rows")
    const atEnd = () => scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop
    await waitFor(() => expect(atEnd()).toBeLessThan(1))
    await atRest()
    await userEvent.click(canvas.getByRole("button", { name: "Add a row" }))
    await waitFor(() => expect(within(scroller).getByText("below-200")).toBeVisible())
    await expect(atEnd()).toBeLessThan(1)
    await userEvent.click(canvas.getByRole("button", { name: "Grow the last row" }))
    await waitFor(() => expect(atEnd()).toBeLessThan(1))
    const shrunk = drawn(scroller).at(-1)!
    const settledAt = scroller.scrollTop
    const full = shrunk.offsetHeight
    shrunk.style.height = `${full - 80}px`
    await expect(scroller.scrollTop).toBe(settledAt)
    shrunk.style.height = ""
    scroller.dispatchEvent(new Event("scroll"))
    await frame()
    await frame()
    await expect(atEnd()).toBeLessThan(1)
    await expect(scroller.scrollTop).toBe(settledAt)
    shrunk.style.height = `${full - 80}px`
    await waitFor(() => expect(scroller.scrollTop).toBeLessThan(settledAt - 70))
    await expect(atEnd()).toBeLessThan(1)
    const foot = scroller.getBoundingClientRect().bottom - scroller.clientTop
    await expect(Math.abs(within(scroller).getByText(/A card after the rows/).getBoundingClientRect().bottom - foot)).toBeLessThan(40)
    shrunk.style.height = ""
    await waitFor(() => expect(scroller.scrollTop).toBe(settledAt))
    const after = within(scroller).getByText(/A card after the rows/)
    const reach = scroller.scrollHeight
    after.style.height = "10px"
    after.style.padding = "0"
    await waitFor(() => expect(scroller.scrollHeight).toBeLessThan(reach - 10))
    await expect(atEnd()).toBeLessThan(1)
    after.style.height = ""
    after.style.padding = ""
    await waitFor(() => expect(scroller.scrollTop).toBe(settledAt))
    scroller.style.height = "520px"
    await expect(scroller.scrollTop).toBeLessThan(settledAt - 30)
    await userEvent.click(canvas.getByRole("button", { name: "Grow the last row" }))
    await waitFor(() => expect(scroller.scrollTop).toBeGreaterThan(settledAt))
    await expect(atEnd()).toBeLessThan(1)
    scroller.style.height = ""
    await waitFor(() => expect(atEnd()).toBeLessThan(1))
    await atRest()
    await expect(atEnd()).toBeLessThan(1)
    const rested = scroller.scrollTop
    scroller.style.height = "490px"
    await expect(scroller.scrollTop).toBeLessThan(rested - 5)
    scroller.style.height = ""
    await userEvent.click(canvas.getByRole("button", { name: "Grow the last row" }))
    await waitFor(() => expect(scroller.scrollTop).toBeGreaterThan(rested))
    await waitFor(() => expect(atEnd()).toBeLessThan(1))
    await atRest()
    await expect(atEnd()).toBeLessThan(1)
    const stack = scroller.querySelector<HTMLElement>('[data-slot="virtual-stack"]')!
    const above = document.createElement("div")
    above.style.height = "42px"
    stack.before(above)
    scroller.scrollTop -= 2
    await userEvent.click(canvas.getByRole("button", { name: "Grow the last row" }))
    await waitFor(() => expect(atEnd()).toBeLessThan(1))
    await atRest()
    await expect(atEnd()).toBeLessThan(1)
    const lifted = scroller.scrollTop
    above.remove()
    await expect(scroller.scrollTop).toBeLessThan(lifted - 30)
    await userEvent.click(canvas.getByRole("button", { name: "Grow the last row" }))
    await waitFor(() => expect(atEnd()).toBeLessThan(1))
    await atRest()
    await expect(atEnd()).toBeLessThan(1)
    scroller.scrollTop -= 600
    scroller.dispatchEvent(new Event("scroll"))
    await frame()
    const watched = firstShown(scroller)
    const before = watched.getBoundingClientRect().top
    const reported = Number(scroller.dataset.layouts ?? 0)
    await userEvent.click(canvas.getByRole("button", { name: "Grow the last row" }))
    await frame()
    await expect(atEnd()).toBeGreaterThan(followWithin)
    // A host away from the end hears that the end moved, with no scroll.
    await waitFor(() => expect(Number(scroller.dataset.layouts ?? 0)).toBeGreaterThan(reported))
    const again = scroller.querySelector<HTMLElement>(`[data-key="${watched.dataset.key}"]`)!
    await expect(Math.abs(again.getBoundingClientRect().top - before)).toBeLessThan(1)
  },
}

export const TabReachesUndrawnRows: Story = {
  parameters: storyDocumentation("Tab from a control reaches the next row with a control, however many rows between them are not drawn: past the drawn range, between a focused row kept drawn and the rows on screen, or entering the stack from the scroller before it. Shift+Tab comes back."),
  render: () => <Stack initial={rows(0, 300)} label="Tab rows" actions={(index) => index === 0 || index === 150 || index === 298} />,
  play: async ({ canvasElement }) => {
    const scroller = region(canvasElement, "Tab rows")
    await opened(scroller, "row-299")
    const jump = async (top: number) => {
      scroller.scrollTop = top
      scroller.dispatchEvent(new Event("scroll"))
      await frame()
    }
    await jump(0)
    await waitFor(() => expect(within(scroller).getByRole("button", { name: "Open row-0" })).toBeVisible())
    within(scroller).getByRole("button", { name: "Open row-0" }).focus()
    await userEvent.tab()
    await waitFor(() => expect(within(scroller).getByRole("button", { name: "Open row-150" })).toHaveFocus())
    await frame()
    await expectScreenDrawn(scroller)
    await userEvent.tab({ shift: true })
    await waitFor(() => expect(within(scroller).getByRole("button", { name: "Open row-0" })).toHaveFocus())
    // Focus stays on row 0, kept drawn, while the screen moves to the end:
    // the rows between them are a gap Tab must not jump.
    await jump(scroller.scrollHeight)
    await waitFor(() => expect(within(scroller).getByRole("button", { name: "Open row-298" })).toBeVisible())
    await expect(within(scroller).getByRole("button", { name: "Open row-0" })).toHaveFocus()
    await userEvent.tab()
    await waitFor(() => expect(within(scroller).getByRole("button", { name: "Open row-150" })).toHaveFocus())
    // Entering from the scroller itself, which sits before every row: the
    // first control is row 0's, though only the end is drawn.
    await jump(scroller.scrollHeight)
    scroller.focus()
    await frame()
    await expect(scroller.querySelector('[data-key="row-0"]')).toBeNull()
    await userEvent.tab()
    await waitFor(() => expect(within(scroller).getByRole("button", { name: "Open row-0" })).toHaveFocus())
  },
}

export const SelectionKeepsRows: Story = {
  parameters: storyDocumentation("A selection from a row into the card after the stack keeps every row it spans drawn, wherever the reader scrolls, so copying gets all of it."),
  render: () => <Stack initial={rows(0, 200)} label="Selected rows" footer />,
  play: async ({ canvasElement }) => {
    const scroller = region(canvasElement, "Selected rows")
    await opened(scroller, "row-199")
    await atRest()
    const start = await waitFor(() => scroller.querySelector<HTMLElement>('[data-key="row-196"]') ?? Promise.reject(new Error("row-196 is not drawn yet")))
    const end = within(scroller).getByText(/A card after the rows/)
    const range = document.createRange()
    range.setStart(start, 0)
    range.setEnd(end, end.childNodes.length)
    const selection = document.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    // selectionchange arrives as its own task, after this one.
    await new Promise((resolve) => setTimeout(resolve, 50))
    await frame()
    scroller.scrollTop = 0
    scroller.dispatchEvent(new Event("scroll"))
    await waitFor(() => expect(scroller.querySelector('[data-key="row-0"]')).not.toBeNull())
    await waitFor(() => {
      for (const key of ["row-196", "row-197", "row-198", "row-199"]) expect(scroller.querySelector(`[data-key="${key}"]`)).not.toBeNull()
    })
    selection.removeAllRanges()
  },
}

export const Scaled: Story = {
  parameters: storyDocumentation("Inside a scaled ancestor (a dialog opening), rows are measured in layout pixels, so rows added above still leave the watched row where it was."),
  render: () => (
    <div style={{ transform: "scale(0.75)", transformOrigin: "top left" }}>
      <Stack initial={rows(0, 400)} label="Scaled rows" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const scroller = region(canvasElement, "Scaled rows")
    await opened(scroller, "row-399")
    scroller.scrollTop = scroller.scrollHeight / 2
    scroller.dispatchEvent(new Event("scroll"))
    await frame()
    const watched = firstShown(scroller)
    const before = watched.getBoundingClientRect().top
    await userEvent.click(canvas.getByRole("button", { name: "Add 20 above" }))
    await frame()
    const again = scroller.querySelector<HTMLElement>(`[data-key="${watched.dataset.key}"]`)!
    await expect(Math.abs(again.getBoundingClientRect().top - before)).toBeLessThan(1)
  },
}

export const AllRowsDrawn: Story = {
  parameters: storyDocumentation("With virtualize={false} every row is in the page for the browser's own find, and the end is still followed while rows arrive."),
  render: () => <Stack initial={rows(0, 60)} label="Every row" virtualize={false} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const scroller = region(canvasElement, "Every row")
    await opened(scroller, "row-59")
    await expect(drawn(scroller)).toHaveLength(60)
    await userEvent.click(canvas.getByRole("button", { name: "Add a row" }))
    await waitFor(() => expect(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop).toBeLessThan(1))
    await expect(within(scroller).getByText("below-60")).toBeVisible()
  },
}

/** Every box a ResizeObserver watches while the story runs, with the box it watches. */
const observedBoxes: { target: Element; box: ResizeObserverBoxOptions }[] = []

export const WatchesTheScrollerBorderBox: Story = {
  parameters: storyDocumentation(
    "The stack watches its scroller's border box: rows drawn inside a resize report can bring a classic scrollbar in or out, which changes the content box and is reported as a ResizeObserver loop in WebKit.",
  ),
  beforeEach: () => {
    observedBoxes.length = 0
    const observe = ResizeObserver.prototype.observe
    ResizeObserver.prototype.observe = function (target: Element, options?: ResizeObserverOptions) {
      observedBoxes.push({ target, box: options?.box ?? "content-box" })
      return observe.call(this, target, options)
    }
    return () => {
      ResizeObserver.prototype.observe = observe
    }
  },
  render: () => <Stack initial={rows(0, 200)} label="Watched rows" />,
  play: async ({ canvasElement }) => {
    const scroller = region(canvasElement, "Watched rows")
    await waitFor(() => expect(drawn(scroller).length).toBeGreaterThan(0))
    const onScroller = observedBoxes.filter((each) => each.target === scroller)
    await expect(onScroller.length).toBeGreaterThan(0)
    await expect(onScroller.map((each) => each.box)).toEqual(onScroller.map(() => "border-box"))
  },
}

const snapshot = () => {
  const stacks = (window as typeof window & { __nessaVirtualStack?: Record<string, { snapshot: () => { measured: number } }> }).__nessaVirtualStack ?? {}
  const [only] = Object.values(stacks)
  return only!.snapshot()
}

export const NarrowerRowsForgetOldSizes: Story = {
  parameters: storyDocumentation(
    "Rows narrowed with no watched box resizing (a classic scrollbar coming in narrows only the content box) drop the sizes measured at the old width, drawn or not.",
  ),
  render: () => <Stack initial={rows(0, 200)} label="Narrowed rows" />,
  play: async ({ canvasElement }) => {
    const scroller = region(canvasElement, "Narrowed rows")
    await waitFor(() => expect(drawn(scroller).length).toBeGreaterThan(0))
    // Measure rows far beyond the screen by passing them on the way up.
    for (let step = 0; step < 6; step += 1) {
      scroller.scrollTop -= 1500
      scroller.dispatchEvent(new Event("scroll"))
      await frame()
    }
    await waitFor(() => expect(snapshot().measured).toBeGreaterThan(drawn(scroller).length + 20))
    // The content box narrows; the border box the stack watches stays.
    const outer = scroller.getBoundingClientRect().width
    scroller.style.paddingRight = "160px"
    await frame()
    await expect(scroller.getBoundingClientRect().width).toBe(outer)
    await waitFor(() => expect(snapshot().measured).toBeLessThanOrEqual(drawn(scroller).length))
  },
}

const loopErrors: string[] = []

export const ResizingReportsNoLoop: Story = {
  parameters: storyDocumentation(
    "A pane resized while the rows are read: rows reflow at each width, and the stack redraws for the new sizes without the browser reporting a ResizeObserver loop.",
  ),
  beforeEach: () => {
    loopErrors.length = 0
    const listen = (event: ErrorEvent) => {
      if (String(event.message).includes("ResizeObserver")) loopErrors.push(event.message)
    }
    window.addEventListener("error", listen)
    return () => window.removeEventListener("error", listen)
  },
  render: () => (
    <div data-testid="pane" style={{ width: 640 }}>
      <Stack initial={rows(0, 200)} label="Resized rows" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const scroller = region(canvasElement, "Resized rows")
    const pane = within(canvasElement).getByTestId("pane")
    await opened(scroller, "row-199")
    scroller.scrollTop -= 2000
    scroller.dispatchEvent(new Event("scroll"))
    await frame()
    for (const width of [600, 520, 440, 360, 300, 420, 560, 640, 280, 640]) {
      pane.style.width = `${width}px`
      await frame()
      await frame()
    }
    await frame()
    await expectScreenDrawn(scroller)
    await expect(loopErrors).toEqual([])
  },
}

type Place = { id: string; turn: number; kind: "stand-in" | "said" | "reply" }

function ReadWhereShown({ turns, label }: { turns: number; label: string }) {
  const scroller = React.useRef<HTMLDivElement>(null)
  const [read, setRead] = React.useState<ReadonlySet<number>>(() => new Set([turns - 2, turns - 1]))
  const asked = React.useRef(new Set<number>())
  const items = React.useMemo(() => {
    const list: Place[] = []
    for (let turn = 0; turn < turns; turn += 1)
      if (read.has(turn))
        list.push({ id: `said-${turn}`, turn, kind: "said" }, { id: `reply-${turn}`, turn, kind: "reply" })
      else list.push({ id: `wait-${turn}`, turn, kind: "stand-in" })
    return list
  }, [read, turns])
  const getKey = React.useCallback((item: Place) => item.id, [])
  const getGroup = React.useCallback((item: Place) => String(item.turn), [])
  const want = React.useCallback((turn: number) => {
    if (asked.current.has(turn)) return
    asked.current.add(turn)
    setTimeout(() => {
      setRead((now) => {
        const next = new Set(now)
        for (let each = turn; each > turn - 4 && each >= 0; each -= 1) next.add(each)
        return next
      })
    }, 40)
  }, [])
  return (
    <div ref={scroller} role="region" aria-label={label} tabIndex={0} className="h-[480px] overflow-auto rounded-xl border border-border bg-background p-3">
      <VirtualStack debug items={items} getKey={getKey} getGroup={getGroup} scrollRef={scroller} gap={12} estimate={200}>
        {(item) => (item.kind === "stand-in" ? <Waiting turn={item.turn} want={want} /> : <Card item={{ id: item.id, lines: item.kind === "said" ? 1 : lineCounts[item.turn % lineCounts.length]! }} />)}
      </VirtualStack>
    </div>
  )
}

function Waiting({ turn, want }: { turn: number; want: (turn: number) => void }) {
  React.useEffect(() => want(turn), [turn, want])
  return <div className="h-[200px] rounded-lg bg-muted" aria-hidden />
}

export const StandInsHoldThePlace: Story = {
  parameters: storyDocumentation(
    "Turns not read yet stand in at a guessed height and are read where the reader is. As each read replaces stand-ins, the turn on screen starts where its stand-in did, and the whole chat's height is there from the start.",
  ),
  render: () => <ReadWhereShown turns={600} label="Turns read where shown" />,
  play: async ({ canvasElement }) => {
    const scroller = region(canvasElement, "Turns read where shown")
    await waitFor(() => expect(scroller.scrollHeight).toBeGreaterThan(100_000))
    scroller.scrollTop = scroller.scrollHeight / 2
    scroller.dispatchEvent(new Event("scroll"))
    const edge = scroller.getBoundingClientRect().top + scroller.clientTop
    const onScreen = () =>
      drawn(scroller).find((element) => {
        const top = element.getBoundingClientRect().top
        return top >= edge - 0.5 && top < edge + scroller.clientHeight
      })
    await waitFor(() => {
      if (scroller.scrollTop > scroller.scrollHeight * 0.75) {
        scroller.scrollTop = scroller.scrollHeight / 2
        scroller.dispatchEvent(new Event("scroll"))
      }
      expect(scroller.scrollTop).toBeLessThan(scroller.scrollHeight * 0.75)
      expect(onScreen()).toBeDefined()
    })
    const watched = onScreen()!
    const [kind, turn] = watched.dataset.key!.split("-")
    const target = kind === "wait" ? `said-${turn}` : watched.dataset.key!
    const before = watched.getBoundingClientRect().top
    await waitFor(() => expect(scroller.querySelector(`[data-key="${target}"]`)).not.toBeNull())
    await frame()
    const now = scroller.querySelector<HTMLElement>(`[data-key="${target}"]`)!
    await expect(Math.abs(now.getBoundingClientRect().top - before)).toBeLessThan(1)
    await expectScreenDrawn(scroller)
    scroller.scrollTop = 0
    scroller.dispatchEvent(new Event("scroll"))
    await waitFor(() => expect(scroller.querySelector('[data-key="said-0"]')).not.toBeNull())
    await waitFor(() => expect(scroller.scrollTop).toBe(0))
  },
}

const updateLoops: string[] = []

export const SubpixelJitterSettles: Story = {
  parameters: storyDocumentation(
    "Far down a long chat, a row's measured height can differ by a fraction of a pixel from one read to the next as the rows above move. The stack settles anyway: a change smaller than half a pixel is not a new size.",
  ),
  beforeEach: () => {
    updateLoops.length = 0
    const read = HTMLElement.prototype.getBoundingClientRect
    let flip = false
    HTMLElement.prototype.getBoundingClientRect = function () {
      const box = read.call(this)
      if (this.dataset.virtualRow === undefined || !this.closest("[aria-label='Jittering rows']")) return box
      flip = !flip
      return new DOMRect(box.x, box.y, box.width, box.height + (flip ? 1 / 512 : 0))
    }
    const error = console.error
    console.error = (...args: unknown[]) => {
      if (args.some((arg) => String(arg).includes("Maximum update depth"))) updateLoops.push(String(args[0]))
      error(...args)
    }
    const listen = (event: ErrorEvent) => {
      if (String(event.message).includes("Maximum update depth")) updateLoops.push(event.message)
    }
    window.addEventListener("error", listen)
    return () => {
      HTMLElement.prototype.getBoundingClientRect = read
      console.error = error
      window.removeEventListener("error", listen)
    }
  },
  render: () => <Stack initial={rows(0, 200)} label="Jittering rows" />,
  play: async ({ canvasElement }) => {
    const scroller = region(canvasElement, "Jittering rows")
    await opened(scroller, "row-199")
    scroller.scrollTop -= 1200
    scroller.dispatchEvent(new Event("scroll"))
    await frame()
    await frame()
    await expectScreenDrawn(scroller)
    await expect(updateLoops).toEqual([])
  },
}

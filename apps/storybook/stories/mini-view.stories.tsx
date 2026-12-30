import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { Bell, Pause, Play, X } from "lucide-react"
import { expect, fireEvent, userEvent, within } from "storybook/test"
import {
  ActivityRings,
  Choices,
  MiniView,
  MiniViewAction,
  MiniViewNote,
  MiniViewTile,
  Slider,
  Stat,
} from "@nessalabs/ui"

import { paintedColor, paintedToken } from "./story-colors"
import { storyDocumentation } from "./story-documentation"

const meta = {
  title: "Agents/Mini View",
  component: MiniView,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A small view an agent shows a person in the middle of a conversation: a timer, a time to pick, a bill to split. `MiniView` is the surface, a rounded `card` or a one-line `bar`; fill it with the kit's own parts (`Stat`, `Choices`, `Slider`, `ActivityRings`, `Meter`) and `MiniViewAction`, a button sized for a card a person taps. `tone` colours the figures and sliders inside; actions and tiles take their own, so one view shows one colour where it means it. A tone names a colour, not a meaning. When what it shows is over, replace the view with a `MiniViewNote`, a small card with a `MiniViewTile`, what happened, one short detail and at most one action. Neither is a live region: the host says what changed.",
      },
    },
  },
  args: { label: "Timer", tone: "orange" },
  argTypes: {
    tone: {
      control: "select",
      options: ["neutral", "orange", "green", "blue", "red"],
    },
    shape: { control: "inline-radio", options: ["card", "bar"] },
  },
  decorators: [
    (Story) => (
      <div className="w-98 max-w-full">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MiniView>

export default meta
type Story = StoryObj<typeof meta>

function TimerView({ time = "19:42", label = "Timer" }: { time?: string; label?: string }) {
  const [state, setState] = React.useState<"running" | "paused" | "gone">("running")
  const pause = React.useRef<HTMLButtonElement>(null)
  const undo = React.useRef<HTMLButtonElement>(null)
  const gone = state === "gone"
  const wasGone = React.useRef(gone)
  React.useLayoutEffect(() => {
    if (wasGone.current === gone) return
    wasGone.current = gone
    ;(gone ? undo : pause).current?.focus()
  }, [gone])
  if (gone)
    return (
      <MiniViewNote
        leading={
          <MiniViewTile>
            <X />
          </MiniViewTile>
        }
        title="Timer cancelled"
        detail={`${time} left`}
        action={
          <MiniViewAction ref={undo} size="small" onClick={() => setState("running")}>
            Undo
          </MiniViewAction>
        }
      />
    )
  const running = state === "running"
  return (
    <MiniView label={label} shape="bar" tone="orange">
      <MiniViewAction
        ref={pause}
        size="round"
        tone="orange"
        label={running ? "Pause" : "Resume"}
        onClick={() => setState(running ? "paused" : "running")}
      >
        {running ? <Pause className="size-5.5 fill-current" /> : <Play className="size-5.5 fill-current" />}
      </MiniViewAction>
      <MiniViewAction size="round" label="Cancel the timer" onClick={() => setState("gone")}>
        <X />
      </MiniViewAction>
      <Stat size="lg" captionSide="start" caption="Timer" value={time} />
    </MiniView>
  )
}

export const Playground: Story = {
  parameters: storyDocumentation(
    "A timer in a bar. Pause turns into Resume, and Cancel leaves a small card with Undo. The play test proves the view is named, the figure takes the tone, both controls are 52px and named, that cancelling leaves the note and Undo brings the view back, and that focus follows to the action that is there.",
  ),
  render: () => <TimerView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const view = canvas.getByRole("region", { name: "Timer" })
    const figure = view.querySelector<HTMLElement>("[data-slot=stat-value]")!
    await expect(paintedColor(getComputedStyle(figure).color)).toEqual(paintedToken("--nessa-view-orange"))
    const pause = canvas.getByRole("button", { name: "Pause" })
    await expect(Math.round(pause.getBoundingClientRect().height)).toBeGreaterThanOrEqual(52)
    await userEvent.click(pause)
    await expect(canvas.getByRole("button", { name: "Resume" })).toHaveFocus()
    await userEvent.click(canvas.getByRole("button", { name: "Cancel the timer" }))
    await expect(canvas.queryByRole("region")).toBeNull()
    await expect(canvas.getByText("Timer cancelled")).toBeVisible()
    await expect(canvas.getByRole("button", { name: "Undo" })).toHaveFocus()
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }))
    await expect(canvas.getByRole("region", { name: "Timer" })).toBeVisible()
    await expect(canvas.getByRole("button", { name: "Pause" })).toHaveFocus()
  },
}

export const Hours: Story = {
  parameters: storyDocumentation(
    "A timer of many hours. The play test proves the caption is whole and the figure stays inside the bar, at 320px and at the largest scale too, under the caption or on its own line where one line cannot hold them.",
  ),
  render: () => (
    <div className="flex flex-col gap-3">
      <TimerView label="Bread timer" time="1:19:42" />
      <TimerView label="Stock timer" time="12:19:42" />
      <div className="flex w-80 flex-col gap-3">
        <TimerView label="Narrow" />
        <TimerView label="Narrow, hours" time="12:19:42" />
      </div>
      <div className="flex w-[320px] flex-col gap-3" data-nessa-scale="125">
        <TimerView label="Large" />
        <TimerView label="Large, hours" time="12:19:42" />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const view of within(canvasElement).getAllByRole("region")) {
      const figure = view.querySelector<HTMLElement>("[data-slot=stat-value]")!
      const caption = view.querySelector<HTMLElement>("[data-slot=stat-caption]")!
      await expect(caption.scrollWidth).toBeLessThanOrEqual(caption.clientWidth)
      await expect(figure.getBoundingClientRect().right).toBeLessThan(view.getBoundingClientRect().right)
    }
  },
}

const slots = [
  { value: "wed-10", label: "Wed 10:00" },
  { value: "wed-14", label: "Wed 2:30" },
  { value: "thu-9", label: "Thu 9:00" },
]

function PickView() {
  const [slot, setSlot] = React.useState("wed-14")
  return (
    <MiniView label="30 minutes with Sam" tone="blue">
      <Choices className="grid-cols-1" aria-label="Time" options={slots} value={slot} onValueChange={setSlot} />
      <MiniViewAction emphasis="main" className="self-end">
        Send invite
      </MiniViewAction>
    </MiniView>
  )
}

export const PickATime: Story = {
  parameters: storyDocumentation(
    "The kit's `Choices` in a view, with the one action the view is for. The play test proves a choice moves and the main action is 44px tall.",
  ),
  render: () => <PickView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole("radio", { name: "Thu 9:00" }))
    await expect(canvas.getByRole("radio", { name: "Thu 9:00" })).toBeChecked()
    await expect(
      Math.round(canvas.getByRole("button", { name: "Send invite" }).getBoundingClientRect().height),
    ).toBeGreaterThanOrEqual(44)
  },
}

function SplitView() {
  const [tip, setTip] = React.useState(18)
  const each = ((148.6 * (1 + tip / 100)) / 4).toFixed(2)
  return (
    <MiniView label="Split the bill" tone="green">
      <Stat
        size="lg"
        caption="Each pays"
        value={`$${each}`}
        className="[--nessa-stat-caption-ink:var(--muted-foreground)] [--nessa-stat-ink:var(--foreground)]"
      />
      <div className="flex flex-col">
        <div className="flex justify-between nessa-text-4 tabular-nums">
          <span className="font-semibold">Tip {tip}%</span>
          <span className="text-muted-foreground">Bill $148.60, 4 people</span>
        </div>
        <Slider aria-label="Tip" min={0} max={30} value={tip} valueText={`${tip} percent`} onValueChange={setTip} />
      </div>
    </MiniView>
  )
}

export const SplitTheBill: Story = {
  parameters: storyDocumentation(
    "The tone sits on the slider alone, because the view sets its figure back to the foreground. The play test proves moving the tip changes what each person pays and that the slider takes the tone.",
  ),
  render: () => <SplitView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText("$43.84")).toBeVisible()
    await fireEvent.change(canvas.getByRole("slider", { name: "Tip" }), { target: { value: "0" } })
    await expect(canvas.getByText("$37.15")).toBeVisible()
    const fill = canvasElement.querySelector<HTMLElement>("[data-slot=slider-fill]")!
    await expect(paintedColor(getComputedStyle(fill).backgroundColor)).toEqual(paintedToken("--nessa-view-green"))
  },
}

export const Checks: Story = {
  parameters: storyDocumentation(
    "A ring beside a title: `ActivityRings` with one ring in the view's green, named for assistive technology by the rings themselves.",
  ),
  render: () => (
    <MiniView label="Checks" tone="green">
      <div className="flex items-center gap-4.5">
        <ActivityRings
          className="size-24 shrink-0"
          aria-label="9 of 14 checks passed"
          rings={[{ id: "checks", label: "Checks", value: 9, goal: 14, color: "var(--nessa-view-green)" }]}
        />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="nessa-text-6 font-semibold text-balance">Put the composer on one line</span>
          <span className="nessa-text-4 text-muted-foreground">9 of 14 checks passed</span>
        </div>
      </div>
    </MiniView>
  ),
}

const longTitle = "Reservationsbestätigungsbenachrichtigung sent to everyone on the list"

export const Finished: Story = {
  parameters: storyDocumentation(
    "Finished views, one per tone, and one with long text in a narrow column. The play test proves a long title wraps, a long detail truncates, and the action keeps its size inside the card.",
  ),
  render: () => (
    <div className="flex flex-col gap-3">
      <MiniViewNote
        leading={<MiniViewTile tone="orange"><Bell /></MiniViewTile>}
        title="Time’s up"
        detail="20 minutes"
        action={<MiniViewAction size="small">5 more min</MiniViewAction>}
      />
      {(["green", "blue", "red"] as const).map((tone) => (
        <MiniViewNote
          key={tone}
          leading={<MiniViewTile tone={tone}><Bell /></MiniViewTile>}
          title={`A ${tone} tile`}
          action={<MiniViewAction size="small" tone={tone}>Open</MiniViewAction>}
        />
      ))}
      <div className="w-72">
        <MiniViewNote
          data-testid="long"
          leading={<MiniViewTile><Bell /></MiniViewTile>}
          title={longTitle}
          detail="Everyone who said yes before Friday at noon"
          action={<MiniViewAction size="small">Undo</MiniViewAction>}
        />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const note = within(canvasElement).getByTestId("long")
    const title = within(note).getByText(longTitle)
    const detail = note.querySelector<HTMLElement>("[data-slot=mini-view-note-detail]")!
    await expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth)
    await expect(detail.scrollWidth).toBeGreaterThan(detail.clientWidth)
    const action = within(note).getByRole("button", { name: "Undo" }).getBoundingClientRect()
    await expect(action.right).toBeLessThanOrEqual(note.getBoundingClientRect().right)
    await expect(action.height).toBeGreaterThanOrEqual(36)
  },
}

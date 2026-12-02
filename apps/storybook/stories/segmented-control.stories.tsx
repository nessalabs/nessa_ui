import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, userEvent, waitFor, within } from "storybook/test"
import {
  Button,
  SegmentedControl,
  SegmentedControlOption,
} from "@nessalabs/ui"

import { finishStoryTransitions } from "./finish-story-transitions"
import {
  announceFontLoaded,
  settleMeasurements,
} from "./size-observer-harness"
import { storyDocumentation } from "./story-documentation"
import { waitForSettled } from "./finish-story-transitions"

const meta = {
  title: "Primitives/SegmentedControl",
  component: SegmentedControl,
  tags: ["autodocs", "test"],
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "A compact single-choice switcher: a quiet tinted track of pressed/unpressed buttons with the chosen one raised on it, the pattern Nessa's toolbars use for view and scale toggles (the GanttChart toolbar composes it for Day/Week/Month). One option is always selected, choosing another moves the pressed state and fires onValueChange, and the group takes an aria-label naming the choice it controls. The bare variant drops the strip, and the glass variant sets the options on a translucent track whose selection rides a sliding lens.",
      },
    },
  },
} satisfies Meta<typeof SegmentedControl>

export default meta
type Story = StoryObj<typeof meta>

export const ViewSwitcher: Story = {
  parameters: storyDocumentation(
    "An uncontrolled switcher in its natural habitat: three view options with a default. The play test selects another option and proves the pressed state moved by aria-pressed and by computed background — the selected option is raised on the popover surface while the rest stay transparent, and the track draws no border.",
  ),
  render: () => (
    <SegmentedControl aria-label="Calendar view" defaultValue="week">
      <SegmentedControlOption value="day">Day</SegmentedControlOption>
      <SegmentedControlOption value="week">Week</SegmentedControlOption>
      <SegmentedControlOption value="month">Month</SegmentedControlOption>
    </SegmentedControl>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const group = canvas.getByRole("group", { name: "Calendar view" })
    await expect(getComputedStyle(group).borderTopWidth).toBe("0px")
    await expect(getComputedStyle(group).backgroundColor).not.toBe("rgba(0, 0, 0, 0)")
    const week = canvas.getByRole("button", { name: "Week" })
    const month = canvas.getByRole("button", { name: "Month" })
    await expect(week).toHaveAttribute("aria-pressed", "true")
    await expect(month).toHaveAttribute("aria-pressed", "false")
    await userEvent.click(month)
    await expect(month).toHaveAttribute("aria-pressed", "true")
    await expect(week).toHaveAttribute("aria-pressed", "false")
    await waitFor(async () => {
      const popover = getComputedStyle(canvasElement.ownerDocument.body)
        .getPropertyValue("--popover")
        .trim()
      await expect(popover).not.toBe("")
      const pressed = getComputedStyle(month).backgroundColor
      const idle = getComputedStyle(week).backgroundColor
      await expect(pressed).not.toBe("rgba(0, 0, 0, 0)")
      await expect(idle).toBe("rgba(0, 0, 0, 0)")
    })
  },
}

function ControlledDemo() {
  const [value, setValue] = React.useState("compact")
  return (
    <div className="flex flex-col items-center gap-3">
      <SegmentedControl
        aria-label="Density"
        value={value}
        onValueChange={setValue}
      >
        <SegmentedControlOption value="compact">Compact</SegmentedControlOption>
        <SegmentedControlOption value="comfortable">
          Comfortable
        </SegmentedControlOption>
      </SegmentedControl>
      <p className="text-xs text-muted-foreground">
        Density: <span data-testid="density-value">{value}</span>
      </p>
    </div>
  )
}

export const Controlled: Story = {
  parameters: storyDocumentation(
    "A controlled switcher whose host owns the value and mirrors it below. The play test clicks through both options and asserts the mirrored value tracks the selection.",
  ),
  render: () => <ControlledDemo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      canvas.getByRole("button", { name: "Comfortable" }),
    )
    await expect(canvas.getByTestId("density-value")).toHaveTextContent(
      "comfortable",
    )
    await userEvent.click(canvas.getByRole("button", { name: "Compact" }))
    await expect(canvas.getByTestId("density-value")).toHaveTextContent(
      "compact",
    )
  },
}

export const Bare: Story = {
  parameters: storyDocumentation(
    "The `bare` shell: the same options with no strip around them, for a row already framed by its container — the range tabs inside a chart's control bar are the case it was added for. Selection reads from the pressed option alone, so the control still tells a person what is chosen without a border to sit in.",
  ),
  render: () => (
    <SegmentedControl
      variant="bare"
      aria-label="Chart range"
      defaultValue="1M"
    >
      {["1D", "1W", "1M", "1Y"].map((range) => (
        <SegmentedControlOption key={range} value={range} className="px-2.5">
          {range}
        </SegmentedControlOption>
      ))}
    </SegmentedControl>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const group = canvas.getByRole("group", { name: "Chart range" })
    // No strip: the shell contributes no border of its own.
    await expect(getComputedStyle(group).borderTopWidth).toBe("0px")
    await expect(
      canvas.getByRole("button", { name: "1M" }),
    ).toHaveAttribute("aria-pressed", "true")
    await userEvent.click(canvas.getByRole("button", { name: "1Y" }))
    await expect(
      canvas.getByRole("button", { name: "1Y" }),
    ).toHaveAttribute("aria-pressed", "true")
  },
}

/** The lens and the option it should be carrying, read from the rendered strip. */
function lensAndPressed(
  canvasElement: HTMLElement,
  name: string,
  role: "group" | "radiogroup" = "group",
) {
  const group = within(canvasElement).getByRole(role, { name })
  const lens = group.querySelector<HTMLElement>(
    '[data-slot="segmented-control-lens"]',
  )
  const pressed = group.querySelector<HTMLElement>("[data-selected]")
  return { group, lens, pressed }
}

/**
 * Asserts the lens covers the pressed option exactly. Both are measured in
 * the same engine, so this holds however the fonts lay out.
 */
async function expectLensOnPressed(
  canvasElement: HTMLElement,
  name: string,
  role: "group" | "radiogroup" = "group",
) {
  const { lens, pressed } = lensAndPressed(canvasElement, name, role)
  await expect(lens).not.toBeNull()
  await expect(pressed).not.toBeNull()
  const lensBox = lens!.getBoundingClientRect()
  const pressedBox = pressed!.getBoundingClientRect()
  await expect(Math.abs(lensBox.left - pressedBox.left)).toBeLessThan(0.5)
  await expect(Math.abs(lensBox.width - pressedBox.width)).toBeLessThan(0.5)
  await expect(Math.abs(lensBox.top - pressedBox.top)).toBeLessThan(0.5)
  await expect(Math.abs(lensBox.height - pressedBox.height)).toBeLessThan(0.5)
}

/** Whether the story is running under the reduced-motion preference. */
function prefersReducedMotion(canvasElement: HTMLElement) {
  return canvasElement.ownerDocument.defaultView!.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches
}

export const Glass: Story = {
  // The glide is a CSS transition the engine runs, and the reduced-motion
  // project is where it must not.
  tags: ["cross-engine", "reduced-motion"],
  parameters: storyDocumentation(
    "The `glass` variant: the options sit on a translucent track and the selection rides a lens that glides to whichever option is chosen — lifted from the track by the page's own background in light, by a brighter tint in dark, with a hairline rim and a faint specular top edge. Hovering an unchosen option gives it a quiet tint. The API and keyboard are the other variants': each option is a tab stop chosen with Enter or Space. The play test proves the lens covers the pressed option on first paint with nothing animating, glides on a click over the slow motion token (and lands, with nothing left running), and follows keyboard selection; under reduced motion it proves the lens is already on the new option the moment it is chosen, with no transition at all.",
  ),
  args: { debug: true },
  render: (args) => (
    <SegmentedControl
      {...args}
      variant="glass"
      aria-label="Run view"
      defaultValue="summary"
    >
      <SegmentedControlOption value="summary">Summary</SegmentedControlOption>
      <SegmentedControlOption value="timeline">Timeline</SegmentedControlOption>
      <SegmentedControlOption value="files">Files</SegmentedControlOption>
    </SegmentedControl>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const name = "Run view"
    const reduced = prefersReducedMotion(canvasElement)
    const { group, lens } = lensAndPressed(canvasElement, name)
    await expect(group).toHaveAttribute("data-variant", "glass")
    await expect(group).toHaveAttribute("data-lens", "placed")
    // First paint: placed, not glided into place, and the pressed option's
    // pending fill handed over without a fade laid over the lens. The
    // configuration is asserted rather than live animations, which a slow
    // run could see only after a short fade had already ended.
    await expect(lens).not.toHaveAttribute("data-animate")
    await expect(getComputedStyle(lens!).transitionProperty).toBe("none")
    await expect(
      getComputedStyle(group.querySelector("[data-selected]")!)
        .transitionProperty,
    ).not.toContain("background")
    // A web font landing after first paint widens the options, and the lens
    // follows them on the resize that causes (placed, not glided). Wait for
    // the fonts, then for the lens to cover the option — the end state — so a
    // slow engine that has not yet delivered that resize is not a failure.
    await canvasElement.ownerDocument.fonts.ready
    await waitFor(() => expectLensOnPressed(canvasElement, name))
    await expect(lens).not.toHaveAttribute("data-animate")

    const timeline = canvas.getByRole("button", { name: "Timeline" })
    await userEvent.click(timeline)
    await expect(timeline).toHaveAttribute("aria-pressed", "true")
    if (reduced) {
      // No glide at all: the lens is already where it belongs.
      await expect(getComputedStyle(lens!).transitionProperty).toBe("none")
      await expectLensOnPressed(canvasElement, name)
    } else {
      // The glide is configured on the lens for as long as it is animating
      // between options, so this reads the same however far it has got: it
      // transitions its transform, over the slow motion token.
      await expect(lens).toHaveAttribute("data-animate")
      const style = getComputedStyle(lens!)
      await expect(style.transitionProperty).toContain("transform")
      const token = Number.parseFloat(
        style.getPropertyValue("--nessa-motion-duration-slow"),
      )
      await expect(Number.parseFloat(style.transitionDuration) * 1000).toBe(
        token,
      )
      await waitFor(async () => {
        finishStoryTransitions(canvasElement)
        await expectLensOnPressed(canvasElement, name)
      })
    }

    // Keyboard: every option is a tab stop, Enter and Space choose.
    await userEvent.tab()
    const files = canvas.getByRole("button", { name: "Files" })
    await expect(files).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await expect(files).toHaveAttribute("aria-pressed", "true")
    await waitFor(async () => {
      finishStoryTransitions(canvasElement)
      await expectLensOnPressed(canvasElement, name)
    })
    await userEvent.tab({ shift: true })
    await userEvent.tab({ shift: true })
    const summary = canvas.getByRole("button", { name: "Summary" })
    await expect(summary).toHaveFocus()
    await userEvent.keyboard(" ")
    await expect(summary).toHaveAttribute("aria-pressed", "true")
    await expect(timeline).toHaveAttribute("aria-pressed", "false")
    await waitFor(async () => {
      finishStoryTransitions(canvasElement)
      await expectLensOnPressed(canvasElement, name)
    })
    // A web font finishing its load re-measures the lens: WebKit does not
    // report the options' new widths to a ResizeObserver, so the font set's
    // own event is what catches it.
    const traces = () =>
      Object.values(
        (
          window as unknown as {
            __nessaSegmentedControl?: Record<
              string,
              { events: { ev: string; cause?: string }[] }
            >
          }
        ).__nessaSegmentedControl ?? {},
      ).flatMap((trace) => trace.events)
    // Measurements already scheduled run first, so the one counted here is
    // the font event's own rather than one it was folded into.
    await settleMeasurements(canvasElement)
    const before = traces().filter((event) => event.cause === "fonts").length
    announceFontLoaded(canvasElement)
    await waitFor(() =>
      expect(
        traces().filter((event) => event.cause === "fonts").length,
      ).toBeGreaterThan(before),
    )
    await expectLensOnPressed(canvasElement, name)
    finishStoryTransitions(canvasElement)
  },
}

function GlassGeometryDemo() {
  const [wide, setWide] = React.useState(false)
  const [renamed, setRenamed] = React.useState(false)
  const [extra, setExtra] = React.useState(false)
  return (
    <div className="flex flex-col items-center gap-3">
      <div className={wide ? "w-96" : "w-72"} data-testid="glass-frame">
        <SegmentedControl
          debug
          variant="glass"
          aria-label="Range"
          defaultValue="week"
          className="w-full"
        >
          {extra ? (
            <SegmentedControlOption value="hour" className="flex-1">
              Hour
            </SegmentedControlOption>
          ) : null}
          <SegmentedControlOption value="day" className="flex-1">
            Day
          </SegmentedControlOption>
          <SegmentedControlOption value="week" className="flex-1">
            {renamed ? "This working week" : "Week"}
          </SegmentedControlOption>
          <SegmentedControlOption value="month" className="flex-1">
            Month
          </SegmentedControlOption>
        </SegmentedControl>
      </div>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setWide((value) => !value)}
        >
          {wide ? "Narrow" : "Widen"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setRenamed((value) => !value)}
        >
          {renamed ? "Shorten label" : "Lengthen label"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setExtra((value) => !value)}
        >
          {extra ? "Remove option" : "Add option"}
        </Button>
      </div>
    </div>
  )
}

export const GlassFollowsItsOptions: Story = {
  parameters: storyDocumentation(
    "The lens is measured from the chosen option, not assumed from the option count, so it keeps its place when the geometry under it changes: the track resizing, the chosen label growing, or an option arriving ahead of it. Those moves land at once rather than gliding — a lens chasing a resizing track reads as lag — even straight after a glide. Stories enable the `debug` trace, so `window.__nessaSegmentedControl` records each placement, its cause and outcome, and the lens's transitions. The play test glides to another option first, then widens the track, lengthens the chosen label, and adds an option before it, asserting after each that the lens still covers the chosen option exactly, that it stopped being animated, and that no transition carried it there.",
  ),
  render: () => <GlassGeometryDemo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const name = "Range"
    const lensOf = () =>
      lensAndPressed(canvasElement, name).lens as HTMLElement
    /** Lands the geometry change at once: no glide flag, no transition. */
    const expectLanded = async () => {
      await expectLensOnPressed(canvasElement, name)
      await expect(lensOf()).not.toHaveAttribute("data-animate")
      await expect(lensOf().getAnimations()).toHaveLength(0)
    }
    /** Chooses an option and lets its glide finish. */
    const choose = async (option: string) => {
      await userEvent.click(canvas.getByRole("button", { name: option }))
      await waitFor(async () => {
        finishStoryTransitions(canvasElement)
        await expectLensOnPressed(canvasElement, name)
      })
    }
    await expectLensOnPressed(canvasElement, name)

    await choose("Month")
    const startWidth = lensOf().getBoundingClientRect().width
    await userEvent.click(canvas.getByRole("button", { name: "Widen" }))
    await waitFor(async () => {
      await expect(lensOf().getBoundingClientRect().width).toBeGreaterThan(
        startWidth,
      )
    })
    await expectLanded()

    await choose("Week")
    await userEvent.click(
      canvas.getByRole("button", { name: "Lengthen label" }),
    )
    await expect(
      canvas.getByRole("button", { name: "This working week" }),
    ).toHaveAttribute("aria-pressed", "true")
    await waitFor(expectLanded)

    const before = lensOf().getBoundingClientRect().left
    await userEvent.click(canvas.getByRole("button", { name: "Add option" }))
    await waitForSettled(canvasElement, () =>
      expect(canvas.getByRole("button", { name: "Hour" })).toBeVisible(),
    )
    await waitFor(async () => {
      await expect(lensOf().getBoundingClientRect().left).not.toBeCloseTo(
        before,
        0,
      )
    })
    await expectLanded()
    finishStoryTransitions(canvasElement)
  },
}

const zones = [
  "Pacific",
  "Mountain",
  "Central",
  "Eastern",
  "Atlantic",
  "Greenwich",
  "Central European",
]

export const GlassOverflow: Story = {
  parameters: storyDocumentation(
    "The overflow case: more options than the space they sit in. A glass track keeps its options on one line at their natural width — it never squeezes or wraps them — so the host gives it a scrolling container, as here. The lens belongs to the track and scrolls with it. The play test chooses the last option, scrolls it into view, and asserts the track overflowed its frame rather than wrapping and that the lens still covers the chosen option.",
  ),
  render: () => (
    <div className="w-64 overflow-x-auto" data-testid="scroller">
      <SegmentedControl
        debug
        variant="glass"
        aria-label="Time zone"
        defaultValue="Pacific"
      >
        {zones.map((zone) => (
          <SegmentedControlOption key={zone} value={zone}>
            {zone}
          </SegmentedControlOption>
        ))}
      </SegmentedControl>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const name = "Time zone"
    const scroller = canvas.getByTestId("scroller")
    const { group } = lensAndPressed(canvasElement, name)
    await expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth)
    const tops = Array.from(
      group.querySelectorAll('[data-slot="segmented-control-option"]'),
      (option) => option.getBoundingClientRect().top,
    )
    for (const top of tops) await expect(Math.abs(top - tops[0])).toBeLessThan(1)

    const last = canvas.getByRole("button", { name: "Central European" })
    await userEvent.click(last)
    last.scrollIntoView({ block: "nearest", inline: "nearest" })
    await expect(scroller.scrollLeft).toBeGreaterThan(0)
    await waitFor(async () => {
      finishStoryTransitions(canvasElement)
      await expectLensOnPressed(canvasElement, name)
    })
    finishStoryTransitions(canvasElement)
  },
}

function GlassDirectionDemo() {
  const [dir, setDir] = React.useState<"ltr" | "rtl">("ltr")
  return (
    <div className="flex flex-col items-center gap-3">
      <SegmentedControl
        debug
        dir={dir}
        variant="glass"
        aria-label="Layout"
        defaultValue="list"
      >
        <SegmentedControlOption value="list">List</SegmentedControlOption>
        <SegmentedControlOption value="board">Board</SegmentedControlOption>
        <SegmentedControlOption value="calendar">Calendar</SegmentedControlOption>
      </SegmentedControl>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setDir((value) => (value === "ltr" ? "rtl" : "ltr"))}
      >
        {dir === "ltr" ? "Right to left" : "Left to right"}
      </Button>
    </div>
  )
}

export const GlassDirection: Story = {
  parameters: storyDocumentation(
    "Flipping the control's `dir` mirrors its options without changing any size, so no resize is observed; the lens is re-measured when the direction changes and lands on the chosen option at once. The play test flips the direction both ways and asserts after each flip that the lens covers the chosen option, was moved exactly once (read from the `debug` trace), and did not glide there.",
  ),
  render: () => <GlassDirectionDemo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const name = "Layout"
    const lensOf = () =>
      lensAndPressed(canvasElement, name).lens as HTMLElement
    await expectLensOnPressed(canvasElement, name)
    const before = lensOf().getBoundingClientRect().left
    const trace = () =>
      (
        Object.values(
          (
            canvasElement.ownerDocument.defaultView as unknown as {
              __nessaSegmentedControl: Record<
                string,
                { events: { ev: string; outcome?: string }[] }
              >
            }
          ).__nessaSegmentedControl,
        )[0]!.events
      ).filter(
        (event) =>
          event.ev === "place" &&
          (event.outcome === "placed" || event.outcome === "glide"),
      ).length
    for (const flip of ["Right to left", "Left to right"]) {
      const moves = trace()
      await userEvent.click(canvas.getByRole("button", { name: flip }))
      await waitFor(async () => {
        await expectLensOnPressed(canvasElement, name)
      })
      // One flip, one placement: the lens is not moved twice for it.
      await expect(trace() - moves).toBe(1)
      await expect(lensOf()).not.toHaveAttribute("data-animate")
      await expect(lensOf().getAnimations()).toHaveLength(0)
    }
    await expect(
      Math.abs(lensOf().getBoundingClientRect().left - before),
    ).toBeLessThan(0.5)
    finishStoryTransitions(canvasElement)
  },
}

function RadioDemo({ dir }: { dir?: "ltr" | "rtl" }) {
  const [value, setValue] = React.useState("week")
  return (
    <div dir={dir} className="flex flex-col items-start gap-3">
      <Button variant="outline" size="sm">
        Before
      </Button>
      <SegmentedControl
        mode="radio"
        aria-label="Calendar scale"
        value={value}
        onValueChange={setValue}
      >
        <SegmentedControlOption value="day">Day</SegmentedControlOption>
        <SegmentedControlOption value="week">Week</SegmentedControlOption>
        <SegmentedControlOption value="quarter" disabled>
          Quarter
        </SegmentedControlOption>
        <SegmentedControlOption value="month">Month</SegmentedControlOption>
      </SegmentedControl>
      <Button variant="outline" size="sm">
        After
      </Button>
      <output className="nessa-text-2 text-muted-foreground">
        Scale: {value}
      </output>
    </div>
  )
}

/** The option values in the order the group lists them, with their tab stops. */
function tabOrder(group: HTMLElement) {
  return Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]')).map(
    (radio) => `${radio.textContent}:${radio.tabIndex}`,
  )
}

export const RadioGroup: Story = {
  parameters: storyDocumentation(
    "`mode=\"radio\"` makes the control one radio group: a single Tab stop on the chosen option, the arrow keys moving both focus and the selection, Home and End jumping to the ends, and a disabled option skipped. The look is the variant's own, unchanged. The play test tabs in and out past the group, walks it with every key (wrapping both ways and skipping the disabled option), and asserts after each step that exactly one option is in the tab order, that it is the checked one, and that the host saw each change.",
  ),
  render: () => <RadioDemo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const group = canvas.getByRole("radiogroup", { name: "Calendar scale" })
    const radio = (name: string) => canvas.getByRole("radio", { name })
    const before = canvas.getByRole("button", { name: "Before" })
    const after = canvas.getByRole("button", { name: "After" })
    await expect(canvas.queryAllByRole("button", { name: "Week" })).toEqual([])
    await expect(radio("Week")).toHaveAttribute("aria-checked", "true")
    await expect(radio("Week")).not.toHaveAttribute("aria-pressed")
    await expect(tabOrder(group)).toEqual([
      "Day:-1",
      "Week:0",
      "Quarter:-1",
      "Month:-1",
    ])

    // One Tab stop: in from before, out to after, back onto the chosen one.
    before.focus()
    await userEvent.tab()
    await expect(radio("Week")).toHaveFocus()
    await userEvent.tab()
    await expect(after).toHaveFocus()
    await userEvent.tab({ shift: true })
    await expect(radio("Week")).toHaveFocus()

    const step = async (key: string, name: string) => {
      await userEvent.keyboard(key)
      await expect(radio(name)).toHaveFocus()
      await expect(radio(name)).toHaveAttribute("aria-checked", "true")
      await expect(
        group.querySelectorAll('[aria-checked="true"]').length,
      ).toBe(1)
      await expect(
        tabOrder(group).filter((entry) => entry.endsWith(":0")),
      ).toEqual([`${name}:0`])
      await expect(canvas.getByText(`Scale: ${name.toLowerCase()}`)).toBeVisible()
    }
    // Right skips the disabled Quarter, then wraps to the start.
    await step("{ArrowRight}", "Month")
    await step("{ArrowRight}", "Day")
    // Left wraps back to the end, then skips Quarter on the way down.
    await step("{ArrowLeft}", "Month")
    await step("{ArrowLeft}", "Week")
    await step("{ArrowDown}", "Month")
    await step("{ArrowUp}", "Week")
    await step("{Home}", "Day")
    await step("{End}", "Month")
    await expect(radio("Quarter")).toHaveAttribute("aria-checked", "false")

    // Leaving and coming back lands on the new choice, not the first option.
    await userEvent.tab()
    await expect(after).toHaveFocus()
    await userEvent.tab({ shift: true })
    await expect(radio("Month")).toHaveFocus()
  },
}

export const RadioGroupRightToLeft: Story = {
  parameters: storyDocumentation(
    "A radio group in a right-to-left context follows the reading direction: Left moves to the next option and Right to the previous one, while Up, Down, Home and End are unchanged. The play test checks both arrows from the chosen option.",
  ),
  render: () => <RadioDemo dir="rtl" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const radio = (name: string) => canvas.getByRole("radio", { name })
    radio("Week").focus()
    await userEvent.keyboard("{ArrowLeft}")
    await expect(radio("Month")).toHaveFocus()
    await expect(radio("Month")).toHaveAttribute("aria-checked", "true")
    await userEvent.keyboard("{ArrowRight}")
    await expect(radio("Week")).toHaveFocus()
    await expect(radio("Week")).toHaveAttribute("aria-checked", "true")
  },
}

export const RadioGlass: Story = {
  parameters: storyDocumentation(
    "A glass radio group: the lens still glides when an option is clicked, but an arrow key moves it at once, since a keyboard action is repeated too often to wait on motion. The play test clicks one option (the lens is set to glide), then arrows to the next and asserts the lens covers it with no glide configured.",
  ),
  render: () => (
    <SegmentedControl
      variant="glass"
      mode="radio"
      aria-label="Run view radio"
      defaultValue="summary"
      debug
    >
      <SegmentedControlOption value="summary">Summary</SegmentedControlOption>
      <SegmentedControlOption value="timeline">Timeline</SegmentedControlOption>
      <SegmentedControlOption value="files">Files</SegmentedControlOption>
    </SegmentedControl>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const name = "Run view radio"
    const reduced = prefersReducedMotion(canvasElement)
    await canvasElement.ownerDocument.fonts.ready
    await waitFor(() => expectLensOnPressed(canvasElement, name, "radiogroup"))

    const timeline = canvas.getByRole("radio", { name: "Timeline" })
    await userEvent.click(timeline)
    await expect(timeline).toHaveAttribute("aria-checked", "true")
    const { lens } = lensAndPressed(canvasElement, name, "radiogroup")
    if (!reduced) await expect(lens).toHaveAttribute("data-animate")
    await waitFor(async () => {
      finishStoryTransitions(canvasElement)
      await expectLensOnPressed(canvasElement, name, "radiogroup")
    })

    await userEvent.keyboard("{ArrowRight}")
    const files = canvas.getByRole("radio", { name: "Files" })
    await expect(files).toHaveFocus()
    await expect(files).toHaveAttribute("aria-checked", "true")
    await expect(lens).not.toHaveAttribute("data-animate")
    await expect(getComputedStyle(lens!).transitionProperty).toBe("none")
    await expectLensOnPressed(canvasElement, name, "radiogroup")
  },
}

/** A store outside React's tree, so an option can change with no render of the group. */
function createFlag() {
  let value = false
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    toggle: () => {
      value = !value
      for (const listener of listeners) listener()
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

function SelfDisablingOption({
  flag,
  value,
  children,
}: {
  flag: ReturnType<typeof createFlag>
  value: string
  children: React.ReactNode
}) {
  const disabled = React.useSyncExternalStore(flag.subscribe, flag.get)
  return (
    <SegmentedControlOption value={value} disabled={disabled}>
      {children}
    </SegmentedControlOption>
  )
}

function RadioOptionsOnTheirOwnDemo() {
  const [flag] = React.useState(createFlag)
  return (
    <div className="flex flex-col items-start gap-3">
      <Button variant="outline" size="sm" onClick={flag.toggle}>
        Disable Week
      </Button>
      <SegmentedControl
        mode="radio"
        aria-label="Self-managed scale"
        defaultValue="week"
      >
        <SegmentedControlOption value="day">Day</SegmentedControlOption>
        <SelfDisablingOption flag={flag} value="week">
          Week
        </SelfDisablingOption>
        <SegmentedControlOption value="month">Month</SegmentedControlOption>
      </SegmentedControl>
    </div>
  )
}

export const RadioOptionsChangeOnTheirOwn: Story = {
  parameters: storyDocumentation(
    "An option can be disabled by a component of its own, with no render of the group. The group still keeps exactly one option in the tab order: when the chosen option is disabled, the first enabled one takes the tab stop. The play test disables the chosen option from outside React's tree and tabs back into the group.",
  ),
  render: () => <RadioOptionsOnTheirOwnDemo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const group = canvas.getByRole("radiogroup", { name: "Self-managed scale" })
    const toggle = canvas.getByRole("button", { name: "Disable Week" })
    await expect(tabOrder(group)).toEqual(["Day:-1", "Week:0", "Month:-1"])
    await userEvent.click(toggle)
    await waitFor(() =>
      expect(tabOrder(group)).toEqual(["Day:0", "Week:-1", "Month:-1"]),
    )
    toggle.focus()
    await userEvent.tab()
    await expect(canvas.getByRole("radio", { name: "Day" })).toHaveFocus()
    await userEvent.click(toggle)
    await waitFor(() =>
      expect(tabOrder(group)).toEqual(["Day:-1", "Week:0", "Month:-1"]),
    )
  },
}

import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { Hexagon, Sparkle } from "lucide-react"
import { expect, userEvent, waitFor, within } from "storybook/test"
import {
  ModelLevelPicker,
  type ModelLevelPickerGroup,
  type ModelLevelPickerLevel,
  type ModelLevelPickerModel,
  type ModelLevelPickerModelRef,
} from "@nessalabs/ui"

import { storyDocumentation } from "./story-documentation"

const level = (value: string, label: string): ModelLevelPickerLevel => ({ value, label })
const five = [
  level("low", "Low"),
  level("medium", "Medium"),
  level("high", "High"),
  level("xhigh", "Extra high"),
  level("max", "Max"),
]
const withNone = [level("none", "None"), ...five]
const rank = ["none", "low", "medium", "high", "xhigh", "max"]

// Generic glyphs stand in for provider marks: a story must not draw a real logo.
const groups: ModelLevelPickerGroup[] = [
  {
    id: "studio",
    label: "Studio",
    icon: <Sparkle />,
    accent: "#D97757",
    models: [
      { id: "studio-large", label: "Studio Large 5", shortLabel: "Large 5", levels: five },
      { id: "studio-medium", label: "Studio Medium 5", shortLabel: "Medium 5", levels: five },
      { id: "studio-small", label: "Studio Small 4", shortLabel: "Small 4" },
    ],
  },
  {
    id: "forge",
    label: "Forge",
    icon: <Hexagon />,
    models: [
      { id: "forge-6", label: "Forge 6", levels: five },
      { id: "forge-5-mini", label: "Forge 5 Mini", levels: withNone },
    ],
  },
  {
    id: "open",
    label: "Open Models",
    models: [
      { id: "pebble", label: "Pebble" },
      { id: "harbor", label: "Harbor Free" },
    ],
  },
]

/** The level a model shows: the host's, or the nearest it offers below it. */
function nearest(model: ModelLevelPickerModel, value: string) {
  const levels = model.levels ?? []
  if (levels.length === 0) return undefined
  if (levels.some((each) => each.value === value)) return value
  let below = levels[0]?.value
  for (const each of levels) if (rank.indexOf(each.value) <= rank.indexOf(value)) below = each.value
  return below
}

const two = [
  { providerId: "studio", modelId: "studio-large" },
  { providerId: "forge", modelId: "forge-6" },
]

function Example({
  defaultOpen = false,
  stars = two,
  level: start = "low",
  aligned = false,
}: {
  defaultOpen?: boolean
  stars?: ModelLevelPickerModelRef[]
  level?: string | null
  aligned?: boolean
}) {
  const surface = React.useRef<HTMLDivElement>(null)
  const [model, setModel] = React.useState<ModelLevelPickerModelRef>({
    providerId: "studio",
    modelId: "studio-large",
  })
  const [chosenLevel, setLevel] = React.useState(start)
  const [starred, setStarred] = React.useState<ModelLevelPickerModelRef[]>(stars)
  const [fast, setFast] = React.useState(false)
  const fastModels = new Set(["studio-large", "forge-6", "forge-5-mini"])
  return (
    <div className="flex h-130 w-[min(40rem,calc(100vw-2rem))] items-end">
      <div
        ref={surface}
        data-testid="surface"
        className="flex w-full items-center rounded-3xl border border-border bg-card p-3 text-card-foreground"
      >
        <output data-testid="choice" className="mr-auto nessa-text-3 text-muted-foreground">
          {`${model.providerId}/${model.modelId} · ${chosenLevel} · fast ${fast && fastModels.has(model.modelId)}`}
        </output>
        <ModelLevelPicker
          groups={groups}
          value={model}
          levelFor={(each) => (chosenLevel === null ? undefined : nearest(each, chosenLevel))}
          onValueChange={({ providerId, modelId, level }) => {
            setModel({ providerId, modelId })
            if (level) setLevel(level)
          }}
          starred={starred}
          onStarredChange={setStarred}
          fast={{ available: fastModels.has(model.modelId), pressed: fast, onPressedChange: setFast }}
          defaultOpen={defaultOpen}
          {...(aligned ? { alignTo: surface } : {})}
        />
      </div>
    </div>
  )
}

const meta = {
  title: "Conversation/ModelLevelPicker",
  component: ModelLevelPicker,
  tags: ["autodocs", "test"],
  args: { groups },
  parameters: {
    docs: {
      description: {
        component:
          "The model and its thinking level, chosen in one popover: the starred models as a short list, the whole catalog behind All models, and a thinking slider with Fast under either.",
      },
    },
  },
} satisfies Meta<typeof ModelLevelPicker>

export default meta
type Story = StoryObj<typeof meta>

// A catalog row is an option with a star inside it, which axe reports whatever
// the star's tab index. `S` on the row does the same, and says so. Every other
// rule still looks at the open catalog.
const starInRow = {
  a11y: { config: { rules: [{ id: "nested-interactive", enabled: false }] } },
}

const names = (within_: HTMLElement) =>
  within(within_)
    .getAllByRole("option")
    .map((option) => option.getAttribute("aria-label"))

export const ShortList: Story = {
  parameters: storyDocumentation(
    "With a starred model, the picker opens on the starred ones alone. Choosing one closes it and keeps the level; the slider and Fast keep it open. Typing looks through every model.",
  ),
  render: () => <Example />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const choice = canvas.getByTestId("choice")
    const closed = () => waitFor(() => expect(body.queryByRole("dialog")).not.toBeInTheDocument())
    await userEvent.click(canvas.getByRole("button", { name: "Change model, currently Studio Large 5, Low" }))
    const picker = await body.findByRole("dialog", { name: "Choose a model" })
    await expect(names(picker)).toEqual(["Studio Large 5", "Forge 6"])
    await expect(within(picker).queryByLabelText("Search models")).not.toBeInTheDocument()
    await expect(within(picker).queryByRole("button", { name: /^(Unstar|Star) / })).not.toBeInTheDocument()
    await expect(within(picker).getByRole("option", { name: "Studio Large 5" })).toHaveFocus()

    const slider = within(picker).getByRole("slider", { name: "Thinking" })
    slider.focus()
    await userEvent.keyboard("{ArrowRight}{ArrowRight}")
    await expect(choice).toHaveTextContent("studio/studio-large · high")
    await expect(slider).toHaveAttribute("aria-valuetext", "High")
    await userEvent.click(within(picker).getByRole("button", { name: "Fast mode" }))
    await expect(choice).toHaveTextContent("fast true")
    await expect(body.getByRole("dialog")).toBeVisible()

    await userEvent.click(within(picker).getByRole("option", { name: "Forge 6" }))
    await closed()
    await expect(choice).toHaveTextContent("forge/forge-6 · high · fast true")
    const chip = canvas.getByRole("button", { name: "Change model, currently Forge 6, High, Fast" })
    await waitFor(() => expect(chip).toHaveFocus())

    // Typing on the short list looks through the whole catalog.
    await userEvent.click(chip)
    await body.findByRole("dialog", { name: "Choose a model" })
    await userEvent.keyboard("pebble")
    const again = body.getByRole("dialog")
    await expect(within(again).getByLabelText("Search models")).toHaveValue("pebble")
    await expect(names(again)).toEqual(["Pebble"])
    await userEvent.keyboard("{Enter}")
    await closed()
    await expect(choice).toHaveTextContent("open/pebble · high · fast false")

    // A model in use that is not starred leads the short list, and one with
    // neither levels nor Fast says so without moving anything.
    await userEvent.click(canvas.getByRole("button", { name: "Change model, currently Pebble" }))
    const third = await body.findByRole("dialog", { name: "Choose a model" })
    await expect(names(third)).toEqual(["Pebble", "Studio Large 5", "Forge 6"])
    await expect(within(third).getByText("Not on this model")).toBeVisible()
    await expect(within(third).getByRole("button", { name: "Fast mode" })).toBeDisabled()

    // Home and End reach both ends of the list, and a star given to the model
    // that leads leaves it leading until the next opening.
    await userEvent.keyboard("{End}")
    await expect(within(third).getByRole("button", { name: "All models" })).toHaveFocus()
    await userEvent.keyboard("{Home}")
    await expect(within(third).getByRole("option", { name: "Pebble" })).toHaveFocus()
    await userEvent.keyboard("{End}{Enter}")
    await userEvent.click(within(third).getByRole("button", { name: "Star Pebble" }))
    await userEvent.click(within(third).getByRole("button", { name: "Back to starred models" }))
    await expect(names(third)).toEqual(["Pebble", "Studio Large 5", "Forge 6"])
    await userEvent.keyboard("{Escape}")
    await closed()
  },
}

export const Catalog: Story = {
  parameters: storyDocumentation(
    "All models opens the catalog: search, one provider at a time, and the providers as tabs. A star moves nothing, and a model unstarred on Starred stays until the picker is next opened.",
  ),
  render: () => <Example defaultOpen />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const picker = await body.findByRole("dialog", { name: "Choose a model" })
    const search = () => within(picker).getByLabelText("Search models")
    const tab = (name: string) => within(picker).getByRole("button", { name })
    await userEvent.click(within(picker).getByRole("button", { name: "All models" }))
    await waitFor(() => expect(search()).toHaveFocus())
    await expect(names(picker)).toEqual(["Studio Large 5", "Studio Medium 5", "Studio Small 4"])
    await expect(tab("Studio")).toHaveAttribute("aria-current", "true")

    // A star changes nothing but itself.
    const box = () => {
      const { x, y, width, height } = picker.getBoundingClientRect()
      return { x, y, width, height }
    }
    await waitFor(() => expect(picker.getAnimations()).toHaveLength(0))
    const before = box()
    await userEvent.click(within(picker).getByRole("button", { name: "Star Studio Small 4" }))
    await expect(within(picker).getByRole("button", { name: "Unstar Studio Small 4" })).toHaveAttribute("aria-pressed", "true")
    await expect(box()).toEqual(before)
    await expect(names(picker)).toEqual(["Studio Large 5", "Studio Medium 5", "Studio Small 4"])

    await userEvent.click(tab("Starred"))
    await expect(names(picker)).toEqual(["Studio Large 5", "Forge 6", "Studio Small 4"])
    await expect(within(picker).getAllByRole("option").filter((option) => option.tabIndex === 0)).toHaveLength(1)
    const small = within(picker).getByRole("option", { name: "Studio Small 4" })
    small.focus()
    await userEvent.keyboard("s")
    await expect(names(picker)).toHaveLength(3)
    await expect(small).toHaveFocus()
    await waitFor(() => expect(within(small).getByRole("button", { name: "Star Studio Small 4" })).toBeVisible())
    await userEvent.click(tab("Forge"))
    await userEvent.click(tab("Starred"))
    await expect(names(picker)).toEqual(["Studio Large 5", "Forge 6", "Studio Small 4"])

    // Search spans providers; Escape clears it before it closes the picker.
    await userEvent.type(search(), "mini")
    await expect(names(picker)).toEqual(["Forge 5 Mini"])
    await userEvent.keyboard("{Escape}")
    await expect(search()).toHaveValue("")
    await expect(body.getByRole("dialog")).toBeVisible()

    await userEvent.click(within(picker).getByRole("button", { name: "Back to starred models" }))
    await expect(names(picker)).toEqual(["Studio Large 5", "Forge 6", "Studio Small 4"])
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(body.queryByRole("dialog")).not.toBeInTheDocument())
    const chip = canvas.getByRole("button", { name: /^Change model/ })
    await expect(chip).toHaveFocus()

    // Opening again leaves the unstarred one out. It stays open here, so the
    // short list is what the accessibility check looks at.
    await userEvent.click(chip)
    await expect(names(await body.findByRole("dialog", { name: "Choose a model" }))).toEqual(["Studio Large 5", "Forge 6"])
  },
}

export const NothingStarred: Story = {
  parameters: { ...starInRow, ...storyDocumentation(
    "With nothing starred there is no short list: the picker opens on the catalog. Giving the first star keeps the catalog up. A level nobody chose reads as Default.",
  ) },
  render: () => (
    <React.StrictMode>
      <Example stars={[]} level={null} aligned />
    </React.StrictMode>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole("button", { name: "Change model, currently Studio Large 5" }))
    const picker = await body.findByRole("dialog", { name: "Choose a model" })
    await waitFor(() => expect(picker.getAnimations()).toHaveLength(0))
    await expect(within(picker).getByLabelText("Search models")).toHaveFocus()
    await expect(within(picker).queryByRole("button", { name: "Back to starred models" })).not.toBeInTheDocument()
    await userEvent.click(within(picker).getByRole("button", { name: "Star Studio Medium 5" }))
    await expect(within(picker).getByLabelText("Search models")).toBeVisible()
    await expect(within(picker).queryByRole("button", { name: "Back to starred models" })).not.toBeInTheDocument()

    // It clears the surface it belongs to and ends within it.
    const surface = canvas.getByTestId("surface").getBoundingClientRect()
    const shown = picker.getBoundingClientRect()
    await expect(Math.round(surface.top - shown.bottom)).toBe(8)
    await expect(shown.right).toBeLessThanOrEqual(surface.right + 0.5)

    // The first stop is a choice too, though nothing was chosen before it.
    await expect(within(picker).getByText("Default")).toBeVisible()
    within(picker).getByRole("slider", { name: "Thinking" }).focus()
    await userEvent.keyboard("{ArrowRight}")
    // It stays open, so the catalog is what the accessibility check looks at.
    await expect(canvas.getByTestId("choice")).toHaveTextContent("studio/studio-large · low")
  },
}

function OneLevelExample() {
  const [level, setLevel] = React.useState<string>()
  return (
    <div className="flex h-130 w-[min(40rem,calc(100vw-2rem))] items-end">
      <output data-testid="level" className="mr-auto nessa-text-3 text-muted-foreground">
        {level ?? "none"}
      </output>
      <ModelLevelPicker
        groups={[
          {
            id: "starred",
            label: "Starred Labs",
            icon: <Hexagon />,
            models: [{ id: "comet", label: "Comet", levels: [{ value: "high", label: "High" }] }],
          },
        ]}
        value={{ providerId: "starred", modelId: "comet" }}
        levelFor={() => level}
        onValueChange={(next) => setLevel(next.level)}
        starred={[]}
        onStarredChange={() => {}}
      />
    </div>
  )
}

export const OneLevel: Story = {
  parameters: { ...starInRow, ...storyDocumentation(
    "A model with a single thinking level can still be given it while none is chosen; once it is, there is nothing left to slide. A provider whose id is \"starred\" keeps its own tab beside the Starred one.",
  ) },
  render: () => <OneLevelExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(canvas.getByRole("button", { name: "Change model, currently Comet" }))
    const picker = await body.findByRole("dialog", { name: "Choose a model" })
    const up = () =>
      Array.from(
        picker.querySelectorAll('[data-slot="model-level-picker-tab"][aria-current="true"]'),
        (tab) => tab.getAttribute("aria-label"),
      )
    await expect(up()).toEqual(["Starred Labs"])
    await userEvent.click(within(picker).getByRole("button", { name: "Starred" }))
    await expect(up()).toEqual(["Starred"])
    await userEvent.click(within(picker).getByRole("button", { name: "Starred Labs" }))
    await expect(names(picker)).toEqual(["Comet"])

    const slider = within(picker).getByRole("slider", { name: "Thinking" })
    await expect(slider).not.toHaveAttribute("data-disabled")
    slider.focus()
    await userEvent.keyboard("{ArrowRight}")
    await expect(canvas.getByTestId("level")).toHaveTextContent("high")
    await expect(slider).toHaveAttribute("data-disabled")
  },
}

const many: ModelLevelPickerGroup[] = Array.from({ length: 14 }, (_, at) => ({
  id: `provider-${at}`,
  label: `Provider number ${at + 1} with a long name`,
  icon: <Hexagon />,
  models: [{ id: `model-${at}`, label: `Model ${at + 1}`, levels: five }],
}))

function ManyExample() {
  const [providers, setProviders] = React.useState(many)
  const [level, setLevel] = React.useState<string>()
  const [starred, setStarred] = React.useState<ModelLevelPickerModelRef[]>(
    many.slice(0, 12).map((group) => ({ providerId: group.id, modelId: group.models[0]?.id ?? "" })),
  )
  return (
    <div className="flex h-130 w-[min(40rem,calc(100vw-2rem))] flex-col items-start gap-4">
      <ModelLevelPicker
        groups={providers}
        value={{ providerId: "provider-13", modelId: "model-13" }}
        levelFor={() => level}
        onValueChange={(next) => setLevel(next.level)}
        starred={starred}
        onStarredChange={setStarred}
      />
      <output data-testid="level" className="nessa-text-3 text-muted-foreground">{level ?? "none"}</output>
      <button type="button" data-testid="leave" onClick={() => setProviders(many.slice(0, 13))}>
        Provider leaves
      </button>
    </div>
  )
}

export const ManyProviders: Story = {
  parameters: { ...starInRow, ...storyDocumentation(
    "All models stays in sight under a long short list, the picker opens on the side that has room for the catalog, and the tab that is up is brought into view. When its provider leaves, another tab takes over.",
  ) },
  render: () => <ManyExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    const trigger = canvas.getByRole("button", { name: /^Change model/ })
    await userEvent.click(trigger)
    const picker = await body.findByRole("dialog", { name: "Choose a model" })
    await waitFor(() => expect(picker.getAnimations()).toHaveLength(0))
    const all = within(picker).getByRole("button", { name: "All models" })
    const list = within(picker).getByRole("listbox")
    await expect(list.scrollHeight).toBeGreaterThan(list.clientHeight)
    await expect(list).not.toContainElement(all)
    await expect(picker.getBoundingClientRect().top).toBeGreaterThan(trigger.getBoundingClientRect().bottom)
    const top = picker.getBoundingClientRect().top

    // A press on a slider nobody set yet chooses what it landed on, and keeps it.
    const slider = within(picker).getByRole("slider", { name: "Thinking" })
    const track = slider.closest('[data-slot="model-level-picker-slider"]')?.getBoundingClientRect()
    if (!track) throw new Error("no slider")
    const at = (x: number) => ({ clientX: track.left + track.width * x, clientY: track.top + track.height / 2 })
    const root = slider.closest<HTMLElement>('[data-slot="model-level-picker-slider"]')!
    const press = (type: string, x: number) =>
      root.dispatchEvent(new PointerEvent(type, { ...at(x), bubbles: true, pointerId: 1, button: 0, isPrimary: true }))
    const taken = { set: root.setPointerCapture, has: root.hasPointerCapture, release: root.releasePointerCapture }
    root.setPointerCapture = () => {}
    root.hasPointerCapture = () => true
    root.releasePointerCapture = () => {}
    try {
      press("pointerdown", 0.4)
      await waitFor(() => expect(canvas.getByTestId("level")).toHaveTextContent("medium"))
      press("pointermove", 0.41)
      await new Promise((resolve) => requestAnimationFrame(resolve))
      await expect(canvas.getByTestId("level")).toHaveTextContent("medium")
      press("pointerup", 0.41)
    } finally {
      root.setPointerCapture = taken.set
      root.hasPointerCapture = taken.has
      root.releasePointerCapture = taken.release
    }

    await userEvent.click(all)
    await expect(picker.getBoundingClientRect().top).toBe(top)
    await expect(list.clientHeight).toBeGreaterThan(200)
    const strip = picker.querySelector('[data-slot="model-level-picker-tabs"]')!.getBoundingClientRect()
    const up = picker.querySelector('[data-slot="model-level-picker-tab"][aria-current="true"]')!
    await expect(up).toHaveAccessibleName(/^Provider number 14/)
    await expect(up.getBoundingClientRect().right).toBeLessThanOrEqual(strip.right + 0.5)

    canvas.getByTestId("leave").dispatchEvent(new MouseEvent("click", { bubbles: true }))
    await waitFor(() => expect(names(picker)).toEqual(["Model 1"]))
  },
}

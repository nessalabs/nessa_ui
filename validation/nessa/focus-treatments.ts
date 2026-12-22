const sidebarFocusComponents = Object.freeze([
  // The group's action and a row's action share one recipe, so their outline
  // is declared once in the module that owns it rather than in each.
  { component: "sidebar/sidebar-action", count: 1 },
  // The row control and a collapsible row's separate disclosure.
  { component: "sidebar/sidebar-menu", count: 2 },
  { component: "sidebar/sidebar-trigger", count: 1 },
] as const)

const composerFocusComponents = Object.freeze([
  // Status receives keyboard focus when the Retry control disappears.
  { component: "agent-notification", count: 1 },
  // The source-document link and the badge that opens a sent message's
  // annotations; the thread's reply and discard controls are ChatMessageActions.
  { component: "chat-annotations", count: 2 },
  // The five transcript controls, plus a message's hover action and the
  // clamped bubble that opens its full text.
  { component: "chat-bubbles", count: 7 },
  { component: "chat-composer", count: 3 },
  // Only the back link. ChatOverlay does not trap focus; surrounding
  // chrome stays in the tab order. Its content is the host's own.
  { component: "chat-overlay", count: 1 },
  // The chip, the collapsed-count control, and the discard-all button.
  { component: "chat-tray", count: 3 },
  // The copy control, and the plain-text surface shown when the highlighter
  // never arrives — it scrolls, so it takes focus.
  { component: "code-block", count: 2 },
  // A pill (the "+N" pill shares its recipe) and a panel's close. Stack
  // rows show focus as their hover fill, like a menu's.
  { component: "composer-tray", count: 2 },
  // The fold button under a folded plan; the steps themselves are not controls.
  { component: "plan-steps", count: 1 },
  { component: "composer-access-mode", count: 2 },
  { component: "composer-queue", count: 7 },
  { component: "mermaid-diagram", count: 6 },
  { component: "message", count: 5 },
  { component: "message-scroller", count: 2 },
  { component: "model-capability-controls", count: 3 },
  { component: "model-picker", count: 2 },
  // The chip and the rail's providers. Rows show focus as their hover fill,
  // like a menu's, and their star and bars are pointer targets only.
  { component: "model-level-picker", count: 2 },
  // Only the options carry a focus outline. Like the composer textarea, the
  // search field draws none: browsers match :focus-visible on editable fields
  // for pointer focus too, so an outline there would box the row permanently.
  { component: "searchable-listbox", count: 1 },
  { component: "sectioned-listbox", count: 1 },
  // The disclosure trigger, the tabs and the file chips, plus the plain-text
  // surface a diff degrades to, which scrolls and so takes focus.
  { component: "tool-call", count: 4 },
  // The label is the only target; the rules either side are decoration.
  { component: "transcript-divider", count: 1 },
  // Close and Expand share the circular recipe; Done is the trailing pill.
  { component: "sheet", count: 3 },
  // The disclosing cue, the details trigger, and the named-task card.
  { component: "agent-activity", count: 3 },
  // Each circular action is one target; the title and rows are not controls.
  { component: "agent-details", count: 1 },
  // One row control in each list; the picker's check and the digest's unread
  // dot are decoration inside that control, not targets of their own.
  { component: "message-actions/contact-choices", count: 1 },
  { component: "message-actions/message-digest", count: 1 },
] as const)

type FocusComponent =
  | "button"
  | "badge"
  | "input"
  | "code-editor"
  | "conversation-rail"
  | "conversation-history"
  | "access-request"
  | "undo-card"
  | "bar-chart"
  | "folder-tile"
  | "plugin-tile"
  | "usage-meter"
  | "tool-trace"
  | "event-calendar"
  | "gantt-chart/gantt-chart-grid"
  | "radar-chart/radar-chart"
  | "file-diff-list"
  | "chat-tabs"
  | "tabs"
  | "file-preview/file-preview-root"
  | "file-preview/file-preview-fallback"
  | "kanban/kanban-card"
  | "kanban/kanban-column"
  | "questionnaire"
  | "reference"
  | "json-tree"
  | "selection-tooltip"
  | "tool-approval"
  | "message-actions/message-approval"
  | "checkbox"
  | "switch"
  | "group-header"
  | "choices"
  | "drawer"
  | "dialog"
  | "focus-view/focus-view"
  | "diff-file/diff-file"
  | "change-review/change-overview"
  | "change-review/change-guide-view"
  | "change-review/changes-view"
  | "dropdown-menu"
  | "context-menu"
  | "pagination"
  | "page-outline"
  | "price-chart/price-chart"
  | "table/table"
  | "table/table-toolbar"
  | "split-view/split-view-separator"
  | "window-deck/window-deck-pane"
  | "workflow-canvas/workflow-canvas"
  | "workflow-canvas/workflow-canvas-node"
  | "app-shell/app-shell-dock"
  | (typeof composerFocusComponents)[number]["component"]
  | (typeof sidebarFocusComponents)[number]["component"]

export interface FocusTreatment {
  component: FocusComponent
  layer: "ring" | "border" | "outline"
  state: string
  className: string
  darkClassName?: string
  count?: number
  surfaces?: readonly string[]
  light: { token: string; opacity: number }
  dark: { token: string; opacity: number }
}

export const focusTreatments: readonly FocusTreatment[] = Object.freeze([
  {
    component: "button",
    layer: "ring",
    state: "focus-visible:non-destructive",
    className: "focus-visible:ring-ring/40",
    light: { token: "--ring", opacity: 0.4 },
    dark: { token: "--ring", opacity: 0.4 },
  },
  {
    component: "button",
    layer: "ring",
    state: "focus-visible:destructive",
    className: "focus-visible:ring-destructive/30",
    light: { token: "--destructive", opacity: 0.3 },
    dark: { token: "--destructive", opacity: 0.3 },
  },
  {
    component: "badge",
    layer: "ring",
    state: "focus-visible",
    className: "focus-visible:ring-ring/40",
    light: { token: "--ring", opacity: 0.4 },
    dark: { token: "--ring", opacity: 0.4 },
  },
  {
    component: "input",
    layer: "ring",
    state: "focus-visible:valid",
    className: "focus-visible:ring-ring",
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "input",
    layer: "ring",
    state: "focus-visible:invalid",
    className: "aria-invalid:ring-(--nessa-invalid-ring)",
    light: { token: "--destructive", opacity: 0.2 },
    dark: { token: "--destructive", opacity: 0.65 },
  },
  // The questionnaire choice indicator is a native input styled in place; it
  // takes the standard full-strength outline treatment.
  {
    component: "questionnaire",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The tab control and the panel, which Radix makes a focus stop so a
  // reader arriving from the tab lands on the content.
  {
    component: "tabs",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 2,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The compact variants (tinted, plain, inverse, danger) share one solid
  // outline in place of the translucent ring, so it is counted once per
  // variant that composes it.
  {
    component: "button",
    layer: "outline",
    state: "focus-visible:compact",
    className: "focus-visible:outline-ring",
    count: 4,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  { component: "button", layer: "border", state: "focus-visible:border", className: "focus-visible:border-ring", light: { token: "--ring", opacity: 1 }, dark: { token: "--ring", opacity: 1 } },
  { component: "badge", layer: "border", state: "focus-visible:border", className: "focus-visible:border-ring", light: { token: "--ring", opacity: 1 }, dark: { token: "--ring", opacity: 1 } },
  { component: "input", layer: "border", state: "focus-visible:border", className: "focus-visible:border-ring", light: { token: "--ring", opacity: 1 }, dark: { token: "--ring", opacity: 1 } },
  { component: "input", layer: "border", state: "aria-invalid:border", className: "aria-invalid:border-destructive", light: { token: "--destructive", opacity: 1 }, dark: { token: "--destructive", opacity: 1 } },
  ...composerFocusComponents.map(({ component, count }) => ({
    component,
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  } as const)),
  // The conversation row and the empty state that takes focus when the last
  // row goes. The search field is an Input and draws its own ring; the row
  // actions are ContextMenu items.
  {
    component: "conversation-history",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 2,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The run's line, each call's row, and the row the earlier calls fold
  // into. The details tabs are Tabs'.
  {
    component: "tool-trace",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 3,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The access request card itself, focused once approved so it is read
  // with what was allowed: an outset outline around the card.
  {
    component: "access-request",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The undo card's one control, an outset outline around its pill.
  {
    component: "undo-card",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The plot is the chart's one tab stop.
  {
    component: "bar-chart",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The folder's button; its rename field shows focus as the tile's own edge.
  {
    component: "folder-tile",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The button laid over a meter that opens something.
  {
    component: "usage-meter",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The whole tile is one button.
  {
    component: "plugin-tile",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },

  {
    component: "reference",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 6,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The pane itself is the only target: it is a tile the user opens in the
  // overview, and its content carries its own focus treatments.
  {
    component: "window-deck/window-deck-pane",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "conversation-rail",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The tab trigger — a pill, or a page dot in the dots variant — sits
  // inside the horizontally scrolling tablist, so its outline draws inset to
  // survive the overflow clipping; the new-tab control and the dots
  // variant's back button share the treatment for consistency. (The close
  // affordance is pointer-only and carries no focus treatment.)
  {
    component: "chat-tabs",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 4,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "page-outline",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "event-calendar",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 5,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "gantt-chart/gantt-chart-grid",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 8,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The axis label is the spoke's keyboard handle: a spoke is not something
  // a keyboard can point at, so focusing the label probes the axis. The
  // series outlines carry their own treatment on the hit stroke instead —
  // a transparent stroke that becomes the ring when focused.
  {
    component: "radar-chart/radar-chart",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The standalone editable area draws inset inside its clipping code surface.
  {
    component: "code-editor",
    layer: "ring",
    state: "focus-visible",
    className: "focus-visible:ring-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The task-list splitter follows the SplitView separator's treatment:
  // a full-strength ring with no offset, on the hairline itself.
  {
    component: "gantt-chart/gantt-chart-grid",
    layer: "ring",
    state: "focus-visible",
    className: "focus-visible:ring-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "file-diff-list",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 4,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The header download link sits in a padded header row and the fallback's
  // download link sits on a padded empty-state surface, so both keep the
  // standard outset outline.
  {
    component: "file-preview/file-preview-root",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The chart's scrub cursor covers the whole plot and its clear control sits
  // in the corner its two scales leave, so both outlines draw inset — an
  // outset ring would fall outside the panel that clips it.
  {
    component: "price-chart/price-chart",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 2,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "file-preview/file-preview-fallback",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "selection-tooltip",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 5,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The column drag handle sits in the column header, clear of any
  // clipping region, so it keeps the standard outset outline.
  {
    component: "kanban/kanban-column",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // Kanban cards live inside scrollable column lists, so their outline
  // draws inset like other scroll-region children.
  {
    component: "kanban/kanban-card",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The canvas viewport draws its outline inset because it clips its own
  // content; the node and its connection handles float freely and keep the
  // standard outset offset.
  {
    component: "workflow-canvas/workflow-canvas",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "workflow-canvas/workflow-canvas-node",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 3,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "json-tree",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "tool-approval",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 2,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // Only the read-only draft draws a ring. The editable field shows focus
  // through its caret, like ChatComposer's textarea, so the outline is
  // declared at one site rather than in the shared field recipe.
  {
    component: "message-actions/message-approval",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "table/table",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 2,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The three toolbar triggers share one `tableControlVariants` recipe, so
  // the outline is declared — and counted — once.
  {
    component: "table/table-toolbar",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The box is a native input styled in place, like the questionnaire
  // choice indicator; it takes the standard full-strength outline.
  {
    component: "checkbox",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // A role=switch button with a pill track; it takes the same standard
  // outline as the checkbox, outset so it clears the rounded track.
  {
    component: "switch",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // Each card's radio covers the card, so its outline is drawn at the
  // card's edge, outset past the selected card's inner ring.
  {
    component: "choices",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The disclosure in a group header takes the compact solid outline.
  {
    component: "group-header",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // Each menu's focus class is applied to its plain, checkbox, radio, and
  // sub-trigger items; the rest of the row is the shared menu recipe.
  {
    component: "dropdown-menu",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 4,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "context-menu",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 4,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "pagination",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "split-view/split-view-separator",
    layer: "ring",
    state: "focus-visible",
    className: "focus-visible:ring-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The panel takes focus when it opens, so it carries an indicator; the
  // outline is inset because a panel flush with the viewport edge would show
  // only half of an outset one.
  {
    component: "drawer",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The dialog panel takes focus when it opens, as the drawer's does; after a
  // keyboard open it draws a hairline on its own edge. The body
  // takes focus while it scrolls, so a keyboard can scroll text, and draws
  // inset between the header and footer; an aside's content does the same
  // under the aside's title.
  {
    component: "dialog",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 3,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "focus-view/focus-view",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 2,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "diff-file/diff-file",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 2,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "change-review/change-overview",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "change-review/change-guide-view",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 3,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "change-review/changes-view",
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  // The drawer's resize handle follows the SplitView separator's treatment:
  // a full-strength ring with no offset, drawn on the hairline itself, since
  // an offset outline around a 1px line reads as a floating box rather than
  // as the moved edge. The panel is deliberately unclipped so the ring is not
  // cut in half where the handle sits on its edge.
  {
    component: "drawer",
    layer: "ring",
    state: "focus-visible",
    className: "focus-visible:ring-ring",
    count: 1,
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  {
    component: "app-shell/app-shell-dock",
    layer: "ring",
    state: "focus-visible",
    className: "focus-visible:ring-ring",
    count: 1,
    surfaces: ["--sidebar"],
    light: { token: "--ring", opacity: 1 },
    dark: { token: "--ring", opacity: 1 },
  },
  ...sidebarFocusComponents.map(({ component, count }) => ({
    component,
    layer: "outline",
    state: "focus-visible",
    className: "focus-visible:outline-sidebar-ring",
    count,
    surfaces: ["--sidebar"],
    light: { token: "--sidebar-ring", opacity: 1 },
    dark: { token: "--sidebar-ring", opacity: 1 },
  } as const)),
])

/**
 * What each editable surface does about focus, and why. A11Y-005 says the
 * element that reads as the field draws the indicator; this is where a
 * component answers that question for its own editable elements, so an
 * omission is a recorded decision rather than silence. `own` means the
 * element draws its own indicator, which A11Y-002 then measures like any
 * other; `none` means it deliberately draws nothing.
 */
export interface EditableFocusDeclaration {
  component: string
  element: "textarea" | "contenteditable"
  /**
   * The element's `data-slot`, for a component whose editables of one kind do
   * not all want the same answer. Omitted, the record covers every element of
   * that kind in the component; a slot-specific record wins over it.
   */
  slot?: string
  indicator: "none" | "own"
  reason: string
}

export const editableFocusDeclarations: readonly EditableFocusDeclaration[] = Object.freeze([
  {
    component: "document-editor",
    element: "contenteditable",
    indicator: "none",
    reason: "Plate owns the writing surface and caret. Diagram, image, and list controls explicitly opt out of editing.",
  },
  {
    component: "document-editor/table",
    element: "contenteditable",
    indicator: "none",
    reason: "Table chrome opts out of editing. The underlying buttons display their browser focus indicator.",
  },
  {
    component: "document-review/index",
    element: "textarea",
    indicator: "none",
    reason: "The comment field keeps its browser-supplied focus outline; the composite does not draw a second ring.",
  },
  {
    component: "chat-composer-markdown-editor",
    element: "contenteditable",
    indicator: "none",
    reason: "The composer or message bubble is the field; TipTap owns the editable caret, while chip node views explicitly opt out of editing.",
  },
  {
    component: "code-editor",
    element: "contenteditable",
    slot: "code-editor-header",
    indicator: "none",
    reason: "The language header explicitly sets contentEditable=false inside structured editors. Its language button owns keyboard focus, not the header container.",
  },
  {
    component: "code-editor",
    element: "textarea",
    slot: "code-editor-input",
    indicator: "own",
    reason: "The standalone code textarea is the field and draws an inset focus-visible ring; custom child editors retain their own focus contract.",
  },
  {
    component: "terminal/terminal",
    element: "textarea",
    slot: "terminal-input",
    indicator: "none",
    reason: "The terminal is the field: its input is an invisible sink for keys and an input method's composed text, and the focused grid's solid, blinking cursor shows where keys go.",
  },
  {
    component: "chat-composer",
    element: "textarea",
    indicator: "none",
    reason: "The pill is the field; an outline on its interior reads as a permanent inner border, and the caret carries focus.",
  },
  {
    component: "chat-composer-editor",
    element: "contenteditable",
    indicator: "none",
    reason: "Same surface as ChatComposer's textarea, in its rich form: the composer around it is the field.",
  },
  {
    component: "chat-bubbles",
    element: "textarea",
    indicator: "none",
    reason: "Editing happens inside the bubble, which keeps its own shape while the text becomes editable; the bubble is the field.",
  },
  {
    component: "message-actions/message-approval",
    element: "textarea",
    indicator: "none",
    reason: "The draft field is the card's interior. Its read-only form has no caret and does draw an outline, which the treatment inventory records.",
  },
] as const)

export const focusSurfaces = Object.freeze(["--background", "--card", "--popover"] as const)

// Width is geometry, not color. It is inventoried exactly here and remains
// review-owned by A11Y-003 while ring/border colors are measured by A11Y-002.
export const focusGeometryClasses = Object.freeze([
  { component: "button", className: "focus-visible:ring-[3px]" },
  // The compact variants trade the 3px ring for a 1.5px solid outline,
  // outset by 1px so it clears the pill's fill.
  { component: "button", className: "focus-visible:ring-0", count: 4 },
  { component: "button", className: "focus-visible:outline-solid", count: 4 },
  { component: "button", className: "focus-visible:outline-(length:--nessa-focus-outline-width)", count: 4 },
  { component: "button", className: "focus-visible:outline-offset-1", count: 4 },
  { component: "badge", className: "focus-visible:ring-[3px]" },
  // A focused input's border doubles to 2px (border plus a 1px ring), so focus
  // reads by width as well as colour; an invalid one draws a 2px ring.
  { component: "input", className: "focus-visible:ring-1" },
  { component: "input", className: "aria-invalid:focus-visible:ring-2" },
  { component: "questionnaire", className: "focus-visible:outline-2", count: 1 },
  { component: "questionnaire", className: "focus-visible:outline-offset-2", count: 1 },
  // The tab's outline draws inset: a horizontal strip scrolls, which clips
  // both axes, so an outset ring would be cut off at top and bottom. The
  // panel is not in that strip and keeps the standard outset offset.
  { component: "tabs", className: "focus-visible:outline-2", count: 2 },
  { component: "tabs", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "tabs", className: "focus-visible:outline-offset-2", count: 1 },
  ...composerFocusComponents.flatMap(({ component, count }) => [
    { component, className: "focus-visible:outline-2", count },
    { component, className: "focus-visible:outline-offset-2", count },
  ] as const),
  ...sidebarFocusComponents.flatMap(({ component, count }) => [
    { component, className: "focus-visible:outline-2", count },
    { component, className: "focus-visible:outline-offset-2", count },
  ] as const),
  // The row and its actions share one outset outline; the tray's inner layer
  // pads the actions so it clears the tray's clipping edge. A row slid open is clipped at its own
  // edges, so there its outline draws inset instead.
  { component: "conversation-history", className: "focus-visible:outline-2", count: 2 },
  { component: "conversation-history", className: "focus-visible:outline-offset-2", count: 2 },
  // The line keeps the outset offset; a row draws inset, because an open
  // call's card clips at the row's edges.
  { component: "tool-trace", className: "focus-visible:outline-2", count: 3 },
  { component: "tool-trace", className: "focus-visible:outline-offset-2", count: 1 },
  { component: "tool-trace", className: "focus-visible:-outline-offset-2", count: 2 },
  { component: "access-request", className: "focus-visible:outline-2", count: 1 },
  { component: "access-request", className: "focus-visible:outline-offset-2", count: 1 },
  { component: "undo-card", className: "focus-visible:outline-2", count: 1 },
  { component: "undo-card", className: "focus-visible:outline-offset-2", count: 1 },
  { component: "bar-chart", className: "focus-visible:outline-2", count: 1 },
  { component: "bar-chart", className: "focus-visible:outline-solid", count: 1 },
  { component: "bar-chart", className: "focus-visible:outline-offset-4", count: 1 },
  { component: "folder-tile", className: "focus-visible:outline-2", count: 1 },
  { component: "folder-tile", className: "focus-visible:outline-solid", count: 1 },
  { component: "folder-tile", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "plugin-tile", className: "focus-visible:outline-2", count: 1 },
  { component: "plugin-tile", className: "focus-visible:outline-solid", count: 1 },
  { component: "usage-meter", className: "focus-visible:outline-2", count: 1 },
  { component: "usage-meter", className: "focus-visible:outline-solid", count: 1 },
  { component: "plugin-tile", className: "focus-visible:-outline-offset-2", count: 1 },
  // The scrollable list region draws its outline inset so the card's
  // overflow clipping cannot swallow it; the row action and toggle buttons
  // sit inside padded rows and keep the standard outset offset.
  { component: "chat-tabs", className: "focus-visible:outline-2", count: 4 },
  { component: "chat-tabs", className: "focus-visible:-outline-offset-2", count: 4 },
  { component: "file-diff-list", className: "focus-visible:outline-2", count: 4 },
  { component: "file-diff-list", className: "focus-visible:outline-offset-2", count: 2 },
  { component: "file-diff-list", className: "focus-visible:-outline-offset-2", count: 2 },
  { component: "file-preview/file-preview-root", className: "focus-visible:outline-2", count: 1 },
  { component: "file-preview/file-preview-root", className: "focus-visible:outline-offset-2", count: 1 },
  { component: "file-preview/file-preview-fallback", className: "focus-visible:outline-2", count: 1 },
  { component: "file-preview/file-preview-fallback", className: "focus-visible:outline-offset-2", count: 1 },
  // The pager buttons and the scrollable excerpt region sit at the card
  // edge, so their outlines draw inset like file-diff-list's list region;
  // chip and links keep the outset offset.
  { component: "reference", className: "focus-visible:outline-2", count: 6 },
  { component: "reference", className: "focus-visible:outline-offset-2", count: 3 },
  { component: "reference", className: "focus-visible:-outline-offset-2", count: 3 },
  // The composer's own input is deliberately absent from this inventory: it
  // draws no ring at all. The composer opens already focused, so a ring
  // would fire every time the pill morphs, and a text field marks itself
  // with the caret.
  // Every selection-tooltip outline draws inset: the shelf is a clipping
  // scroll region, and an outset outline on its items or on the shelf itself
  // would be swallowed at the overflow edge.
  { component: "selection-tooltip", className: "focus-visible:outline-2", count: 5 },
  { component: "selection-tooltip", className: "focus-visible:-outline-offset-2", count: 5 },
  // The fold toggles routinely sit inside clipping scroll regions (the
  // tool-approval payload, say), so their lone outline draws inset.
  { component: "json-tree", className: "focus-visible:outline-2", count: 1 },
  { component: "json-tree", className: "focus-visible:-outline-offset-2", count: 1 },
  // The command payload is a scroll region at the card edge, so its outline
  // draws inset like the other clipping scroll surfaces; the scope-menu
  // items sit on the padded popover and keep the standard outset offset.
  { component: "tool-approval", className: "focus-visible:outline-2", count: 2 },
  { component: "tool-approval", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "tool-approval", className: "focus-visible:outline-offset-2", count: 1 },
  // The draft sits flush against the card's padding, so its outline draws
  // inset for the same reason the tool-approval payload's does.
  { component: "message-actions/message-approval", className: "focus-visible:outline-2", count: 1 },
  { component: "message-actions/message-approval", className: "focus-visible:-outline-offset-2", count: 1 },
  // Every event-calendar outline draws inset: the day and week surfaces sit
  // inside the scrolling time grid and month cells clip their overflow, so
  // an outset outline would be swallowed at the region edges.
  { component: "event-calendar", className: "focus-visible:outline-2", count: 5 },
  { component: "event-calendar", className: "focus-visible:-outline-offset-2", count: 5 },
  // Every gantt-chart outline draws inset: the bars, collapse toggles, and
  // the scroll region itself all sit inside the scrolling timeline, so an
  // outset outline would be swallowed at the region edges.
  { component: "gantt-chart/gantt-chart-grid", className: "focus-visible:outline-2", count: 8 },
  { component: "gantt-chart/gantt-chart-grid", className: "focus-visible:-outline-offset-2", count: 8 },
  // The radar's axis label draws inset for the same reason: it sits against
  // the plot edge, where an outset outline would be clipped by the gutter.
  { component: "radar-chart/radar-chart", className: "focus-visible:outline-2", count: 1 },
  { component: "radar-chart/radar-chart", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "gantt-chart/gantt-chart-grid", className: "focus-visible:ring-2", count: 1 },
  { component: "gantt-chart/gantt-chart-grid", className: "focus-visible:ring-offset-0", count: 1 },
  { component: "price-chart/price-chart", className: "focus-visible:outline-2", count: 2 },
  { component: "price-chart/price-chart", className: "focus-visible:-outline-offset-2", count: 2 },
  { component: "conversation-rail", className: "focus-visible:outline-2", count: 1 },
  { component: "conversation-rail", className: "focus-visible:outline-offset-2", count: 1 },
  // The page-outline rows sit inside their own scrolling region, so the
  // outline draws inset — an outset ring would be swallowed at its edges.
  { component: "page-outline", className: "focus-visible:outline-2", count: 1 },
  { component: "page-outline", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "kanban/kanban-card", className: "focus-visible:outline-2", count: 1 },
  { component: "kanban/kanban-column", className: "focus-visible:outline-2", count: 1 },
  { component: "kanban/kanban-column", className: "focus-visible:outline-offset-2", count: 1 },
  { component: "kanban/kanban-card", className: "focus-visible:-outline-offset-2", count: 1 },
  // The pane sits inside the deck's clipping scroller, so its outline draws
  // inset — an outset ring on the edge pane would be cut off.
  { component: "window-deck/window-deck-pane", className: "focus-visible:outline-2", count: 1 },
  { component: "window-deck/window-deck-pane", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "workflow-canvas/workflow-canvas", className: "focus-visible:outline-2", count: 1 },
  { component: "workflow-canvas/workflow-canvas", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "workflow-canvas/workflow-canvas-node", className: "focus-visible:outline-2", count: 3 },
  { component: "workflow-canvas/workflow-canvas-node", className: "focus-visible:outline-offset-2", count: 3 },
  // The sort button sits in a padded header cell and keeps the outset
  // offset; the scroll container is focusable so its off-screen rows and
  // columns stay reachable, and draws inset because the shell clips its
  // corners.
  { component: "table/table", className: "focus-visible:outline-2", count: 2 },
  { component: "table/table", className: "focus-visible:outline-offset-2", count: 1 },
  { component: "table/table", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "table/table-toolbar", className: "focus-visible:outline-2", count: 1 },
  { component: "table/table-toolbar", className: "focus-visible:outline-offset-2", count: 1 },
  { component: "checkbox", className: "focus-visible:outline-2", count: 1 },
  { component: "checkbox", className: "focus-visible:outline-offset-2", count: 1 },
  { component: "switch", className: "focus-visible:outline-2", count: 1 },
  { component: "switch", className: "focus-visible:outline-offset-2", count: 1 },
  { component: "group-header", className: "focus-visible:outline-solid", count: 1 },
  { component: "group-header", className: "focus-visible:outline-(length:--nessa-focus-outline-width)", count: 1 },
  { component: "group-header", className: "focus-visible:outline-offset-1", count: 1 },
  { component: "choices", className: "focus-visible:outline-solid", count: 1 },
  { component: "choices", className: "focus-visible:outline-(length:--nessa-focus-outline-width)", count: 1 },
  { component: "choices", className: "focus-visible:outline-offset-2", count: 1 },
  // Menu items draw inset: the content surface clips its overflow, so an
  // outset outline would land on (or past) the padding edge.
  { component: "dropdown-menu", className: "focus-visible:outline-2", count: 4 },
  { component: "dropdown-menu", className: "focus-visible:-outline-offset-2", count: 4 },
  { component: "context-menu", className: "focus-visible:outline-2", count: 4 },
  { component: "context-menu", className: "focus-visible:-outline-offset-2", count: 4 },
  // Page buttons routinely sit inside a clipping table shell, so their lone
  // outline draws inset.
  { component: "pagination", className: "focus-visible:outline-2", count: 1 },
  { component: "pagination", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "drawer", className: "focus-visible:outline-2", count: 1 },
  { component: "drawer", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "dialog", className: "focus-visible:outline-1", count: 1 },
  { component: "dialog", className: "focus-visible:outline-2", count: 2 },
  { component: "dialog", className: "focus-visible:-outline-offset-2", count: 2 },
  { component: "focus-view/focus-view", className: "focus-visible:outline-2", count: 2 },
  { component: "focus-view/focus-view", className: "focus-visible:outline-offset-2", count: 1 },
  { component: "focus-view/focus-view", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "diff-file/diff-file", className: "focus-visible:outline-2", count: 2 },
  { component: "change-review/change-overview", className: "focus-visible:outline-2", count: 1 },
  { component: "change-review/change-guide-view", className: "focus-visible:outline-2", count: 3 },
  { component: "change-review/changes-view", className: "focus-visible:outline-2", count: 1 },
  { component: "change-review/change-overview", className: "focus-visible:-outline-offset-2", count: 1 },
  { component: "drawer", className: "focus-visible:ring-2", count: 1 },
  { component: "drawer", className: "focus-visible:ring-offset-0", count: 1 },
  { component: "split-view/split-view-separator", className: "focus-visible:ring-2", count: 1 },
  { component: "split-view/split-view-separator", className: "focus-visible:ring-offset-0", count: 1 },
  { component: "app-shell/app-shell-dock", className: "focus-visible:ring-2", count: 1 },
  { component: "app-shell/app-shell-dock", className: "focus-visible:ring-offset-0", count: 1 },
  { component: "code-editor", className: "focus-visible:ring-2", count: 1 },
  { component: "code-editor", className: "focus-visible:ring-inset", count: 1 },
] as const)

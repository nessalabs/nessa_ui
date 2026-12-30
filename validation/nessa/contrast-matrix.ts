export interface ContrastPair {
  foreground: string
  background: string
  minimum: number
  role: "normal-text" | "required-boundary" | "focus-source"
  // Translucent wash composited over `background` before measuring, for text
  // that stays visible on hover surfaces such as bg-accent/50 over the card.
  overlay?: { token: string; opacity: number }
}

export const contrastMatrix = Object.freeze([
  { foreground: "--foreground", background: "--background", minimum: 4.5, role: "normal-text" },
  { foreground: "--card-foreground", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--popover-foreground", background: "--popover", minimum: 4.5, role: "normal-text" },
  { foreground: "--primary-foreground", background: "--primary", minimum: 4.5, role: "normal-text" },
  { foreground: "--secondary-foreground", background: "--secondary", minimum: 4.5, role: "normal-text" },
  { foreground: "--muted-foreground", background: "--muted", minimum: 4.5, role: "normal-text" },
  { foreground: "--muted-foreground", background: "--background", minimum: 4.5, role: "normal-text" },
  { foreground: "--muted-foreground", background: "--popover", minimum: 4.5, role: "normal-text" },
  { foreground: "--accent-foreground", background: "--accent", minimum: 4.5, role: "normal-text" },
  { foreground: "--destructive-foreground", background: "--destructive", minimum: 4.5, role: "normal-text" },
  // A destructive row action keeps its label in the foreground colour on a
  // destructive wash (resting at 10%, deepening to 20% while it asks to be
  // confirmed, and 25% under the pointer then); only its icon is red.
  // Checked at the deepest wash, the one that costs the label the most
  // contrast, on both surfaces a list sits on.
  { foreground: "--foreground", background: "--background", overlay: { token: "--destructive", opacity: 0.25 }, minimum: 4.5, role: "normal-text" },
  { foreground: "--foreground", background: "--card", overlay: { token: "--destructive", opacity: 0.25 }, minimum: 4.5, role: "normal-text" },
  { foreground: "--input", background: "--background", minimum: 3, role: "required-boundary" },
  { foreground: "--border", background: "--background", minimum: 3, role: "required-boundary" },
  { foreground: "--ring", background: "--background", minimum: 3, role: "focus-source" },
  { foreground: "--ring", background: "--card", minimum: 3, role: "focus-source" },
  { foreground: "--ring", background: "--popover", minimum: 3, role: "focus-source" },
  { foreground: "--sidebar-foreground", background: "--sidebar", minimum: 4.5, role: "normal-text" },
  { foreground: "--sidebar-accent-foreground", background: "--sidebar-accent", minimum: 4.5, role: "normal-text" },
  { foreground: "--sidebar-ring", background: "--sidebar", minimum: 3, role: "focus-source" },
  { foreground: "--nessa-diff-addition", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-diff-addition", background: "--card", overlay: { token: "--accent", opacity: 0.5 }, minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-diff-deletion", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-diff-deletion", background: "--card", overlay: { token: "--accent", opacity: 0.5 }, minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-market-gain", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-market-gain", background: "--background", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-market-loss", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-market-loss", background: "--background", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-market-gain", background: "--popover", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-market-loss", background: "--popover", minimum: 4.5, role: "normal-text" },
  // A mini view's tone is written on the card and on its own wash, under a tile's icon and a toned button's label.
  { foreground: "--nessa-view-orange", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-view-orange", background: "--card", overlay: { token: "--nessa-view-orange", opacity: 0.26 }, minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-view-green", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-view-green", background: "--card", overlay: { token: "--nessa-view-green", opacity: 0.26 }, minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-view-blue", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-view-blue", background: "--card", overlay: { token: "--nessa-view-blue", opacity: 0.26 }, minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-view-red", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-view-red", background: "--card", overlay: { token: "--nessa-view-red", opacity: 0.26 }, minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-attention", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-attention", background: "--background", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-attention", background: "--popover", minimum: 4.5, role: "normal-text" },
  // Attention is also written on a side column's rows, plain and tinted as hovered or chosen.
  { foreground: "--nessa-attention", background: "--sidebar", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-attention", background: "--sidebar", overlay: { token: "--foreground", opacity: 0.08 }, minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-fast-mode-active", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-fast-mode-active", background: "--background", minimum: 4.5, role: "normal-text" },
  // The sent bubble's white text on the graphite chat accent, in both themes.
  { foreground: "--nessa-chat-rim-head", background: "--nessa-chat-accent", minimum: 4.5, role: "normal-text" },
  // And the other direction, which is the one that was missing: the accent is
  // also written *as* text — a back link, an annotation action, an activity
  // icon — and a token checked only as a background says nothing about that.
  // The ink is the step that has to survive it.
  { foreground: "--nessa-chat-accent-ink", background: "--background", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-chat-accent-ink", background: "--card", minimum: 4.5, role: "normal-text" },
  { foreground: "--nessa-chat-accent-ink", background: "--popover", minimum: 4.5, role: "normal-text" },
  // An undo control writes the ink on the accent wash.
  { foreground: "--nessa-chat-accent-ink", background: "--accent", minimum: 4.5, role: "normal-text" },
  // A page dot is a control drawn only in its colour, so it needs the 3:1 of
  // a boundary against the grounds a tab strip sits on.
  { foreground: "--muted-foreground", background: "--background", minimum: 3, role: "required-boundary" },
  { foreground: "--muted-foreground", background: "--card", minimum: 3, role: "required-boundary" },
] satisfies readonly ContrastPair[])

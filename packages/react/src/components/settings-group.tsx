"use client"

import * as React from "react"
import { LoaderCircle } from "lucide-react"

import { ContentLabelContext, ControlLabelContext } from "@/lib/control-label"
import { cn } from "@/lib/utils"

export interface SettingsGroupProps
  extends Omit<React.ComponentProps<"section">, "title"> {
  /** The group's heading, drawn small and muted above the card. */
  title?: React.ReactNode
  /** A quiet note under the card: what the group does, or how to enable it. */
  footnote?: React.ReactNode
  /** The rows, or any content, drawn inside the card. */
  children: React.ReactNode
  /**
   * Disables every row in the group at once, as `disabled` on each row
   * would. Say why with `disabledReason`.
   * @defaultValue false
   */
  disabled?: boolean
  /**
   * Why the group is unavailable — "Turn on linking to change these" —
   * written once above the card while `disabled` is set, and read as the
   * section's description.
   */
  disabledReason?: React.ReactNode
  /**
   * `card` holds the rows in a rounded, filled card; `flat` draws them on
   * the page with only the hairlines between them, for a surface that is
   * itself the page rather than a card on it.
   * @defaultValue "card"
   */
  surface?: "card" | "flat"
  /**
   * `critical` tints the card and its hairlines with the destructive colour,
   * for a group a person should read twice before turning on: a permission
   * that reaches past what the app was made for. It colours the card only;
   * the rows and their controls are unchanged. A flat group has no card to
   * tint, so it ignores the tone.
   * @defaultValue "default"
   */
  tone?: "default" | "critical"
}

/** Whether the enclosing group is disabled; a row folds it into its own. */
const SettingsGroupDisabledContext = /* @__PURE__ */ React.createContext(false)

/**
 * The card's border width, held on the section as `--settings-group-border`,
 * so the card and the text beside it read one value: the title, reason and
 * footnote are inset by it, and start where the row labels inside the
 * border start. A host that draws the card's edge another way sets the
 * variable to `0px` on the section.
 */
const edgeTextClassName = "px-[calc(--spacing(3.5)+var(--settings-group-border))]"

/** The inner radius of the group's card, so a tinted row meets its corners. */
const rowCornerClassName =
  "first:rounded-t-[calc(var(--radius)*1.5-1px)] last:rounded-b-[calc(var(--radius)*1.5-1px)]"

/**
 * A titled card of settings rows: a small heading, one card holding the rows
 * with hairlines between them, and an optional footnote below. When it has a
 * title, the section is named by it. `surface="flat"` drops the card and
 * keeps the hairlines.
 */
function SettingsGroup({
  title,
  footnote,
  disabled = false,
  disabledReason,
  surface = "card",
  tone = "default",
  className,
  children,
  ...props
}: SettingsGroupProps) {
  const critical = surface === "card" && tone === "critical"
  const titleId = React.useId()
  const reasonId = React.useId()
  const showsReason = disabled && disabledReason !== undefined
  return (
    <section
      data-slot="settings-group"
      data-disabled={disabled || undefined}
      data-settings-surface={surface}
      data-tone={critical ? "critical" : undefined}
      aria-labelledby={title !== undefined ? titleId : undefined}
      aria-describedby={showsReason ? reasonId : undefined}
      className={cn(
        "flex flex-col gap-2 font-sans",
        surface === "card" ? "[--settings-group-border:1px]" : "[--settings-group-border:0px]",
        className,
      )}
      {...props}
    >
      {title !== undefined ? (
        <h2
          id={titleId}
          data-slot="settings-group-title"
          className={cn("m-0 nessa-text-2 font-medium text-muted-foreground", edgeTextClassName)}
        >
          {title}
        </h2>
      ) : null}
      {showsReason ? (
        <p
          id={reasonId}
          data-slot="settings-group-reason"
          className={cn("m-0 nessa-text-2 text-muted-foreground", edgeTextClassName)}
        >
          {disabledReason}
        </p>
      ) : null}
      <div
        data-slot="settings-group-card"
        className={cn(
          "flex flex-col text-card-foreground [&>[data-slot=settings-row]+[data-slot=settings-row]]:border-t [&>[data-slot=settings-row]+[data-slot=settings-row]]:border-hairline",
          surface === "card" &&
            "rounded-xl border-solid border-hairline [border-width:var(--settings-group-border)] bg-card",
          critical &&
            "border-destructive/32 bg-destructive/10 [&>[data-slot=settings-row]+[data-slot=settings-row]]:border-destructive/32",
        )}
      >
        <SettingsGroupDisabledContext.Provider value={disabled}>
          {children}
        </SettingsGroupDisabledContext.Provider>
      </div>
      {footnote !== undefined ? (
        <p
          data-slot="settings-group-footnote"
          className={cn("m-0 nessa-text-2 text-muted-foreground", edgeTextClassName)}
        >
          {footnote}
        </p>
      ) : null}
    </section>
  )
}

export interface SettingsRowProps
  extends Omit<React.ComponentProps<"div">, "children"> {
  /** The setting's name. A control in the row with no name of its own takes this one. */
  label: React.ReactNode
  /** A line under the label: what the setting does, or its current state. */
  detail?: React.ReactNode
  /** Drawn before the label — an icon or a small tile. */
  leading?: React.ReactNode
  /** Drawn at the end of the row — a switch, a button, a value. */
  control?: React.ReactNode
  /**
   * Content under the row's label line, full width — a fingerprint to
   * compare, an inline error, a button beside that error. It stays inside
   * the row, and a disabled row disables the controls in it.
   */
  children?: React.ReactNode
  /**
   * Disables every control in the row, the one at the end and any passed as
   * children: they are dimmed, skipped by Tab, and read as unavailable, as
   * a disabled fieldset makes them.
   */
  disabled?: boolean
  /**
   * Marks the row as a search result: a soft wash over the row, so a
   * setting found by search stands out where it lives. Scrolling to it is
   * the host's.
   * @defaultValue false
   */
  found?: boolean
  /**
   * Marks a change as being applied: a small spinner beside the control and
   * `aria-busy` on the row. The spinner is decorative, so to assistive
   * technology the state is `aria-busy` alone, which most screen readers do
   * not announce — say it in `detail` ("Applying…") when it matters. The
   * control stays as the host left it; disable it too if a second change
   * must wait.
   * @defaultValue false
   */
  pending?: boolean
}

/**
 * One line in a `SettingsGroup`: a label with an optional detail line, an
 * optional leading mark, and a control at the end. Anything passed as
 * children sits under the label, so a row can carry a fingerprint, an
 * inline message or a `Choices` control without leaving the card. A
 * `Choices` there is named by the row's label; anything else keeps its own
 * name.
 *
 * `data-found`, `data-pending` and `aria-busy` are written after the props
 * passed through, so they always reflect `found` and `pending`.
 */
function SettingsRow({
  label,
  detail,
  leading,
  control,
  children,
  disabled: ownDisabled = false,
  found = false,
  pending = false,
  className,
  ...props
}: SettingsRowProps) {
  const labelId = React.useId()
  const disabled = React.useContext(SettingsGroupDisabledContext) || ownDisabled
  return (
    <div
      data-slot="settings-row"
      data-disabled={disabled || undefined}
      className={cn(
        "flex flex-col gap-2 px-3.5 py-2.5",
        // The wash fades in, so a row a search lands on arrives rather than blinks.
        found &&
          cn(
            rowCornerClassName,
            "bg-foreground/(--nessa-state-hover-strong) transition-[background-color] [transition-duration:var(--nessa-motion-duration-slow)] [transition-timing-function:var(--nessa-motion-easing-standard)]",
            // Forced colours drop the wash; an inset outline marks the match.
            "forced-colors:outline-1 forced-colors:outline-solid forced-colors:-outline-offset-1",
          ),
        className,
      )}
      {...props}
      data-found={found || undefined}
      data-pending={pending || undefined}
      aria-busy={pending || undefined}
    >
      <div className="flex min-h-7 items-center gap-3.5">
        {leading !== undefined ? (
          <span data-slot="settings-row-leading" className="flex shrink-0">
            {leading}
          </span>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span id={labelId} data-slot="settings-row-label" className="nessa-text-4 text-foreground">
            {label}
          </span>
          {detail !== undefined ? (
            <span data-slot="settings-row-detail" className="nessa-text-2 text-muted-foreground">
              {detail}
            </span>
          ) : null}
        </div>
        {pending ? (
          <LoaderCircle
            aria-hidden="true"
            data-slot="settings-row-pending"
            className="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
          />
        ) : null}
        {control !== undefined ? (
          <fieldset
            data-slot="settings-row-control"
            disabled={disabled}
            className={cn(
              "m-0 flex min-w-0 shrink-0 items-center gap-2 border-0 p-0",
              disabled && "opacity-50",
            )}
          >
            <ControlLabelContext.Provider value={labelId}>
              {withRowLabel(control, labelId)}
            </ControlLabelContext.Provider>
          </fieldset>
        ) : null}
      </div>
      {children !== undefined ? (
        disabled ? (
          <fieldset
            disabled
            data-slot="settings-row-content"
            className="m-0 min-w-0 border-0 p-0 opacity-50"
          >
            <ContentLabelContext.Provider value={labelId}>{children}</ContentLabelContext.Provider>
          </fieldset>
        ) : (
          <div data-slot="settings-row-content">
            <ContentLabelContext.Provider value={labelId}>{children}</ContentLabelContext.Provider>
          </div>
        )
      ) : null}
    </div>
  )
}

type LabelableProps = {
  children?: React.ReactNode
  "aria-label"?: string
  "aria-labelledby"?: string
}

/** Host elements whose accessible name is their own text. */
const NAMED_BY_TEXT = new Set(["a", "button", "summary"])

function hasOwnName(props: LabelableProps): boolean {
  return props["aria-label"] !== undefined || props["aria-labelledby"] !== undefined
}

function hasTextContent(node: React.ReactNode): boolean {
  if (typeof node === "string") return node.trim() !== ""
  if (typeof node === "number") return true
  if (Array.isArray(node)) return node.some(hasTextContent)
  if (React.isValidElement<LabelableProps>(node)) return hasTextContent(node.props.children)
  return false
}

/**
 * Points a control that carries no name of its own at the row's label.
 * A button or link that already says something keeps that name. A checkbox,
 * switch, input, or native select does not, so it takes the row's — at the
 * row, where the label is known, rather than only inside controls that
 * happen to read the label context.
 */
/**
 * Clones a wrapper with its children labelled, keeping them as the siblings
 * they were written as. Passed as one array, they would read as a list, and
 * every child written side by side in JSX would need a key.
 */
function relabelChildren(
  node: React.ReactElement<LabelableProps>,
  labelId: string,
): React.ReactNode {
  const children = node.props.children
  return Array.isArray(children)
    ? React.cloneElement(node, {}, ...children.map((child) => withRowLabel(child, labelId)))
    : React.cloneElement(node, {}, withRowLabel(children, labelId))
}

function withRowLabel(node: React.ReactNode, labelId: string): React.ReactNode {
  if (Array.isArray(node)) return node.map((child) => withRowLabel(child, labelId))
  if (!React.isValidElement<LabelableProps>(node)) return node
  if (node.type === React.Fragment) return relabelChildren(node, labelId)

  const props = node.props
  if (hasOwnName(props)) return node

  if (typeof node.type === "string") {
    const tag = node.type
    if (NAMED_BY_TEXT.has(tag) && hasTextContent(props.children)) return node
    if (tag === "input" || tag === "select" || tag === "textarea" || tag === "button") {
      return React.cloneElement(node, { "aria-labelledby": labelId })
    }
    return relabelChildren(node, labelId)
  }

  // A component that renders its children, such as Button, already has a name.
  if (hasTextContent(props.children)) return node
  return React.cloneElement(node, { "aria-labelledby": labelId })
}

export { SettingsGroup, SettingsRow }

"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

export interface DocumentToolButtonProps extends Omit<React.ComponentProps<"button">, "type"> {
  /** Names the tool for assistive technology and its hover title. */
  label: string
  /** Sizes the button to its content, for a tool with a word or a caret beside its icon. */
  wide?: boolean
}

/** A DocumentEditor toolbar button, for host actions placed with toolbarEnd. */
export function DocumentToolButton({ label, wide, className, children, ...props }: DocumentToolButtonProps) {
  return <button {...props} type="button" className={cn("nessa-document-tool", className)} data-wide={wide || undefined}
    aria-label={label} title={props.title ?? label}>{children}</button>
}

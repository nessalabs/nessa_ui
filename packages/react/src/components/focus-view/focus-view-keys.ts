export type FocusViewCommand = "toggleSidebar" | "toggleSideChat"

export interface FocusViewKey {
  code: string
  altKey: boolean
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
}

export interface FocusViewKeyContext {
  sidebar: boolean
  sideChat: boolean
}

export const focusViewShortcuts: Readonly<Record<FocusViewCommand, string>> = {
  toggleSidebar: "Alt+Meta+S",
  toggleSideChat: "Alt+Meta+C",
}

export function focusViewCommand(key: FocusViewKey, context: FocusViewKeyContext): FocusViewCommand | null {
  if (!key.altKey || !key.metaKey || key.ctrlKey || key.shiftKey) return null
  if (key.code === "KeyS" && context.sidebar) return "toggleSidebar"
  if (key.code === "KeyC" && context.sideChat) return "toggleSideChat"
  return null
}

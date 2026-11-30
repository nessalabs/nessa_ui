export interface FileTabs {
  open: readonly string[]
  active: string | null
}

export function openFileTab(tabs: FileTabs, id: string): FileTabs {
  if (tabs.open.includes(id)) return tabs.active === id ? tabs : { ...tabs, active: id }
  return { open: [...tabs.open, id], active: id }
}

export function activateFileTab(tabs: FileTabs, id: string): FileTabs {
  if (!tabs.open.includes(id) || tabs.active === id) return tabs
  return { ...tabs, active: id }
}

function neighbour(open: readonly string[], removedAt: number): string | null {
  if (open.length === 0) return null
  return open[Math.min(removedAt, open.length - 1)] ?? null
}

export function closeFileTab(tabs: FileTabs, id: string): FileTabs {
  const at = tabs.open.indexOf(id)
  if (at < 0) return tabs
  const open = tabs.open.filter((each) => each !== id)
  return { open, active: tabs.active === id ? neighbour(open, at) : tabs.active }
}

export function pruneFileTabs(tabs: FileTabs, ids: ReadonlySet<string>): FileTabs {
  if (tabs.open.every((id) => ids.has(id))) return tabs
  let next = tabs
  for (const id of tabs.open) if (!ids.has(id)) next = closeFileTab(next, id)
  return next
}

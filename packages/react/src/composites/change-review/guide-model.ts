import type { ChangedFile, ChangeGuide } from "@/lib/change-types"

export interface GuideFile {
  file: ChangedFile
  lines?: { start: number; end: number }
}

export interface GuideGroup {
  label: string
  files: GuideFile[]
}

export interface ShownPart {
  kind: "core" | "smaller"
  title: string
  body: string
  files: GuideFile[]
  groups: GuideGroup[] | null
}

export interface ShownGuide {
  overview: ChangeGuide["overview"]
  parts: ShownPart[]
  stale: boolean
}

export const notInGuideLabel = "Not in the guide"
export const smallerTitle = "Smaller changes"

/**
 * The guide as the view shows it against the current file list: references
 * to files no longer in the change are dropped, every changed file shows
 * exactly once (where the guide first names it), groups sharing a label
 * merge, changed files the guide never names are listed under
 * Smaller changes as "Not in the guide", and a stale guide's line ranges are
 * ignored so whole files show.
 */
function shownGuide(guide: ChangeGuide, files: readonly ChangedFile[], stale: boolean): ShownGuide {
  const byPath = new Map(files.map((file) => [file.path, file]))
  const named = new Set<string>()
  const resolve = (refs: readonly { path: string; lines?: { start: number; end: number } }[]) => {
    const out: GuideFile[] = []
    for (const ref of refs) {
      const file = byPath.get(ref.path)
      if (file === undefined || named.has(ref.path)) continue
      named.add(ref.path)
      out.push(stale || ref.lines === undefined ? { file } : { file, lines: ref.lines })
    }
    return out
  }
  const parts: ShownPart[] = guide.parts.map((part) => ({
    kind: "core",
    title: part.title,
    body: part.body,
    files: resolve(part.files),
    groups: null,
  }))
  const byLabel = new Map<string, GuideFile[]>()
  const addGroup = (label: string, entries: GuideFile[]) => {
    if (entries.length > 0) byLabel.set(label, [...(byLabel.get(label) ?? []), ...entries])
  }
  for (const group of guide.smaller?.groups ?? []) addGroup(group.label, resolve(group.files))
  addGroup(notInGuideLabel, files.filter((file) => !named.has(file.path)).map((file) => ({ file })))
  const groups: GuideGroup[] = [...byLabel].map(([label, entries]) => ({ label, files: entries }))
  if (groups.length > 0) {
    parts.push({
      kind: "smaller",
      title: smallerTitle,
      body: guide.smaller?.summary ?? "",
      files: groups.flatMap((group) => group.files),
      groups,
    })
  }
  return { overview: guide.overview, parts, stale }
}

export { shownGuide }

import type { ChangedFile, ChangeGuide } from "@/lib/change-types"

export interface GuideFile {
  file: ChangedFile
  lines?: { start: number; end: number }
}

export interface GuideGroup {
  label: string
  files: GuideFile[]
  /** The last group: every changed file the guide does not name, in path order. */
  rest: boolean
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
 * merge, changed files the guide never names are listed in path order as
 * the last group of Smaller changes (under the guide's `rest` label, or "Not
 * in the guide" when it has none or is stale), and a stale guide's line
 * ranges are ignored so whole files show.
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
  const groups: GuideGroup[] = [...byLabel].map(([label, entries]) => ({ label, files: entries, rest: false }))
  const unnamed = files
    .filter((file) => !named.has(file.path))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((file) => ({ file }))
  if (unnamed.length > 0) {
    const label = !stale && guide.smaller?.rest !== undefined ? guide.smaller.rest.label : notInGuideLabel
    groups.push({ label, files: unnamed, rest: true })
  }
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

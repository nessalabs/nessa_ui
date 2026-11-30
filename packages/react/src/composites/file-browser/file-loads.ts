export interface FileSource {
  id: string
  path: string
  mimeType: string
  size: number
  version: string
}

export type FileLoad =
  | { state: "loading"; request: number; signature: string }
  | { state: "ready"; request: number; signature: string; file: File }
  | { state: "error"; request: number; signature: string; message: string }

export interface FileLoads {
  next: number
  byId: ReadonlyMap<string, FileLoad>
}

export const emptyFileLoads: FileLoads = { next: 1, byId: new Map() }

export function fileSignature(source: FileSource): string {
  return JSON.stringify([source.path, source.mimeType, source.size, source.version])
}

export function requestFileLoad(
  loads: FileLoads,
  source: FileSource,
  retry = false,
): { loads: FileLoads; request: number | null } {
  const signature = fileSignature(source)
  const current = loads.byId.get(source.id)
  if (current && current.signature === signature && (current.state !== "error" || !retry)) {
    return { loads, request: null }
  }
  const request = loads.next
  const byId = new Map(loads.byId)
  byId.set(source.id, { state: "loading", request, signature })
  return { loads: { next: request + 1, byId }, request }
}

export type FileLoadOutcome = { ok: true; file: File } | { ok: false; message: string }

export function settleFileLoad(loads: FileLoads, id: string, request: number, outcome: FileLoadOutcome): FileLoads {
  const current = loads.byId.get(id)
  if (!current || current.state !== "loading" || current.request !== request) return loads
  const byId = new Map(loads.byId)
  byId.set(
    id,
    outcome.ok
      ? { state: "ready", request, signature: current.signature, file: outcome.file }
      : { state: "error", request, signature: current.signature, message: outcome.message },
  )
  return { ...loads, byId }
}

export function retainFileLoads(loads: FileLoads, sources: readonly FileSource[]): FileLoads {
  const signatures = new Map(sources.map((source) => [source.id, fileSignature(source)]))
  let changed = false
  const byId = new Map<string, FileLoad>()
  for (const [id, load] of loads.byId) {
    if (signatures.get(id) === load.signature) byId.set(id, load)
    else changed = true
  }
  return changed ? { ...loads, byId } : loads
}

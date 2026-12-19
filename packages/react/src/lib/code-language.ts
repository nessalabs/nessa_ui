const shellCommands =
  /^(\$ |#!\/|(sudo |npm|npx|pnpm|yarn|bun|git|cd|ls|cat|curl|wget|cargo|rustup|node|deno|python3?|pip3?|uv|bash|sh|zsh|make|docker|kubectl|gh|brew|apt(-get)?|export|echo|mkdir|rm|cp|mv|chmod|grep|sed|awk|tar|ssh)\b)/

function pythonDefinition(line: string): boolean {
  const head = /^(def|class|async def) [A-Za-z_]/.exec(line)
  return head !== null && line.trimEnd().endsWith(":")
}

export function guessCodeLanguage(code: string): string | undefined {
  const text = code.trim()
  if (text === "") return undefined
  if (/^[[{]/.test(text)) {
    try {
      JSON.parse(text)
      return "json"
    } catch {}
  }
  const lines = text.split("\n").filter((line) => line.trim() !== "")
  const keyed = lines.filter((line) => /^\s*"[^"\n]+"\s*:/.test(line)).length
  if (keyed > 0 && keyed * 2 >= lines.length) return "json"
  if (/^\s*<(!doctype|html|head|body|div|span|svg|template|section)\b/i.test(text))
    return "html"
  if (lines.some(pythonDefinition) || /^from [\w.]+ import /m.test(text)) return "python"
  if (
    /^(import .+ from |export (?![A-Za-z_]\w*=)|interface |type \w+ =)/m.test(text) ||
    /\b(const|let) \w+(: [\w<>[\]| ]+)? = /.test(text) ||
    /=> \{/.test(text)
  )
    return "typescript"
  if (/^(import \w+|print\()/m.test(text)) return "python"
  if (lines.every((line) => shellCommands.test(line.trim()) || /^\s*(#|\\|-)/.test(line)))
    return "bash"
  if (/^[\w-]+:( |$)/m.test(text) && lines.every((line) => /^(\s*[\w-]+:|\s*- |\s*#)/.test(line)))
    return "yaml"
  return undefined
}

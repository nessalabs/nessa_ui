import * as React from "react"
import { createFileTreeIconResolver, getBuiltInSpriteSheet } from "@pierre/trees"

import { cn } from "@/lib/utils"

type FileIconHue =
  | "blue"
  | "cyan"
  | "gray"
  | "green"
  | "indigo"
  | "mauve"
  | "orange"
  | "pink"
  | "purple"
  | "red"
  | "teal"
  | "vermilion"
  | "yellow"

const hueByToken: Readonly<Record<string, FileIconHue>> = {
  astro: "purple",
  babel: "yellow",
  bash: "green",
  biome: "blue",
  bootstrap: "indigo",
  browserslist: "yellow",
  bun: "mauve",
  c: "blue",
  claude: "orange",
  cpp: "blue",
  css: "indigo",
  database: "purple",
  default: "gray",
  docker: "blue",
  eslint: "indigo",
  git: "vermilion",
  go: "cyan",
  graphql: "pink",
  html: "orange",
  image: "pink",
  javascript: "yellow",
  json: "orange",
  markdown: "green",
  mcp: "teal",
  npm: "red",
  oxc: "cyan",
  postcss: "red",
  prettier: "teal",
  python: "blue",
  react: "cyan",
  ruby: "red",
  rust: "orange",
  sass: "pink",
  svelte: "red",
  svg: "orange",
  svgo: "green",
  swift: "orange",
  table: "teal",
  tailwind: "cyan",
  terraform: "indigo",
  text: "gray",
  typescript: "blue",
  vite: "purple",
  vscode: "blue",
  vue: "green",
  wasm: "indigo",
  webpack: "blue",
  yml: "red",
  zig: "orange",
  zip: "orange",
}

const hueClassName: Readonly<Record<FileIconHue, string>> = {
  blue: "text-[var(--nessa-file-icon-blue)]",
  cyan: "text-[var(--nessa-file-icon-cyan)]",
  gray: "text-[var(--nessa-file-icon-gray)]",
  green: "text-[var(--nessa-file-icon-green)]",
  indigo: "text-[var(--nessa-file-icon-indigo)]",
  mauve: "text-[var(--nessa-file-icon-mauve)]",
  orange: "text-[var(--nessa-file-icon-orange)]",
  pink: "text-[var(--nessa-file-icon-pink)]",
  purple: "text-[var(--nessa-file-icon-purple)]",
  red: "text-[var(--nessa-file-icon-red)]",
  teal: "text-[var(--nessa-file-icon-teal)]",
  vermilion: "text-[var(--nessa-file-icon-vermilion)]",
  yellow: "text-[var(--nessa-file-icon-yellow)]",
}

interface FileIconGlyph {
  token: string
  viewBox: string
  body: string
}

let resolver: ReturnType<typeof createFileTreeIconResolver> | null = null
let symbols: ReadonlyMap<string, { viewBox: string; body: string }> | null = null

function readSymbols(sheet: string) {
  const found = new Map<string, { viewBox: string; body: string }>()
  for (const match of sheet.matchAll(/<symbol\s+id="([^"]+)"\s+viewBox="([^"]+)"\s*>([\s\S]*?)<\/symbol>/g)) {
    found.set(match[1]!, { viewBox: match[2]!, body: match[3]!.trim() })
  }
  return found
}

function fileIconGlyph(path: string): FileIconGlyph {
  resolver ??= createFileTreeIconResolver()
  symbols ??= readSymbols(getBuiltInSpriteSheet("complete"))
  const resolved = resolver.resolveIcon("file-tree-icon-file", path)
  const symbol = symbols.get(resolved.name) ?? symbols.get("file-tree-icon-file")!
  return {
    token: resolved.token ?? "default",
    viewBox: resolved.viewBox ?? symbol.viewBox,
    body: symbol.body,
  }
}

function fileIconHue(path: string): FileIconHue {
  return hueByToken[fileIconGlyph(path).token] ?? "gray"
}

export interface FileIconProps extends Omit<React.ComponentProps<"svg">, "children" | "viewBox"> {
  path: string
}

function FileIcon({ path, className, ...props }: FileIconProps) {
  const glyph = fileIconGlyph(path)
  const hue = hueByToken[glyph.token] ?? "gray"
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-slot="file-icon"
      data-icon-token={glyph.token}
      viewBox={glyph.viewBox}
      className={cn("size-4 shrink-0", hueClassName[hue], className)}
      dangerouslySetInnerHTML={{ __html: glyph.body }}
      {...props}
    />
  )
}

function fileIconFor(path: string, className?: string): React.ReactElement {
  return <FileIcon path={path} className={className} />
}

export { FileIcon, fileIconFor, fileIconHue, type FileIconHue }

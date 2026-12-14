import remarkGfm from "remark-gfm"

export interface SoftBreakNode {
  type: string
  value?: string
  children?: SoftBreakNode[]
}

const lineEndingUnit = /[\r\n]/g

export function softened(text: string) {
  return text.replace(lineEndingUnit, " ")
}

export function softenLineEndings(node: SoftBreakNode): void {
  if (node.type === "text" && node.value !== undefined) node.value = softened(node.value)
  node.children?.forEach(softenLineEndings)
}

export function remarkSoftBreaks() {
  return softenLineEndings
}

export const documentRemarkPlugins = [remarkGfm, remarkSoftBreaks]

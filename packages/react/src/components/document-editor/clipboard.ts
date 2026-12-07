import { deserializeHtml, type Descendant, type SlateEditor, type TElement } from "platejs"

export const MAX_SPREADSHEET_CELLS = 10_000

/** Reads rectangular TSV, including quoted cells and blank trailing cells. */
function readTabSeparatedRows(text: string) {
  if (!text.includes('\t')) return;
  const rows: string[][] = [];
  const input = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let cells = 0;
  for (let index = 0; index < input.length; index++) {
    const character = input[index];
    const next = input[index + 1];
    if (quoted) {
      if (character === '"' && next === '"') {
        cell += '"';
        index++;
      } else if (character === '"' && (next === '\t' || next === '\n' || next === undefined)) {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && (index === 0 || input[index - 1] === '\t' || input[index - 1] === '\n')) {
      quoted = true;
    } else if (character === '\t' || character === '\n') {
      if (++cells >= MAX_SPREADSHEET_CELLS) return 'too-large' as const;
      row.push(cell);
      cell = '';
      if (character === '\n') {
        rows.push(row);
        row = [];
      }
    } else {
      cell += character;
    }
  }
  if (quoted) return;
  row.push(cell);
  rows.push(row);
  const columns = rows[0].length;
  if (columns > 1 && rows.every(cells => cells.length === columns) && rows.some(cells => cells.some(Boolean))) return rows;
}

/** Projects clipboard DOM to text, supported marks, and safe links. */
function readInline(nodes: NodeListOf<ChildNode>, marks: Record<string, true> = {}): Descendant[] {
  const content: Descendant[] = []
  let previousBlock = false
  for (const node of nodes) {
    const element = node.nodeType === 1 ? node as HTMLElement : undefined
    if (element?.matches("script, style, template, iframe")) continue
    const block = element?.matches("div, p, li, blockquote") ?? false
    const kind = element?.matches("strong,b") ? "bold" : element?.matches("em,i") ? "italic" : element?.matches("s,del") ? "strikethrough" : undefined
    const leaves = node.nodeType === 3 ? [{ text: node.textContent ?? "", ...marks }]
      : element?.localName === "br" ? [{ text: "\n", ...marks }]
      : element ? readInline(element.childNodes, kind ? { ...marks, [kind]: true } : marks) : []
    if (!leaves.length || !element && previousBlock && !(node.textContent ?? "").trim()) continue
    if ((block || previousBlock) && content.length) content.push({ text: "\n" })
    const href = element?.localName === "a" ? element.getAttribute("href") : undefined
    if (href && /^https?:\/\//i.test(href)) content.push({ type: "a", url: href, children: leaves })
    else for (const leaf of leaves) content.push(leaf)
    previousBlock = block
  }
  return content
}

function cellNode(type: "th" | "td", children: Descendant[] = []): TElement {
  const paragraphs: TElement[] = []
  let line: Descendant[] = []
  function finishLine() {
    paragraphs.push({ type: "p", children: line.length ? line : [{ text: "" }] })
    line = []
  }
  for (const child of children) {
    if (typeof child.text !== "string" || !child.text.includes("\n")) {
      line.push(child)
      continue
    }
    child.text.split("\n").forEach((text, index) => {
      if (index) finishLine()
      if (text) line.push({ ...child, text })
    })
  }
  finishLine()
  return { type, children: paragraphs }
}

/** Expands merged cells into blank positions so columns survive a GFM round trip. */
function readHtmlTable(table: HTMLTableElement, available: number): { node: TElement; size: number } | "too-large" | undefined {
  const height = table.rows.length
  if (!height) return
  if (height > available) return "too-large"
  const maxWidth = Math.floor(available / height)
  const occupied = Array.from({ length: height }, () => [] as (HTMLTableCellElement | null | undefined)[])
  let width = 0
  for (let rowIndex = 0; rowIndex < height; rowIndex++) {
    const row = table.rows[rowIndex]
    let column = 0
    for (const cell of row.cells) {
      while (occupied[rowIndex][column] !== undefined) column++
      const endColumn = column + cell.colSpan
      if (endColumn > maxWidth) return "too-large"
      const endRow = Math.min(height, rowIndex + (cell.rowSpan || (row.parentElement as HTMLTableSectionElement).rows.length - row.sectionRowIndex))
      for (let y = rowIndex; y < endRow; y++) {
        for (let x = column; x < endColumn; x++) {
          if (occupied[y][x] === undefined) occupied[y][x] = null
        }
      }
      occupied[rowIndex][column] = cell
      width = Math.max(width, endColumn)
      column = endColumn
    }
  }
  if (!width) return
  const children = occupied.map((row, y) => {
    const isHeader = y === 0 && row.some(cell => cell?.localName === "th")
    return { type: "tr", children: Array.from({ length: width }, (_, x) => {
      const cell = row[x]
      const type = cell?.localName === "th" || !cell && isHeader ? "th" : "td"
      return cellNode(type, cell ? readInline(cell.childNodes) : undefined)
    }) }
  })
  return { node: { type: "table", children }, size: height * width }
}

/** Converts spreadsheets and keeps rich document blocks around pasted tables. */
export function spreadsheetFragment(editor: SlateEditor, data: DataTransfer): Descendant[] | "too-large" | undefined {
  if (data.getData("application/x-slate-fragment")) return
  const html = data.getData("text/html")
  if (/<table[\s>]/i.test(html)) {
    const container = document.createElement("template")
    container.innerHTML = html
    const contents = container.content
    contents.querySelectorAll("style, script, template, meta, link, iframe, object, embed").forEach(node => node.remove())
    const tables = Array.from(contents.querySelectorAll("table")).filter(table => !table.parentElement?.closest("table"))
    if (!tables.length) return
    let available = MAX_SPREADSHEET_CELLS
    const range = document.createRange()
    range.selectNodeContents(contents)
    const fragment: Descendant[] = []
    function appendRichContent() {
      const wrapper = document.createElement("div")
      wrapper.append(range.cloneContents())
      if (wrapper.textContent?.trim() || wrapper.querySelector("img, hr")) {
        for (const node of deserializeHtml(editor, { element: wrapper })) fragment.push(node)
      }
    }
    for (const table of tables) {
      const result = readHtmlTable(table, available)
      if (result === "too-large") return result
      range.setEndBefore(table)
      appendRichContent()
      if (result) {
        available -= result.size
        fragment.push(result.node)
      }
      range.setStartAfter(table)
    }
    range.setEnd(contents, contents.childNodes.length)
    appendRichContent()
    return fragment.length ? fragment : undefined
  }
  const rows = readTabSeparatedRows(data.getData("text/plain"))
  if (!rows) return
  if (rows === "too-large") return rows
  return [{ type: "table", children: rows.map(row => ({
    type: "tr", children: row.map(text => cellNode("td", [{ text }])),
  })) }]
}

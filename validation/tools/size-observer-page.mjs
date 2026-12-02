// The page side of measure-size-observer.ts: a large page with the observer's
// real subscribers, and the hot-path workloads the issue names.
import { observeSize } from "../../packages/react/src/lib/size-observer.ts"

const ROWS = 3000
const SUBSCRIBERS = 24

function contentBox(element) {
  const css = getComputedStyle(element)
  return (
    element.clientWidth -
    parseFloat(css.paddingLeft) +
    element.clientHeight -
    parseFloat(css.paddingTop)
  )
}

// Attributes the workloads flip are styled on, as a kit's variants are, so a
// flip restyles what it would in an app.
const style = document.createElement("style")
style.textContent = `
  .row { padding: 2px 6px; font: 13px/1.4 system-ui }
  .row[aria-selected="true"] { background: #eef; font-weight: 600 }
  button[aria-pressed="true"] { font-weight: 600; background: #ddd }
`
document.head.append(style)

const list = document.createElement("div")
list.setAttribute("role", "listbox")
list.style.cssText = "height: 600px; overflow: auto; padding: 4px"
for (let i = 0; i < ROWS; i += 1) {
  const row = document.createElement("div")
  row.setAttribute("role", "option")
  row.setAttribute("aria-selected", "false")
  row.className = "row"
  row.textContent = `Row ${i} — a conversation title long enough to wrap now and then`
  list.append(row)
}
const editor = document.createElement("div")
editor.contentEditable = "true"
editor.style.cssText = "min-height: 24px; padding: 4px"
editor.textContent = "Draft"
const panels = []
for (let i = 0; i < SUBSCRIBERS - 1; i += 1) {
  const panel = document.createElement("div")
  panel.style.cssText = "padding: 4px; display: inline-block"
  panel.innerHTML = `<button aria-pressed="false">Toggle ${i}</button>`
  panels.push(panel)
}
document.body.append(editor, list, ...panels)

let reports = 0
const stops = []
window.__subscribe = () => {
  // The list, the editor and the small controls each have a subscriber, as a
  // transcript, a composer and a toolbar of segmented controls would.
  for (const element of [list, editor, ...panels].slice(0, SUBSCRIBERS)) {
    stops.push(
      observeSize(element, () => {
        reports += 1
        contentBox(element)
      }),
    )
  }
}

const workloads = {
  // An attribute that changes no size, once per frame: hover, selection,
  // aria-busy while streaming.
  hover: (frame) => {
    const row = list.children[frame % ROWS]
    const previous = list.children[(frame + ROWS - 1) % ROWS]
    previous.setAttribute("aria-selected", "false")
    row.setAttribute("aria-selected", "true")
  },
  // One character typed per frame into the composer.
  typing: (frame) => {
    editor.firstChild.appendData(frame % 40 === 0 ? " " : "a")
  },
  // Streaming: a word appended to the last row every frame.
  streaming: () => {
    list.lastChild.append(" word")
  },
  // A toolbar toggle pressed every frame.
  toggling: (frame) => {
    const button = panels[frame % panels.length].firstChild
    button.setAttribute(
      "aria-pressed",
      button.getAttribute("aria-pressed") === "true" ? "false" : "true",
    )
  },
}

window.__run = (name, frames) =>
  new Promise((resolve) => {
    reports = 0
    let frame = 0
    const tick = () => {
      if (frame === frames) {
        // One more frame so the last report has flushed.
        requestAnimationFrame(() => resolve(reports))
        return
      }
      workloads[name](frame)
      frame += 1
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })

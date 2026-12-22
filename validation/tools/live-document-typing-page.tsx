/** The page that `type-live-document.ts` drives: one document in the windows of two people, and a third who writes on demand. */
import * as React from "react"
import { createRoot, type Root } from "react-dom/client"

import { MemoryRoom, MemoryWriter } from "../../packages/react/src/components/document-editor/live/memory-session"
import { LiveDocumentEditor, type LiveDocumentEditorHandle } from "../../packages/react/src/components/live-document-editor"

const person = (id: string) => ({ key: id, id, name: id, kind: "person" as const })
const marks = ["strong", "em", "del,s", "code", "a"]

let root: Root | undefined
let room: MemoryRoom
let writer: MemoryWriter
const mine = React.createRef<LiveDocumentEditorHandle>()

const field = (id: string) => document.querySelector<HTMLElement>(`#${id} [data-slate-editor]`)!

/** Reads the letters a text node shows, without what the editor puts there for the browser: marks for a caret, and a second line break after one at the end. */
const lettersOf = ({ textContent, parentElement }: Node) => textContent!.replace(/\ufeff/g, "").replace(/\n\n$/, parentElement!.closest("[data-slate-leaf]")?.parentElement?.nextSibling ? "$&" : "\n")

/** Tells what someone sees of each paragraph, leaving out those without words, and whether a space is bold. A numbered list counts anew below a paragraph without words, so numbers are left out while there is one. */
function seen(id: string) {
  const counts = !Array.from(field("mine").children).some(block => !block.textContent!.replace(/\ufeff/g, "").trim() && !block.querySelector("ol,ul,img,hr"))
  return Array.from(field(id).children, element => {
    const block = element as HTMLElement
    const letters: [string, string][] = []
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const { parentElement } = walker.currentNode
      if (parentElement!.closest("[contenteditable=false]")) continue
      const kind = marks.filter(mark => parentElement!.closest(mark)).join()
      for (const letter of lettersOf(walker.currentNode)) letters.push([letter, letter.trim() ? kind : ""])
    }
    const list = block.querySelector("ol") ? `${counts ? block.querySelector("ol")!.start : "n"}.` : block.querySelector("ul") ? "-" : ""
    const box = block.querySelector<HTMLElement>("[role=checkbox]")?.ariaChecked ?? ""
    const depth = block.style.marginLeft || block.querySelector<HTMLElement>("[style*=margin]")?.style.marginLeft || ""
    const words = letters.reduce((all, [letter, kind], index) => all + (index && letters[index - 1][1] === kind ? "" : `<${kind}>`) + letter, "")
    const tag = block.matches("p,div") && !block.querySelector("blockquote,table,pre,h1,h2,h3,hr,img") ? "" : block.querySelector("table,blockquote,pre,hr,img,h1,h2,h3")?.tagName ?? block.tagName
    return !letters.some(([letter]) => letter.trim()) && !list && !tag ? "" : [tag, list, box, depth, words].join("|")
  }).filter(Boolean)
}

/** Returns all letters of the first window as one text, and where its caret stands. */
function written() {
  const selection = getSelection()!
  const walker = document.createTreeWalker(field("mine"), NodeFilter.SHOW_TEXT)
  let text = ""
  let caret = -1
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node === selection.focusNode) caret = text.length + node.textContent!.slice(0, selection.focusOffset).replace(/\ufeff/g, "").length
    if (!node.parentElement!.closest("[contenteditable=false]")) text += lettersOf(node)
  }
  return { text, caret, selected: !selection.isCollapsed, focused: field("mine").contains(document.activeElement) }
}

Object.assign(window, {
  __open(text: string) {
    root?.unmount()
    room = new MemoryRoom(text, run => queueMicrotask(run))
    writer = new MemoryWriter(room.session(person("Ada")))
    const [me, tom] = [room.session(person("Me")), room.session(person("Tom"))]
    root = createRoot(document.getElementById("root")!)
    root.render(<><div id="mine"><LiveDocumentEditor key={text} session={me} markdown={text} ref={mine} label="Mine" /></div><div id="theirs"><LiveDocumentEditor session={tom} markdown={text} label="Theirs" /></div></>)
  },
  /** Puts the caret after some words, or before them when they begin with `§`. */
  __caret(words: string) {
    field("mine").focus()
    const before = words.startsWith("§")
    const wanted = words.replace("§", "")
    const walker = document.createTreeWalker(field("mine"), NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const at = walker.currentNode.textContent!.indexOf(wanted)
      if (at < 0) continue
      getSelection()!.collapse(walker.currentNode, before ? at : at + wanted.length)
      return
    }
    throw new Error(`no ${words}`)
  },
  /** Puts something on the clipboard at the next Control+C, so that Control+V pastes it the way a browser does. */
  __hold(type: string, words: string) {
    window.addEventListener("copy", event => {
      event.preventDefault()
      event.stopImmediatePropagation()
      event.clipboardData!.setData("text/plain", words)
      event.clipboardData!.setData(type, words)
    }, { once: true, capture: true })
  },
  __write: (after: string, words: string) => writer.type(after, words),
  __look: () => ({ mine: seen("mine"), theirs: seen("theirs"), ...written(), markdown: room.markdown, same: mine.current?.getMarkdown() === room.markdown }),
})

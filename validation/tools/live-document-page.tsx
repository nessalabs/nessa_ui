/** The page that `measure-live-document.ts` drives: one editor on a long document, and five others who type. */
import * as React from "react"
import { createRoot } from "react-dom/client"

import { MemoryRoom, MemoryWriter } from "../../packages/react/src/components/document-editor/live/memory-session"
import { LiveDocumentEditor, type LiveDocumentEditorHandle } from "../../packages/react/src/components/live-document-editor"

const sections = Array.from({ length: 60 }, (_, section) => `## Section ${section + 1}

${Array.from({ length: 5 }, (_, line) => `- Section ${section + 1} line ${line + 1} with **some** words and a [link](https://a.b/${line})`).join("\n")}

A closing paragraph for section ${section + 1} that is a little longer than the items above it, so its lines wrap.
`).join("\n")

const person = (id: string) => ({ key: id, id, name: id, kind: "person" as const })
const room = new MemoryRoom(sections, run => queueMicrotask(run))
const session = room.session(person("Me"))
const writers = ["Maya", "Tom", "Scout", "Ada", "Kim"].map(name => new MemoryWriter(room.session(person(name))))
const editor = React.createRef<LiveDocumentEditorHandle>()

let stop: (() => void) | undefined
let gaps: number[] = []
let counting = 0

Object.assign(window, {
  /** Lets each of the five type eight characters a second, on five parts of the screen. */
  __others(typing: boolean) {
    stop?.()
    let tick = 0
    const timer = setInterval(() => {
      const writer = tick % writers.length
      writers[writer].type(`Section ${writer % 3 + 1} line ${writer + 1} with`, "abcde "[tick++ % 6])
    }, 25)
    stop = () => clearInterval(timer)
    if (!typing) stop()
  },
  __count() {
    cancelAnimationFrame(counting)
    gaps = []
    let last = 0
    const frame = (now: number) => {
      if (last) gaps.push(now - last)
      last = now
      if (gaps.length < 10_000) counting = requestAnimationFrame(frame)
    }
    counting = requestAnimationFrame(frame)
  },
  __gaps: () => gaps,
  __same: () => editor.current?.getMarkdown() === room.markdown,
})

createRoot(document.getElementById("root")!).render(<LiveDocumentEditor session={session} markdown={sections} ref={editor} label="Long document" />)

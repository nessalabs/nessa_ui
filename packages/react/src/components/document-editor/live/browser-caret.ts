import { flushSync } from "react-dom"
import type { PlateEditor } from "platejs/react"

const movers = ["keydown", "pointerdown"] as const

/**
 * Keeps the browser's caret and the editor's the same. The editor hears of a moved caret late,
 * and puts its older one back whenever it is drawn in between. So this hears the caret before
 * each draw, and has everything drawn before a key or a press can move the caret again.
 */
export class BrowserCaret {
  private drawn: readonly unknown[]
  private left: readonly unknown[] = []

  constructor(private readonly editor: PlateEditor) {
    this.drawn = this.held()
  }

  /** Starts watching for what can move the caret. Returns how to stop. */
  watch() {
    const page = this.editor.api.toDOMNode(this.editor)
    for (const mover of movers) page?.addEventListener(mover, this.draw, true)
    return () => { for (const mover of movers) page?.removeEventListener(mover, this.draw, true) }
  }

  /** Takes note that the page shows what the editor holds. */
  readonly drew = () => {
    this.drawn = this.held()
    this.left = placeOf(this.chosen())
  }

  private readonly draw = () => {
    if (same(this.held(), this.drawn) || this.editor.api.isComposing()) return
    const { onChange } = this.editor as unknown as { onChange: () => void }
    flushSync(() => onChange())
  }

  /** Moves the editor's caret to where the person put it. What is not drawn yet is newer than the screen. */
  hear() {
    const { editor } = this
    if (!same(this.held(), this.drawn) || editor.api.isComposing()) return
    const chosen = this.chosen()
    if (!chosen?.rangeCount || same(placeOf(chosen), this.left)) return
    if (!editor.api.hasEditableTarget(chosen.anchorNode) || !editor.api.hasEditableTarget(chosen.focusNode)) return
    const range = editor.api.toSlateRange(chosen, { exactMatch: false, suppressThrow: true })
    if (range) editor.tf.select(range)
  }

  private held() {
    return [this.editor.children, this.editor.selection]
  }

  /** What is selected on the page, when the person is in the text. */
  private chosen() {
    const page = this.editor.api.toDOMNode(this.editor)
    return page && page.ownerDocument.activeElement === page ? page.ownerDocument.getSelection() : null
  }
}

function placeOf(chosen: Selection | null) {
  return chosen ? [chosen.anchorNode, chosen.anchorOffset, chosen.focusNode, chosen.focusOffset] : []
}

function same(one: readonly unknown[], other: readonly unknown[]) {
  return one.length === other.length && one.every((part, index) => part === other[index])
}

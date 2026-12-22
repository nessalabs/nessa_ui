import type { Point, SlateEditor } from "platejs"
import * as Y from "yjs"
import { markdownRoot, type DocConnection, type DocEnded, type DocPerson, type DocSession, type DocSessionStatus } from "./session"
import { colored, type LivePerson } from "./people"
import { selectionBytes, selectionPlaces } from "./selection-bytes"
import { liveStart, liveStep, mayWrite, type LiveEffect, type LiveEvent, type LiveState } from "./live-state"
import { differing, wholeCharacters, type Splice } from "./splices"
import { LiveView } from "./view"

/** Time as the live document needs it. */
export interface LiveClock {
  now(): number
  /** Runs once before the next paint. Returns how to call it off. */
  frame(run: () => void): () => void
  after(milliseconds: number, run: () => void): () => void
}

/** What a screen shows about a live document. */
export interface LiveStatus {
  readonly phase: LiveState["phase"]
  readonly status: DocSessionStatus
  /** Whether the person may change the text now. */
  readonly canWrite: boolean
  readonly ended?: DocEnded
}

/** Where someone else's selection stands in the editor. */
export interface LiveCaret {
  readonly person: LivePerson
  readonly anchor: Point
  readonly head: Point
}

export interface LiveDocumentOptions {
  readonly editor: SlateEditor
  readonly clock: LiveClock
  /** The text to show until the document is joined. */
  readonly markdown?: string
  /** Brings the editor's caret up to date with where the person put it. */
  readonly hearCaret?: () => void
}

const typed = Symbol("typed")
const arrived = Symbol("arrived")
const presenceEvery = 100
const undoPause = 500

/** Joins one editor to one shared document. */
export class LiveDocument {
  readonly view: LiveView
  private readonly editor: SlateEditor
  private readonly clock: LiveClock
  private readonly hearCaret?: () => void
  private state = liveStart
  private readonly listeners = new Set<() => void>()
  private connection?: DocConnection
  private doc = new Y.Doc()
  private text = this.doc.getText(markdownRoot)
  private history = new Y.UndoManager(this.text)
  private splices: Splice[] = []
  private settled: Uint8Array | null = null
  private told: Uint8Array | null = null
  private tellAgain = false
  private toldAt = -Infinity
  private typedAt = -Infinity
  private stopFrame?: () => void
  private stopPresence?: () => void

  /** Everyone else who is here. A new list when someone comes, goes, or gains or loses a caret, but not when a caret moves. */
  people: readonly LivePerson[] = []
  private latest: readonly LivePerson[] = []
  /** A new object each time it changes. */
  status: LiveStatus = liveStatus(liveStart)
  /** Grows each time the text, the carets, the people or the status changed. */
  version = 0
  /** Grows each time the shared text became another. What is shown until the first join does not count. */
  edition = 0
  private known: string
  private cleared?: string

  constructor({ editor, clock, markdown = "", hearCaret }: LiveDocumentOptions) {
    this.hearCaret = hearCaret
    this.editor = editor
    this.clock = clock
    this.view = new LiveView(editor)
    this.view.reset(markdown)
    this.known = markdown
  }

  /** Joins the document. Returns how to leave it. */
  join(session: DocSession): () => void {
    this.connection = session.open({
      have: () => this.state.phase === "open" ? Y.encodeStateVector(this.doc) : undefined,
      joined: joined => {
        if (!joined.startOver) this.flush()
        this.tellAgain = this.told !== null
        this.on({ type: "joined", joined })
        this.tell()
      },
      changed: update => this.on({ type: "changed", update }),
      people: people => {
        if (this.state.phase === "ended") return
        this.meet(people)
        this.report()
      },
      access: canWrite => {
        this.flush(!canWrite)
        this.on({ type: "access", canWrite })
        this.tell()
      },
      status: status => this.on({ type: "status", status }),
      ended: reason => {
        if (this.state.phase === "ended") return
        this.flush(true)
        this.meet([])
        this.on({ type: "ended", reason })
      },
    })
    this.tell()
    return () => {
      if (this.state.phase === "ended") return
      this.flush(true)
      this.connection?.leave()
      this.meet([])
      this.on({ type: "left" })
    }
  }

  /** Runs a listener after every change. Returns how to stop. */
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Returns the text with everything the person typed so far, also once the document is closed or cleared from the screen. */
  get markdown(): string {
    this.flush()
    return this.cleared ?? this.view.text
  }

  /** Shows the document for reading only, whatever the session allows. */
  readOnly(readOnly: boolean) {
    this.flush(readOnly)
    this.on({ type: "read-only", readOnly })
    this.tell()
  }

  /** Runs a change that undo takes back by itself. */
  alone(change: () => void) {
    this.flush()
    this.typedAt = -Infinity
    change()
    this.flush()
    this.typedAt = -Infinity
  }

  /** Tells that the editor's text or selection changed. */
  changed() {
    if (this.view.stale || this.view.left) return this.schedule()
    this.tell()
  }

  /** Tells that an input method started or finished composing. Nothing is shown in between. */
  composing(composing: boolean) {
    this.on({ type: "composing", composing })
    if (!composing && this.view.stale) this.schedule()
  }

  undo() {
    if (this.state.composing) return
    this.flush()
    if (!mayWrite(this.state) || this.view.dropBlank()) return
    this.replay(() => this.history.undo())
  }

  redo() {
    if (this.state.composing) return
    this.flush()
    if (mayWrite(this.state)) this.replay(() => this.history.redo())
  }

  /** Lists where the others stand, leaving out those who only read. O(p·b) for p people in blocks of b characters. */
  carets(): LiveCaret[] {
    if (this.state.phase !== "open") return []
    return this.latest.flatMap(person => {
      const places = person.at && selectionPlaces(this.text, person.at)
      const anchor = places && this.view.pointAt(places[0])
      const head = places && this.view.pointAt(places[1])
      return anchor && head ? [{ person, anchor, head }] : []
    })
  }

  private on(event: LiveEvent) {
    const [state, effects] = liveStep(this.state, event)
    const shown = state !== this.state || effects.length > 0
    this.state = state
    if (state.phase === "ended") {
      this.stopFrame?.()
      this.stopPresence?.()
    }
    for (const effect of effects) this.run(effect)
    if (shown && event.type !== "typed" && event.type !== "changed") this.report()
  }

  private run(effect: LiveEffect) {
    switch (effect.do) {
      case "begin": return this.begin(effect.writer, effect.update)
      case "write-as": this.doc.clientID = effect.writer; return
      case "send": return this.connection?.change(effect.update)
      case "schedule": return this.schedule()
      case "show": return this.show(effect.updates)
      case "clear":
        this.cleared = this.view.text
        this.forget()
        return this.view.reset("")
    }
  }

  private report() {
    const status = liveStatus(this.state)
    if (JSON.stringify(status) !== JSON.stringify(this.status)) this.status = status
    const text = this.cleared ?? this.view.text
    if (text !== this.known) {
      this.known = text
      this.edition++
    }
    this.version++
    for (const listener of this.listeners) listener()
  }

  private meet(people: readonly DocPerson[]) {
    const latest = colored(people, this.latest)
    this.latest = latest
    if (latest.length !== this.people.length || latest.some((person, index) => !sameWho(person, this.people[index]))) this.people = latest
  }

  private forget() {
    this.history.destroy()
    this.doc.destroy()
    this.settled = null
  }

  private begin(writer: number, update: Uint8Array) {
    this.forget()
    this.doc = new Y.Doc()
    this.doc.clientID = writer
    this.text = this.doc.getText(markdownRoot)
    if (!this.applied(update)) return this.wait()
    this.history = new Y.UndoManager(this.text, { trackedOrigins: new Set([typed]), captureTimeout: Number.MAX_SAFE_INTEGER })
    this.history.on("stack-item-added", ({ stackItem }) => stackItem.meta.set("at", this.settled))
    this.typedAt = -Infinity
    this.doc.on("update", (sent: Uint8Array, origin: unknown) => {
      if (origin !== arrived) this.on({ type: "typed", update: sent })
    })
    this.text.observe((event, transaction) => {
      if (transaction.origin !== typed) this.splices = splicesOf(event.delta)
    })
    const text = this.text.toString()
    if (text.length !== this.text.length) return this.wait()
    if (this.view.text !== text || this.view.stale) this.showWhole()
  }

  /** Takes an update from outside. Anyone may have sent it, so it may not be one. */
  private applied(update: Uint8Array) {
    try {
      Y.decodeUpdate(update)
      Y.applyUpdate(this.doc, update, arrived)
      return true
    } catch {
      return false
    }
  }

  /** Holds still until the session joins again with content that can be read. */
  private wait() {
    this.on({ type: "unreadable" })
  }

  private showWhole() {
    try {
      this.view.reset(this.text.toString())
    } catch {
      this.wait()
    }
  }

  private schedule() {
    this.stopFrame ??= this.clock.frame(() => {
      this.stopFrame = undefined
      if (this.state.composing) return
      this.flush()
      this.on({ type: "frame" })
    })
  }

  /** Writes what the person changed into the shared text. A word that is still composed waits, unless it is now or never. */
  private flush(now = false) {
    if (this.state.composing && !now) return
    this.hearCaret?.()
    if (this.state.phase !== "open") return
    if (!this.view.stale) {
      if (this.view.settled(now)) this.report()
      return
    }
    if (!mayWrite(this.state)) return this.view.restore()
    const splices = this.taken()
    if (splices.length) {
      const now = this.clock.now()
      if (now - this.typedAt > undoPause) this.history.stopCapturing()
      this.typedAt = now
      this.doc.transact(() => {
        for (const { at, remove, insert } of [...splices].reverse()) {
          if (remove) this.text.delete(at, remove)
          if (insert) this.text.insert(at, insert)
        }
      }, typed)
      this.agree()
    }
    this.view.settled(now)
    this.tell()
    this.report()
  }

  private taken(): readonly Splice[] {
    const before = this.view.text
    try {
      return wholeCharacters(before, this.view.take())
    } catch {
      this.showWhole()
      return []
    }
  }

  private show(updates: readonly Uint8Array[]) {
    this.showing(() => this.doc.transact(() => updates.forEach(update => this.applied(update)), arrived))
  }

  /** Runs a change of the shared text, and shows what it did. */
  private showing(change: () => void) {
    this.splices = []
    change()
    const { splices } = this
    this.splices = []
    this.draw(splices)
    this.agree()
  }

  /** Yjs replaces the halves of a character that a change split, without telling. O(n). */
  private agree() {
    const text = this.text.toString()
    if (text.length !== this.text.length) return this.wait()
    const rest = differing(this.view.text, text)
    if (rest) this.draw([rest])
  }

  private draw(splices: readonly Splice[]) {
    if (!splices.length) return
    try {
      this.view.show(splices)
    } catch {
      this.showWhole()
    }
  }

  private replay(change: () => { meta: Map<unknown, unknown> } | null) {
    let at: unknown
    this.showing(() => { at = change()?.meta.get("at") })
    const places = at instanceof Uint8Array ? selectionPlaces(this.text, at) : undefined
    const [anchor, focus] = places?.map(place => this.view.pointAt(place)) ?? []
    if (anchor && focus) this.editor.tf.select({ anchor, focus })
    this.typedAt = -Infinity
    this.tell()
    this.report()
  }

  /** Returns the person's selection as bytes that hold while the text around it changes. */
  private standing(): Uint8Array | null {
    const { selection } = this.editor
    if (!selection || this.state.phase !== "open") return null
    return selectionBytes(this.text, this.view.placeOf(selection.anchor), this.view.placeOf(selection.focus))
  }

  /** Tells the others where the person stands, at most ten times a second. */
  private tell() {
    this.settled = this.standing()
    if (this.stopPresence || !this.connection || this.state.phase !== "open") return
    const wait = this.toldAt + presenceEvery - this.clock.now()
    if (wait > 0) {
      this.stopPresence = this.clock.after(wait, () => {
        this.stopPresence = undefined
        this.tell()
      })
      return
    }
    const at = mayWrite(this.state) ? this.settled : null
    if (sameBytes(at, this.told) && !this.tellAgain) return
    this.tellAgain = false
    this.told = at
    this.toldAt = this.clock.now()
    this.connection.presence(at)
  }
}

function splicesOf(delta: Y.YTextEvent["delta"]): Splice[] {
  const splices: Splice[] = []
  let at = 0
  let open: { at: number; remove: number; insert: string } | undefined
  for (const step of delta) {
    if (step.retain) {
      at += step.retain
      open = undefined
      continue
    }
    if (!open) splices.push(open = { at, remove: 0, insert: "" })
    if (step.delete) {
      open.remove += step.delete
      at += step.delete
    } else if (typeof step.insert === "string") open.insert += step.insert
  }
  return splices
}

/** Tells a screen what it may know of the state. */
export const liveStatus = (state: LiveState): LiveStatus => ({ phase: state.phase, status: state.status, canWrite: mayWrite(state), ended: state.ended })

function sameWho(left: LivePerson, right: LivePerson) {
  return left.color === right.color && left.key === right.key && left.id === right.id && left.name === right.name && left.kind === right.kind && !left.at === !right.at
}

function sameBytes(left: Uint8Array | null, right: Uint8Array | null) {
  return left === right || !!left && !!right && left.length === right.length && left.every((byte, index) => byte === right[index])
}

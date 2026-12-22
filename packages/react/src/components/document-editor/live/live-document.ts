import type { Point, SlateEditor } from "platejs"
import * as Y from "yjs"
import type { DocConnection, DocEnded, DocPerson, DocSession, DocSessionStatus } from "./session"
import { liveStart, liveStep, type LiveEffect, type LiveEvent, type LiveState } from "./live-state"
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
  readonly canWrite: boolean
  readonly ended?: DocEnded
}

/** Where someone else's selection stands in the editor. */
export interface LiveCaret {
  readonly person: DocPerson
  readonly anchor: Point
  readonly head: Point
}

export interface LiveDocumentOptions {
  readonly editor: SlateEditor
  readonly clock: LiveClock
  /** The text to show until the document is joined. */
  readonly markdown?: string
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
  private state = liveStart
  private readonly listeners = new Set<() => void>()
  private connection?: DocConnection
  private doc = new Y.Doc()
  private text = this.doc.getText("markdown")
  private history = new Y.UndoManager(this.text)
  private splices: Splice[] = []
  private settled: Uint8Array | null = null
  private told: Uint8Array | null = null
  private toldAt = -Infinity
  private typedAt = -Infinity
  private stopFrame?: () => void
  private stopPresence?: () => void

  /** Everyone else who is here. A new list when someone comes, goes, or gains or loses a caret, but not when a caret moves. */
  people: readonly DocPerson[] = []
  private latest: readonly DocPerson[] = []
  /** A new object each time it changes. */
  status: LiveStatus = { phase: "joining", status: "away", canWrite: false }
  /** Grows each time the text, the carets, the people or the status changed. */
  version = 0

  constructor({ editor, clock, markdown = "" }: LiveDocumentOptions) {
    this.editor = editor
    this.clock = clock
    this.view = new LiveView(editor)
    this.view.reset(markdown)
  }

  /** Joins the document. Returns how to leave it. */
  join(session: DocSession): () => void {
    this.connection = session.open({
      have: () => this.state.phase === "open" ? Y.encodeStateVector(this.doc) : undefined,
      joined: joined => {
        if (!joined.startOver) this.flush()
        this.on({ type: "joined", joined })
      },
      changed: update => this.on({ type: "changed", update }),
      people: people => {
        if (this.state.phase === "ended") return
        this.meet(people)
        this.report()
      },
      access: canWrite => {
        this.flush()
        this.on({ type: "access", canWrite })
        this.tell()
      },
      status: status => this.on({ type: "status", status }),
      ended: reason => {
        this.meet([])
        this.on({ type: "ended", reason })
      },
    })
    return () => {
      if (this.state.phase === "ended") return
      this.flush()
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

  /** Returns the text with everything the person typed so far. */
  get markdown(): string {
    if (!this.state.composing) this.flush()
    return this.view.text
  }

  /** Tells that the editor's text or selection changed. */
  changed() {
    if (this.view.stale) return this.schedule()
    this.tell()
  }

  /** Tells that an input method started or finished composing. Nothing is shown in between. */
  composing(composing: boolean) {
    this.on({ type: "composing", composing })
    if (!composing && this.view.stale) this.schedule()
  }

  undo() {
    this.flush()
    if (!this.state.canWrite || this.view.dropBlank()) return
    this.replay(() => this.history.undo())
  }

  redo() {
    this.flush()
    if (this.state.canWrite) this.replay(() => this.history.redo())
  }

  /** Lists where the others stand, leaving out those who only read. O(p·b) for p people in blocks of b characters. */
  carets(): LiveCaret[] {
    return this.latest.flatMap(person => {
      const places = person.at && this.placesOf(person.at)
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
      case "clear": this.forget(); return this.view.reset("")
    }
  }

  private report() {
    const { phase, status, canWrite, ended } = this.state
    const old = this.status
    if (old.phase !== phase || old.status !== status || old.canWrite !== canWrite || old.ended !== ended) this.status = { phase, status, canWrite, ended }
    this.version++
    for (const listener of this.listeners) listener()
  }

  private meet(people: readonly DocPerson[]) {
    this.latest = people
    if (people.length !== this.people.length || people.some((person, index) => !sameWho(person, this.people[index]))) this.people = people
  }

  private forget() {
    this.history.destroy()
    this.doc.destroy()
    this.settled = null
    this.told = null
  }

  private begin(writer: number, update: Uint8Array) {
    this.forget()
    this.doc = new Y.Doc()
    this.doc.clientID = writer
    this.text = this.doc.getText("markdown")
    if (!this.applied(update)) return this.fail()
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
    if (text.length !== this.text.length) return this.fail()
    if (this.view.text !== text || this.view.stale) this.view.reset(text)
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

  private fail() {
    this.connection?.leave()
    this.meet([])
    this.on({ type: "ended", reason: "failed" })
  }

  private schedule() {
    this.stopFrame ??= this.clock.frame(() => {
      this.stopFrame = undefined
      if (this.state.composing) return
      this.flush()
      this.on({ type: "frame" })
    })
  }

  /** Writes what the person changed into the shared text. */
  private flush() {
    if (this.state.phase !== "open" || !this.view.stale) return
    if (!this.state.canWrite) return this.view.restore()
    const before = this.view.text
    const splices = wholeCharacters(before, this.view.take())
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
    this.tell()
    this.report()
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
    if (splices.length) this.view.show(splices)
    this.agree()
  }

  /** Yjs replaces the halves of a character that a change split, without telling. O(n). */
  private agree() {
    const text = this.text.toString()
    if (text.length !== this.text.length) return this.fail()
    const rest = differing(this.view.text, text)
    if (rest) this.view.show([rest])
  }

  private replay(change: () => { meta: Map<unknown, unknown> } | null) {
    let at: unknown
    this.showing(() => { at = change()?.meta.get("at") })
    const places = at instanceof Uint8Array ? this.placesOf(at) : undefined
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

  /** Reads a selection back as places in the text. Someone else may have sent it, so it may not be one. */
  private placesOf(at: Uint8Array): [number, number] | undefined {
    try {
      const [length] = at
      const places = [at.subarray(1, 1 + length), at.subarray(1 + length)].map(bytes =>
        Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(bytes), this.doc))
      const [anchor, head] = places
      return anchor?.type === this.text && head?.type === this.text ? [anchor.index, head.index] : undefined
    } catch {
      return undefined
    }
  }

  /** Tells the others where the person stands, at most ten times a second. */
  private tell() {
    this.settled = this.standing()
    if (this.stopPresence || this.state.phase !== "open") return
    const wait = this.toldAt + presenceEvery - this.clock.now()
    if (wait > 0) {
      this.stopPresence = this.clock.after(wait, () => {
        this.stopPresence = undefined
        this.tell()
      })
      return
    }
    const at = this.state.canWrite ? this.settled : null
    if (sameBytes(at, this.told)) return
    this.told = at
    this.toldAt = this.clock.now()
    this.connection?.presence(at)
  }
}

/** Writes a selection as bytes that hold while the text around it changes. */
export function selectionBytes(text: Y.Text, from: number, to: number): Uint8Array {
  const [anchor, head] = [from, to].map(place => Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text, place)))
  return Uint8Array.of(anchor.length, ...anchor, ...head)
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

function sameWho(left: DocPerson, right: DocPerson) {
  return left.key === right.key && left.id === right.id && left.name === right.name && left.kind === right.kind && !left.at === !right.at
}

function sameBytes(left: Uint8Array | null, right: Uint8Array | null) {
  return left === right || !!left && !!right && left.length === right.length && left.every((byte, index) => byte === right[index])
}

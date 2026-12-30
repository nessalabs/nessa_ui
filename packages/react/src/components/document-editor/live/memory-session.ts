import * as Y from "yjs"
import { selectionBytes } from "./selection-bytes"
import { markdownRoot, type DocConnection, type DocEnded, type DocPerson, type DocSession, type DocSessionListener } from "./session"

/** Carries one message. It may run it late, out of order or never. */
export type Post = (run: () => void) => void

/** Keeps one shared document in memory, for stories and tests. */
export class MemoryRoom {
  readonly doc = new Y.Doc()
  readonly members = new Set<MemorySession>()
  private writers = 0

  constructor(markdown: string, readonly post: Post) {
    this.doc.clientID = 1
    this.doc.getText(markdownRoot).insert(0, markdown)
  }

  get markdown() {
    return this.doc.getText(markdownRoot).toString()
  }

  /** Lets one more window in. */
  session(person: DocPerson, canWrite = true) {
    return new MemorySession(this, person, canWrite)
  }

  nextWriter() {
    return 1_000 + ++this.writers
  }

  receive(from: MemorySession, update: Uint8Array, saved: () => void) {
    this.post(() => {
      Y.applyUpdate(this.doc, update)
      this.post(saved)
      for (const member of this.members) if (member !== from) member.deliver(() => member.listener?.changed(update))
    })
  }

  tellPeople() {
    for (const member of this.members) {
      const people = [...this.members].filter(other => other !== member).map(other => other.person)
      member.listener?.people(people)
    }
  }
}

/** One window's way to a room. It can lose its connection, and sends again what was not saved. */
export class MemorySession implements DocSession {
  listener?: DocSessionListener
  private readonly unsaved = new Set<Uint8Array>()
  private connection = 0

  constructor(private readonly room: MemoryRoom, public person: DocPerson, private canWrite: boolean) {}

  open(listener: DocSessionListener): DocConnection {
    this.listener = listener
    this.rejoin()
    return {
      change: update => {
        this.unsaved.add(update)
        if (this.room.members.has(this)) this.send(update)
      },
      presence: at => {
        this.person = { ...this.person, at: at ?? undefined }
        if (this.room.members.has(this)) this.room.tellPeople()
      },
      leave: () => {
        this.listener = undefined
        this.drop()
      },
    }
  }

  /** Runs what arrives, unless the connection it was sent over is gone. */
  deliver(run: () => void) {
    const { connection } = this
    this.room.post(() => { if (connection === this.connection) run() })
  }

  drop() {
    this.connection++
    this.room.members.delete(this)
    this.listener?.status("away")
    this.room.tellPeople()
  }

  rejoin(startOver = false) {
    const { listener, room } = this
    if (!listener) return
    this.connection++
    room.members.add(this)
    if (startOver) this.unsaved.clear()
    listener.joined({
      writer: room.nextWriter(), canWrite: this.canWrite, startOver,
      update: Y.mergeUpdates([Y.encodeStateAsUpdate(room.doc, startOver ? undefined : listener.have()), ...this.unsaved]),
    })
    for (const update of this.unsaved) this.send(update)
    room.tellPeople()
  }

  allow(canWrite: boolean) {
    this.canWrite = canWrite
    this.listener?.access(canWrite)
  }

  end(reason: DocEnded) {
    this.listener?.ended(reason)
    this.connection++
    this.room.members.delete(this)
    this.listener = undefined
    this.room.tellPeople()
  }

  private send(update: Uint8Array) {
    const { connection } = this
    this.room.receive(this, update, () => { if (connection === this.connection) this.unsaved.delete(update) })
  }
}

/** Someone else in a room who writes without a screen. */
export class MemoryWriter {
  doc = new Y.Doc()
  private text = this.doc.getText(markdownRoot)
  private readonly connection: DocConnection

  constructor(readonly session: MemorySession) {
    const attach = () => {
      this.doc.on("update", (update: Uint8Array, origin: unknown) => {
        if (origin !== "room") this.connection.change(update)
      })
    }
    this.connection = session.open({
      have: () => Y.encodeStateVector(this.doc),
      joined: ({ writer, update, startOver }) => {
        if (startOver) {
          this.doc.destroy()
          this.doc = new Y.Doc()
          this.text = this.doc.getText(markdownRoot)
          attach()
        }
        this.doc.clientID = writer
        Y.applyUpdate(this.doc, update, "room")
      },
      changed: update => Y.applyUpdate(this.doc, update, "room"),
      people: () => {}, access: () => {}, status: () => {}, ended: () => {},
    })
    attach()
  }

  get markdown() {
    return this.text.toString()
  }

  /** Types after the first place where `words` stand, or at the end, and moves the caret along. */
  type(words: string, text: string) {
    const found = this.markdown.indexOf(words)
    const at = found < 0 ? this.text.length : found + words.length
    this.text.insert(at, text)
    this.select(at + text.length)
  }

  /** Removes the first `words`. */
  remove(words: string) {
    const at = this.markdown.indexOf(words)
    if (at < 0) return
    this.text.delete(at, words.length)
    this.select(at)
  }

  select(from: number, to = from) {
    this.connection.presence(selectionBytes(this.text, from, to))
  }

  leave() {
    this.connection.leave()
  }
}

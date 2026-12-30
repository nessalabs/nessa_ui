import assert from "node:assert/strict"
import { test } from "node:test"
import type { TElement } from "platejs"
import * as Y from "yjs"
import { LiveDocument, type LiveClock } from "./live-document"
import type { DocConnection, DocPerson, DocSessionListener } from "./session"
import { chance, headlessEditor, randomEdit, sampleDocuments, seeds } from "./testing-editor"
import { selectionBytes } from "./selection-bytes"
import { MemoryRoom, MemoryWriter } from "./memory-session"

/** Time that stands still until a test moves it. */
function handClock() {
  let time = 0
  let waiting: { at: number; run: () => void }[] = []
  const after = (milliseconds: number, run: () => void) => {
    const entry = { at: time + milliseconds, run }
    waiting.push(entry)
    return () => { waiting = waiting.filter(each => each !== entry) }
  }
  const clock: LiveClock = { now: () => time, frame: run => after(16, run), after }
  return {
    clock,
    pass(milliseconds: number) {
      const end = time + milliseconds
      for (;;) {
        const next = waiting.filter(each => each.at <= end).sort((left, right) => left.at - right.at)[0]
        if (!next) break
        waiting = waiting.filter(each => each !== next)
        time = Math.max(time, next.at)
        next.run()
      }
      time = end
    },
  }
}

const person = (key: string, name = key): DocPerson => ({ key, id: key, name, kind: "person" })

/** Opens one window on a document whose session the test plays itself. */
function alone(markdown = "Hello world\n") {
  const time = handClock()
  const editor = headlessEditor()
  const live = new LiveDocument({ editor, clock: time.clock })
  const sent: Uint8Array[] = []
  const told: (Uint8Array | null)[] = []
  let listener!: DocSessionListener
  let left = 0
  const connection: DocConnection = { change: update => sent.push(update), presence: at => told.push(at), leave: () => left++ }
  const leave = live.join({ open: given => { listener = given; return connection } })
  const other = new Y.Doc()
  other.clientID = 5
  other.getText("markdown").insert(0, markdown)
  const state = () => Y.encodeStateAsUpdate(other)
  listener.joined({ writer: 2_000, canWrite: true, startOver: false, update: state() })
  const type = (text: string, at?: number) => {
    if (at !== undefined) {
      editor.tf.select(live.view.pointAt(at)!)
      live.changed()
    }
    editor.tf.insertText(text)
    live.changed()
  }
  /** Writes as someone else, and returns the update. */
  const elsewhere = (at: number, text: string, remove = 0) => {
    const before = Y.encodeStateVector(other)
    other.getText("markdown").delete(at, remove)
    other.getText("markdown").insert(at, text)
    return Y.encodeStateAsUpdate(other, before)
  }
  return { ...time, editor, live, sent, told, listener, leave, type, elsewhere, other, state, left: () => left }
}

test("LIVE-EDIT-009 everyone ends with the same text, whatever the network did", () => {
  for (let seed = 1; seed <= seeds; seed++) {
    const random = chance(seed)
    let mail: (() => void)[] = []
    const room = new MemoryRoom(random.pick(sampleDocuments), run => { mail.push(run) })
    const time = handClock()
    const people = Array.from({ length: 2 + random.below(3) }, (_, index) => {
      const editor = headlessEditor()
      const live = new LiveDocument({ editor, clock: time.clock })
      const session = room.session(person(`p${index}`))
      return { editor, live, session, leave: live.join(session) }
    })
    const carry = (index: number, twice = false) => {
      const [run] = mail.splice(index, 1)
      run()
      if (twice) run()
    }
    for (let step = 0; step < 40; step++) {
      const index = random.below(people.length)
      const { editor, live, session, leave } = people[index]
      const kind = random.below(21)
      if (kind === 20) {
        leave()
        const next = new LiveDocument({ editor, clock: time.clock })
        people[index] = { editor, live: next, session, leave: next.join(session) }
      } else if (kind < 9) {
        randomEdit(editor, random)
        live.changed()
      } else if (kind < 14 && mail.length) carry(random.below(mail.length), random.next() < 0.1)
      else if (kind < 17) time.pass(random.pick([5, 16, 600]))
      else if (kind === 17) random.next() < 0.7 ? live.undo() : live.redo()
      else if (random.next() < 0.5) session.drop()
      else session.rejoin()
    }
    for (const { live, session } of people) {
      time.pass(20)
      session.rejoin()
      assert.equal(live.status.status, "together")
    }
    for (let left = 5_000; mail.length && left; left--) carry(random.below(mail.length))
    time.pass(1_000)
    while (mail.length) carry(0)
    time.pass(1_000)
    for (const { live } of people) {
      assert.equal(live.markdown, room.markdown, `seed ${seed}`)
      assert.deepEqual(live.view.problems(), [], `seed ${seed}`)
    }
  }
})

test("LIVE-EDIT-009 two people in one numbered list change only their own items", () => {
  const steps = "1. one\n\n   ```sh\n   run\n   ```\n\n2. two\n3. three\n"
  let mail: (() => void)[] = []
  const room = new MemoryRoom(steps, run => { mail.push(run) })
  const time = handClock()
  const people = ["two", "three"].map(chosen => {
    const editor = headlessEditor()
    const live = new LiveDocument({ editor, clock: time.clock })
    live.join(room.session(person(chosen)))
    return { editor, live, chosen }
  })
  const arrive = () => { while (mail.length) mail.shift()!(); time.pass(1_000) }
  arrive()
  for (const { editor, live, chosen } of people) {
    const [[leaf, path]] = editor.api.nodes({ at: [], match: node => (node as { text?: unknown }).text === chosen })
    editor.tf.select({ path, offset: (leaf as { text: string }).text.length })
    editor.tf.insertText("!")
    live.changed()
  }
  time.pass(20)
  arrive()
  arrive()
  assert.equal(room.markdown, steps.replace("two", "two!").replace("three", "three!"))
  for (const { live } of people) assert.equal(live.markdown, room.markdown)
})

test("LIVE-EDIT-010 nothing of the old text is handed over once a document starts over", () => {
  const { type, sent, listener, live, editor, pass, elsewhere, state } = alone()
  type("typed ", 0)
  const late = elsewhere(0, "late ")
  listener.changed(late)
  const old = live.markdown
  type("more ", 0)
  const before = sent.length
  const fresh = new Y.Doc()
  fresh.getText("markdown").insert(0, "Another document\n")
  listener.joined({ writer: 3_000, canWrite: true, startOver: true, update: Y.encodeStateAsUpdate(fresh) })
  pass(1_000)
  assert.equal(sent.length, before)
  assert.notEqual(old, live.markdown)
  assert.equal(live.markdown, "Another document\n")
  live.undo()
  pass(1_000)
  assert.equal(sent.length, before)
  type("New: ", 0)
  pass(20)
  assert.equal(sent.length, before + 1)
  Y.applyUpdate(fresh, sent.at(-1)!)
  assert.equal(fresh.getText("markdown").toString(), "New: Another document\n")
  assert.equal(editor.children.length, 1)
  assert.ok(state().length)
})

test("LIVE-EDIT-008 a caret between two changes that arrive together stays between its words", () => {
  const { live, editor, pass, listener, elsewhere } = alone("one two three\n")
  editor.tf.select(live.view.pointAt(7)!)
  live.changed()
  listener.changed(elsewhere(0, "Oh! "))
  listener.changed(elsewhere(17, "!"))
  pass(20)
  assert.equal(live.view.text, "Oh! one two three!\n")
  assert.equal(live.view.placeOf(editor.selection!.anchor), 11)
})

test("LIVE-EDIT-003 words put beside a word with the same letters stay whole when someone removes that word", () => {
  const cases = [
    { typed: "ant ", at: 4, removed: [4, 6], left: "say ant now\n" },
    { typed: " ape", at: 9, removed: [3, 6], left: "say ape now\n" },
    { typed: "ant apple ", at: 4, removed: [4, 6], left: "say ant apple now\n" },
  ]
  for (const { typed, at, removed: [from, length], left } of cases) {
    const { live, type, pass, listener, elsewhere } = alone("say apple now\n")
    type(typed, at)
    pass(20)
    listener.changed(elsewhere(from, "", length))
    pass(20)
    assert.equal(live.markdown, left)
  }
})

test("LIVE-EDIT-003 removing words leaves what someone puts beside them where they put it", () => {
  const { editor, live, pass, listener, elsewhere } = alone("say ant apple now\n")
  editor.tf.select({ anchor: live.view.pointAt(4)!, focus: live.view.pointAt(8)! })
  editor.tf.deleteFragment()
  live.changed()
  pass(20)
  listener.changed(elsewhere(8, "red "))
  pass(20)
  assert.equal(live.markdown, "say red apple now\n")
})

test("LIVE-EDIT-011 undo takes back only what the person wrote, and puts the caret where it was", () => {
  const { type, listener, live, editor, pass, elsewhere } = alone()
  type("X", 5)
  pass(1_000)
  type("Y", 12)
  pass(1_000)
  listener.changed(elsewhere(0, "Oh! "))
  pass(20)
  assert.equal(live.markdown, "Oh! HelloX worldY\n")
  live.undo()
  assert.equal(live.markdown, "Oh! HelloX world\n")
  assert.equal(live.view.placeOf(editor.selection!.anchor), 16)
  live.undo()
  assert.equal(live.markdown, "Oh! Hello world\n")
  assert.equal(live.view.placeOf(editor.selection!.anchor), 9)
  live.undo()
  assert.equal(live.markdown, "Oh! Hello world\n")
  live.redo()
  live.redo()
  assert.equal(live.markdown, "Oh! HelloX worldY\n")
})

test("LIVE-EDIT-011 undo first takes back a paragraph that holds nothing yet", () => {
  const { type, live, editor, pass } = alone()
  type("!", 11)
  pass(20)
  editor.tf.insertBreak()
  live.changed()
  pass(20)
  assert.equal(editor.children.length, 2)
  live.undo()
  assert.equal(editor.children.length, 1)
  assert.equal(live.markdown, "Hello world!\n")
  live.undo()
  assert.equal(live.markdown, "Hello world\n")
})

/** A person made a paragraph between an item and what hangs under it, which Markdown can't say until it holds a word. */
function making() {
  const all = alone("Intro\n\n- a\n  - b\n\nOutro\n")
  const { editor, live, pass } = all
  editor.tf.select(editor.api.end([1])!)
  for (let count = 0; count < 2; count++) {
    editor.tf.insertBreak()
    live.changed()
    pass(20)
  }
  const shown = () => editor.children.map(node => editor.api.string(node as TElement)).join("|")
  assert.equal(shown(), "Intro|a||b|Outro")
  return { ...all, shown }
}

test("LIVE-EDIT-020 an empty paragraph stays under the caret while others write around it", () => {
  const { shown, live, listener, elsewhere, pass, type, other, sent } = making()
  assert.equal(live.markdown, "Intro\n\n- a\n- b\n\nOutro\n")
  for (const update of sent) Y.applyUpdate(other, update)
  for (const [word, before] of [["Our ", "Intro"], ["The ", "Outro"], ["big ", "b\n"]]) {
    listener.changed(elsewhere(live.markdown.indexOf(before), word))
    pass(20)
  }
  assert.equal(shown(), "Our Intro|a||big b|The Outro")
  sent.length = 0
  type("x")
  pass(20)
  assert.equal(shown(), "Our Intro|a|x|big b|The Outro")
  assert.equal(live.markdown, "Our Intro\n\n- a\n\nx\n\n- big b\n\nThe Outro\n")
  for (const update of sent) Y.applyUpdate(other, update)
  assert.equal(other.getText("markdown").toString(), live.markdown)
  assert.deepEqual(live.view.problems(), [])
})

test("LIVE-EDIT-020 undo takes the empty paragraph back and leaves the caret in the item before it", () => {
  const { shown, live, pass, type } = making()
  live.undo()
  assert.equal(shown(), "Intro|a|b|Outro")
  type("x")
  pass(20)
  assert.equal(live.markdown, "Intro\n\n- ax\n- b\n\nOutro\n")
  live.undo()
  live.undo()
  assert.equal(live.markdown, "Intro\n\n- a\n  - b\n\nOutro\n")
  assert.deepEqual(live.view.problems(), [])
})

test("LIVE-EDIT-012 nothing from others is shown while a word is being composed", () => {
  const { listener, live, pass, elsewhere, editor, type } = alone()
  type("", 5)
  live.composing(true)
  listener.changed(elsewhere(0, "Oh! "))
  pass(1_000)
  const { children } = editor
  assert.equal(live.view.text, "Hello world\n")
  type("にほん")
  pass(1_000)
  assert.notEqual(editor.children, children)
  assert.equal(live.view.text, "Hello world\n")
  live.composing(false)
  pass(20)
  assert.equal(live.markdown, "Oh! Helloにほん world\n")
})

test("LIVE-EDIT-012 a finished edit is sent when joining again takes writing away in the middle of a word", () => {
  const { live, sent, listener, type, state, pass } = alone()
  type("!", 5)
  live.composing(true)
  assert.equal(sent.length, 0)
  listener.joined({ writer: 3_000, canWrite: false, startOver: false, update: state() })
  pass(20)
  assert.equal(sent.length, 1)
  assert.equal(live.markdown, "Hello! world\n")
})

test("LIVE-EDIT-012 nothing is written or taken back while a word is being composed, and losing access ends it", () => {
  const { listener, live, pass, elsewhere, type, sent, state } = alone()
  type("X", 5)
  pass(1_000)
  live.composing(true)
  type("に")
  live.undo()
  listener.joined({ writer: 3_000, canWrite: true, startOver: false, update: state() })
  assert.equal(live.markdown, "HelloX world\n")
  pass(1_000)
  assert.equal(sent.length, 1)
  listener.access(false)
  assert.equal(sent.length, 2)
  listener.changed(elsewhere(0, "Oh! "))
  pass(20)
  assert.equal(live.markdown, "Oh! HelloXに world\n")
})

test("LIVE-EDIT-013 someone who may not write changes nothing and has no caret for others", () => {
  const { listener, live, pass, type, sent, told, editor } = alone()
  editor.tf.select(live.view.pointAt(3)!)
  live.changed()
  assert.equal(told.length, 1)
  listener.access(false)
  pass(200)
  assert.equal(told.at(-1), null)
  type("no", 3)
  pass(1_000)
  assert.equal(sent.length, 0)
  assert.equal(live.markdown, "Hello world\n")
  assert.equal(editor.api.string([]), "Hello world")
  live.undo()
  assert.equal(live.status.canWrite, false)
})

test("LIVE-EDIT-013 a document its host shows for reading has no caret for others and no undo", () => {
  const { live, pass, type, sent, told, listener } = alone()
  type("X", 5)
  pass(200)
  live.readOnly(true)
  assert.equal(live.status.canWrite, false)
  assert.equal(sent.length, 1)
  assert.equal(told.at(-1), null)
  listener.access(true)
  live.undo()
  type("no", 3)
  pass(200)
  assert.equal(sent.length, 1)
  assert.equal(live.markdown, "HelloX world\n")
  live.readOnly(false)
  assert.equal(live.status.canWrite, true)
  live.undo()
  assert.equal(live.markdown, "Hello world\n")
})

test("LIVE-EDIT-014 a caret is told at most ten times a second, and the last one always", () => {
  const { live, editor, pass, told } = alone()
  for (let at = 0; at <= 10; at++) {
    editor.tf.select(live.view.pointAt(at)!)
    live.changed()
    pass(10)
  }
  pass(500)
  assert.ok(told.length <= 3, `${told.length}`)
  const [mine, other] = [alone(), told.at(-1)!]
  mine.listener.people([{ ...person("a"), at: other }])
  assert.equal(mine.live.carets().length, 1)
  assert.equal(mine.live.view.placeOf(mine.live.carets()[0].head), 10)
})

test("LIVE-EDIT-014 a caret is told again after joining again", () => {
  const { live, editor, pass, told, listener, state } = alone()
  editor.tf.select(live.view.pointAt(3)!)
  live.changed()
  pass(200)
  assert.equal(told.length, 1)
  listener.joined({ writer: 3_000, canWrite: true, startOver: false, update: state() })
  pass(200)
  assert.deepEqual(told, [told[0], told[0]])
  editor.tf.deselect()
  listener.joined({ writer: 4_000, canWrite: true, startOver: true, update: state() })
  pass(200)
  assert.deepEqual(told.slice(2), [null])
})

test("LIVE-EDIT-015 content that can't be read waits, unchanged, until the document starts over", () => {
  const { live, listener, type, sent, other, state, pass, left } = alone()
  const before = Y.encodeStateVector(other)
  other.getText("markdown").insertEmbed(3, { picture: 1 })
  listener.changed(Y.encodeStateAsUpdate(other, before))
  pass(20)
  assert.deepEqual([live.status.phase, live.status.canWrite, left(), listener.have()], ["joining", false, 0, undefined])
  assert.equal(live.markdown, "Hello world\n")
  type("no")
  pass(200)
  assert.equal(sent.length, 0)
  listener.joined({ writer: 3_000, canWrite: true, startOver: false, update: state() })
  assert.equal(live.status.phase, "joining")
  const fresh = new Y.Doc()
  fresh.getText("markdown").insert(0, "Repaired\n")
  listener.joined({ writer: 4_000, canWrite: true, startOver: true, update: Y.encodeStateAsUpdate(fresh) })
  type("!", 8)
  assert.equal(live.markdown, "Repaired!\n")
  assert.deepEqual([live.status.phase, sent.length], ["open", 1])
})

test("LIVE-EDIT-009 what was typed and not saved comes back when the content can be read again", () => {
  const mail: (() => void)[] = []
  const carry = () => { while (mail.length) mail.shift()!() }
  const room = new MemoryRoom("Hello world\n", run => mail.push(run))
  const time = handClock()
  const editor = headlessEditor()
  const live = new LiveDocument({ editor, clock: time.clock })
  const session = room.session(person("a"))
  live.join(session)
  const text = room.doc.getText("markdown")
  text.insertEmbed(0, { picture: 1 })
  session.listener!.changed(Y.encodeStateAsUpdate(room.doc))
  editor.tf.select(live.view.pointAt(5)!)
  editor.tf.insertText("X")
  live.changed()
  time.pass(20)
  assert.equal(live.status.phase, "joining")
  text.delete(0, 1)
  session.rejoin()
  carry()
  time.pass(20)
  assert.equal(room.markdown, "HelloX world\n")
  assert.equal(live.markdown, "HelloX world\n")
})

test("LIVE-EDIT-016 what was typed last reaches the others when the session ends", () => {
  const room = new MemoryRoom("Hello\n", run => run())
  const editor = headlessEditor()
  const live = new LiveDocument({ editor, clock: handClock().clock })
  const session = room.session(person("a"))
  live.join(session)
  editor.tf.select(editor.api.end([])!)
  editor.tf.insertText("!")
  session.end("signed_out")
  assert.equal(room.markdown, "Hello!\n")
})

test("LIVE-EDIT-015 bytes that are no update or no caret do no harm", () => {
  const { live, listener, pass, elsewhere } = alone()
  const random = chance(7)
  for (let round = 0; round < 200; round++) {
    const junk = Uint8Array.from({ length: random.below(40) }, () => random.below(256))
    listener.changed(junk)
    listener.people([{ ...person("a"), at: junk }])
    pass(20)
    live.carets()
  }
  listener.people([{ ...person("a"), at: selectionBytes(new Y.Doc().getText("made up"), 0, 0) }])
  assert.equal(live.carets().length, 0)
  assert.deepEqual([...(live as unknown as { doc: Y.Doc }).doc.share.keys()], ["markdown"])
  const good = elsewhere(0, "Oh! ")
  listener.changed(good.slice(0, -3))
  listener.changed(good)
  pass(20)
  assert.equal(live.markdown, "Oh! Hello world\n")
  assert.equal(live.status.phase, "open")
})

test("LIVE-EDIT-016 the text leaves the screen when the person may no longer see it, and stays when only the session ended", () => {
  for (const reason of ["no_access", "deleted", "stopped", "signed_out", "failed"] as const) {
    const { live, listener, editor, type, sent, pass } = alone()
    listener.people([person("a")])
    listener.ended(reason)
    assert.equal(editor.api.string([]), ["signed_out", "failed"].includes(reason) ? "Hello world" : "")
    assert.deepEqual([live.status.phase, live.status.ended, live.status.canWrite, live.people.length], ["ended", reason, false, 0])
    type("x")
    pass(1_000)
    listener.changed(new Uint8Array([1]))
    assert.equal(sent.length, 0)
    assert.equal(live.markdown, "Hello world\n")
  }
})

test("LIVE-EDIT-016 what was typed last is handed over when the session ends", () => {
  const { live, listener, type, sent } = alone()
  type("X", 0)
  listener.ended("no_access")
  assert.equal(sent.length, 1)
  assert.equal(live.markdown, "XHello world\n")
})

test("LIVE-EDIT-017 a text is reported as new only when it is another than the one that was given", () => {
  const time = handClock()
  const room = new MemoryRoom("Hello\n", run => run())
  const live = new LiveDocument({ editor: headlessEditor(), clock: time.clock, markdown: "Hello\n" })
  const session = room.session(person("a"))
  live.join(session)
  assert.equal(live.edition, 0)
  const other = new MemoryWriter(room.session(person("b")))
  other.type("Hello", " you")
  time.pass(20)
  assert.equal(live.edition, 1)
  session.end("deleted")
  assert.deepEqual([live.edition, live.markdown], [1, "Hello you\n"])
})

test("LIVE-EDIT-011 a change that stands alone is taken back alone", () => {
  const { live, editor, type } = alone()
  type("X", 5)
  live.alone(() => { editor.tf.insertText("Y"); live.changed() })
  type("Z")
  assert.equal(live.markdown, "HelloXYZ world\n")
  live.undo()
  live.undo()
  assert.equal(live.markdown, "HelloX world\n")
})

test("LIVE-EDIT-017 leaving hands over what was just typed, once, and reports nothing after", () => {
  const { live, leave, type, sent, left, listener, pass, elsewhere, other } = alone()
  type("X", 0)
  leave()
  leave()
  assert.equal(left(), 1)
  assert.equal(sent.length, 1)
  Y.applyUpdate(other, sent[0])
  assert.equal(other.getText("markdown").toString(), "XHello world\n")
  listener.changed(elsewhere(0, "Y"))
  pass(1_000)
  assert.equal(live.view.text, "XHello world\n")
})

test("LIVE-EDIT-010 MemoryWriter discards unsent local text when starting over", () => {
  const room = new MemoryRoom("Hello\n", run => run())
  const session = room.session(person("a"))
  const writer = new MemoryWriter(session)
  session.drop()
  writer.type("Hello", " offline")
  assert.equal(writer.markdown, "Hello offline\n")
  session.rejoin(true)
  assert.equal(writer.markdown, "Hello\n")
})

import type { DocPerson } from "./session"

/** Someone else in the document, with the color of their caret, from 1 to 8. */
export interface LivePerson extends DocPerson {
  readonly color: number
}

const colors = 8

/** Gives everyone a color. Who had one keeps it, and two share one only when all are taken. */
export function colored(people: readonly DocPerson[], before: readonly LivePerson[]): LivePerson[] {
  const had = new Map(before.map(person => [person.id, person.color]))
  const given = new Map<string, number>()
  const taken = new Set<number>()
  const sortedIds = people.map(person => person.id).sort()
  for (const id of sortedIds) {
    const prior = had.get(id)
    if (prior !== undefined && !taken.has(prior)) {
      given.set(id, prior)
      taken.add(prior)
    }
  }
  for (const id of sortedIds) {
    if (given.has(id)) continue
    let color: number
    if (taken.size >= colors && had.has(id)) {
      color = had.get(id)!
    } else {
      let hash = 0x811c9dc5
      for (let index = 0; index < id.length; index++) hash = Math.imul(hash ^ id.charCodeAt(index), 0x01000193) >>> 0
      color = hash % colors + 1
      if (taken.size < colors) while (taken.has(color)) color = color % colors + 1
    }
    taken.add(color)
    given.set(id, color)
  }
  return people.map(person => ({ ...person, color: given.get(person.id)! }))
}

/** Lists everyone once, however many windows they have open. A window with a caret stands for the person. */
export function eachPerson<Person extends DocPerson>(people: readonly Person[]): Person[] {
  const result = new Map<string, Person>()
  for (const person of people) {
    const known = result.get(person.id)
    if (!known || !known.at && person.at) result.set(person.id, person)
  }
  return [...result.values()]
}

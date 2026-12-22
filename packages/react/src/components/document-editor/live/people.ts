import type { DocPerson } from "./session"

const colors = 8

/** Picks a color from 1 to 8 for everyone. One person keeps one color, and two share one only when all are taken. */
export function personColors(people: readonly Pick<DocPerson, "id">[]): ReadonlyMap<string, number> {
  const result = new Map<string, number>()
  const taken = new Set<number>()
  for (const id of [...new Set(people.map(person => person.id))].sort()) {
    let hash = 0x811c9dc5
    for (let index = 0; index < id.length; index++) hash = Math.imul(hash ^ id.charCodeAt(index), 0x01000193) >>> 0
    let color = hash % colors
    if (taken.size === colors) taken.clear()
    while (taken.has(color)) color = (color + 1) % colors
    taken.add(color)
    result.set(id, color + 1)
  }
  return result
}

/** Lists everyone once, however many windows they have open. A window with a caret stands for the person. */
export function eachPerson(people: readonly DocPerson[]): DocPerson[] {
  const result = new Map<string, DocPerson>()
  for (const person of people) {
    const known = result.get(person.id)
    if (!known || !known.at && person.at) result.set(person.id, person)
  }
  return [...result.values()]
}

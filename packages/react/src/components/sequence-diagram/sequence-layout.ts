import type { Sequence } from "@/lib/change-types"

export const sequenceMetrics = Object.freeze({
  column: 150,
  actorWidth: 124,
  actorHeight: 28,
  top: 34,
  row: 40,
  loop: 28,
  labelGap: 6,
  labelAdvance: 6.2,
  edge: 8,
})

export interface SequenceActorBox {
  id: string
  label: string
  mark: "new" | "removed" | null
  x: number
}

export interface SequenceArrow {
  label: string
  reply: boolean
  y: number
  x1: number
  x2: number
  self: boolean
}

export interface SequenceLayout {
  width: number
  height: number
  actors: SequenceActorBox[]
  arrows: SequenceArrow[]
}

/**
 * Places a sequence's actors in columns and its steps in rows; steps naming
 * an unknown actor are left out. A self-step's label sits right of its loop,
 * so the width grows to hold it when the actor is near the right edge.
 */
function layoutSequence(sequence: Sequence): SequenceLayout {
  const { column, top, row, loop, labelGap, labelAdvance, edge } = sequenceMetrics
  const index = new Map(sequence.actors.map((actor, i) => [actor.id, i]))
  const center = (i: number) => column / 2 + i * column
  const steps = sequence.steps.filter((step) => index.has(step.from) && index.has(step.to))
  const height = top + 22 + steps.length * row + 10
  const selfLabelEnds = steps
    .filter((step) => step.from === step.to)
    .map((step) => center(index.get(step.from)!) + loop + labelGap + step.label.length * labelAdvance + edge)
  return {
    width: Math.ceil(Math.max(Math.max(sequence.actors.length, 1) * column, ...selfLabelEnds)),
    height,
    actors: sequence.actors.map((actor, i) => ({
      id: actor.id,
      label: actor.label,
      mark: actor.mark ?? null,
      x: center(i),
    })),
    arrows: steps.map((step, k) => {
      const from = center(index.get(step.from)!)
      const to = center(index.get(step.to)!)
      const self = from === to
      const direction = to > from ? 1 : -1
      return {
        label: step.label,
        reply: step.reply ?? false,
        y: top + 30 + k * row,
        x1: self ? from : from + direction * 3,
        x2: self ? from : to - direction * 4,
        self,
      }
    }),
  }
}

export { layoutSequence }

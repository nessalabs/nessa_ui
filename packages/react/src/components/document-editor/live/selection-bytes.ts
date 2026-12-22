import * as Y from "yjs"
import { markdownRoot } from "./session"

/** Writes a selection as bytes that hold while the text around it changes. */
export function selectionBytes(text: Y.Text, from: number, to: number): Uint8Array {
  const [anchor, head] = [from, to].map(place => Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text, place)))
  return Uint8Array.of(anchor.length, ...anchor, ...head)
}

/** Reads a selection back as places in the text. Someone else may have sent it, so it may not be one. */
export function selectionPlaces(text: Y.Text, at: Uint8Array): [number, number] | undefined {
  if (!text.doc) return undefined
  try {
    const [length] = at
    const [anchor, head] = [at.subarray(1, 1 + length), at.subarray(1 + length)].map(bytes => {
      const place = Y.decodeRelativePosition(bytes)
      return place.tname && place.tname !== markdownRoot ? null : Y.createAbsolutePositionFromRelativePosition(place, text.doc!)
    })
    return anchor?.type === text && head?.type === text ? [anchor.index, head.index] : undefined
  } catch {
    return undefined
  }
}

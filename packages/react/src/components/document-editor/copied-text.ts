import type { SlateEditor } from "platejs"

/** Scripts written without spaces, in which a space without width tells where a line may break. */
const unspaced = String.raw`[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}\p{Script=Javanese}\p{Script=Balinese}]`
const stray = new RegExp(String.raw`(?<!${unspaced}\p{M}*)\u200B|\u200B(?!${unspaced})`, "gu")

/**
 * Returns text for another app. A live document writes a space without width where Markdown needs one
 * between a mark and a letter, and it means nothing elsewhere. One between letters of a script without
 * spaces stays, because a person put it there to let a line break.
 */
export const copiedText = (text: string) => text.replace(stray, "")

/** Keeps such spaces out of what is copied, cut or dragged to other apps. The editor's own format still has them. */
export function copyCleanly({ tf: { setFragmentData } }: { tf: Pick<SlateEditor["tf"], "setFragmentData"> }) {
  return {
    transforms: {
      setFragmentData(data: DataTransfer, origin?: "copy" | "cut" | "drag") {
        setFragmentData(data, origin)
        for (const type of ["text/plain", "text/html", "text/csv", "text/tsv"]) {
          const text = data.getData(type)
          const copied = copiedText(text)
          if (copied !== text) data.setData(type, copied)
        }
      },
    },
  }
}

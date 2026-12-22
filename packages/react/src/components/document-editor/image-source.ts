/** Tells whether a picture is written into its own address. */
export const isInlinePicture = (value: unknown) => /^\s*data:/i.test(String(value))

/** Returns an address an image may load from. In a document that others write, only a whole encrypted address will do. */
export function safeImageSource(value: unknown, shared = false) {
  if (typeof value !== "string") return undefined
  if (/^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,[a-z\d+/=]+$/i.test(value)) return value
  if (shared) return /^https:\/\//i.test(value) && URL.canParse(value) ? value : undefined
  try {
    const url = new URL(value, "https://nessa.invalid/")
    return url.protocol === "https:" || url.protocol === "http:" ? value : undefined
  } catch {
    return undefined
  }
}

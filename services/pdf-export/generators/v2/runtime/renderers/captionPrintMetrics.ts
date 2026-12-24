/** Conservative line count for the normal-white-space, anywhere-wrapping
 * caption boxes. Keep whole words where possible; assume a wide glyph for
 * every UTF-16 code unit rather than balancing by average character width. */
export function estimatedCaptionLines(caption: string | undefined, charsPerLine: number): number {
  const text = caption?.trim()
  if (!text) return 0
  const limit = Math.max(1, Math.floor(charsPerLine))
  let lines = 1
  let used = 0
  for (const word of text.split(/\s+/)) {
    if (used && used + 1 + word.length <= limit) {
      used += 1 + word.length
      continue
    }
    if (used) lines += 1
    lines += Math.floor((word.length - 1) / limit)
    used = ((word.length - 1) % limit) + 1
  }
  return lines
}

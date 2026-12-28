import { isStructuralBreak, SOFT_BREAK_CLASS } from './articleEditorQuillStructure'

// Quill's ID attributor repeats an ID for each formatted run and can put
// it on a strong/em/link node. Keep one actual span target, not a series
// of duplicate IDs, without changing the visible text or other formats.
const installAnchorClipboard = (quill: any, clipboard: any, Delta: any) => {
  let reserved = new Set<string>()
  const withRetainedIds = (index: number, length: number, action: () => any) => {
    const previous = reserved
    reserved = new Set<string>()
    const before = quill.getContents(0, index)
    const after = quill.getContents(index + length, Math.max(0, quill.getLength() - index - length))
    for (const op of [...before.ops, ...after.ops]) {
      if (typeof op.attributes?.id === 'string') reserved.add(op.attributes.id)
    }
    try { return action() } finally { reserved = previous }
  }
  const convert = clipboard.convert.bind(clipboard)
  clipboard.convert = (...args: any[]) => {
    const delta = convert(...args)
    const counts = new Map<string, number>()
    for (const op of delta.ops) {
      const id = op.attributes?.id
      if (typeof id === 'string' && id) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    if (!counts.size) return delta
    const seen = new Set(reserved)
    const result = new Delta()
    for (const op of delta.ops) {
      const { id, ...attributes } = op.attributes ?? {}
      if (typeof id !== 'string' || !id) { result.push(op); continue }
      if (!seen.has(id)) {
        seen.add(id)
        if (counts.get(id) === 1 && !Object.keys(attributes).length &&
            typeof op.insert === 'string' && !op.insert.includes('\n')) {
          result.push(op)
          continue
        }
        result.insert('\u200b', { id })
      }
      // A repeated empty target adds no visible content; retain everything else.
      if (op.insert !== '\u200b') result.insert(op.insert, attributes)
    }
    return result
  }
  const pasteHtml = clipboard.dangerouslyPasteHTML.bind(clipboard)
  clipboard.dangerouslyPasteHTML = (...args: any[]) => typeof args[0] === 'number'
    ? withRetainedIds(args[0], 0, () => pasteHtml(...args)) : pasteHtml(...args)
  const paste = clipboard.onPaste.bind(clipboard)
  clipboard.onPaste = (range: { index: number; length: number }, data: unknown) =>
    withRetainedIds(range.index, range.length, () => paste(range, data))
  clipboard.addMatcher('span[id]', (node: HTMLElement, delta: any) => {
    const id = node.getAttribute('id')
    // Materialize an empty span or an outer anchor entirely covered by nested
    // anchors. Keep existing (including legacy) target IDs verbatim.
    return id && !delta.ops.some((op: any) => op.attributes?.id === id)
      ? new Delta().insert('\u200b', { id }).concat(delta) : delta
  })
}

/** Правила вставки HTML: якоря, мягкие переносы строк, картинки без base64. */
export const installArticleClipboard = (quill: any, clipboard: any, Delta: any) => {
  installAnchorClipboard(quill, clipboard, Delta)
  clipboard.addMatcher('BR', (node: HTMLElement, delta: any) =>
    !node.classList.contains(SOFT_BREAK_CLASS) && isStructuralBreak(node)
      ? delta
      : new Delta().insert({ softbreak: true }))
  // Custom handlers in ArticleEditor upload images to S3 and insert the real URL;
  // Quill's default clipboard would insert base64 inline.
  clipboard.addMatcher('IMG', (node: HTMLElement, delta: any) =>
    (node.getAttribute?.('src') ?? '').startsWith('data:') ? new Delta() : delta)
}

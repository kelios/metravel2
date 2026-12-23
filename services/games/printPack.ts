import { fetchGameActivity } from '@/components/games/gameActivityApi'
import { parseWorksheetPayload } from '@/components/games/gameWorksheet'

import { PRINT_PACK_MAX_ITEMS, PRINT_PACK_TIMEOUT_MS, assertPrintPackActive, printPackItem, type PrintPackItem } from '@/components/games/printPackSelection'

const MAX_BYTES = 32 * 1024 * 1024
const MAX_PAGES = 100
// Published immutable font, identical to the SHA-bound ready-book cover font.
const TOC_FONT = 'https://metravel.by/travel-books/belarus-memory/4222fa0b68c1f9e06383544eecd39ebc/fonts/MarckScript-Regular.ttf'
const FONT_BYTES = 83664

async function readFile(url: string, mime: string, limit: number, signal: AbortSignal, deadline: number): Promise<Uint8Array> {
  assertPrintPackActive(signal, deadline)
  const response = await fetch(url, { signal, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' })
  try { assertPrintPackActive(signal, deadline) } catch (error) {
    await response.body?.cancel().catch(() => undefined)
    throw error
  }
  const size = response.headers.get('content-length')
  const actualMime = response.headers.get('content-type')?.split(';')[0].trim()
  const validMime = actualMime === mime || (mime === 'font/ttf' && actualMime === 'application/octet-stream')
  if (!response.ok || response.url !== url || !validMime ||
      (size !== null && (!/^\d+$/.test(size) || Number(size) > limit)) || !response.body) {
    await response.body?.cancel()
    throw new Error('Invalid pack asset')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      assertPrintPackActive(signal, deadline)
      if (done) break
      length += value.length
      if (length > limit) throw new Error('Print pack file too large')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
  if (!length) throw new Error('Empty pack asset')
  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  return bytes
}

// Operates only after explicit user action; no download is performed here.
export async function buildPrintPack(items: readonly PrintPackItem[], heading: string, language: string, signal: AbortSignal, deadline = performance.now() + PRINT_PACK_TIMEOUT_MS): Promise<Uint8Array> {
  if (items.length < 2 || items.length > PRINT_PACK_MAX_ITEMS || new Set(items.map(item => item.key)).size !== items.length) {
    throw new Error('Invalid selection')
  }
  assertPrintPackActive(signal, deadline)
  const [{ PDFDocument }, { createMarckFontkit }] = await Promise.all([
    import('@/services/book/readyBooks/pdfCoverVendor'), import('@/services/book/readyBooks/marckFontAdapter'),
  ])
  assertPrintPackActive(signal, deadline)
  const fontBytes = await readFile(TOC_FONT, 'font/ttf', FONT_BYTES, signal, deadline)
  assertPrintPackActive(signal, deadline)
  const fontkit = await createMarckFontkit(fontBytes)
  assertPrintPackActive(signal, deadline)
  const output = await PDFDocument.create()
  assertPrintPackActive(signal, deadline)
  output.registerFontkit(fontkit)
  const font = await output.embedFont(fontBytes, { subset: false })
  assertPrintPackActive(signal, deadline)
  const chars = new Set(fontkit.create(fontBytes).characterSet)
  const text = (value: string) => {
    const normalized = value.normalize('NFC').replace(/\s+/g, ' ').trim()
    if (!normalized || Array.from(normalized).some(char => !chars.has(char.codePointAt(0)!))) throw new Error('Unsupported pack title')
    return normalized
  }
  output.setTitle(text(heading))
  output.setLanguage(language)
  const toc = output.addPage([595.28, 841.89])
  toc.drawText(text(heading), { x: 42, y: 785, font, size: 25 })
  let y = 735, total = 0, bytesRemaining = MAX_BYTES
  for (const [index, item] of items.entries()) {
    assertPrintPackActive(signal, deadline)
    // Revalidate caller URL before transport, even if a future caller bypasses the catalog.
    if (!/^https:\/\/metravel\.by\/travel-games-media\/[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*\.pdf$/.test(item.url)) throw new Error('Invalid pack URL')
    let expectedPages: number | null = null
    if (item.kind === 'worksheet') {
      const detail = await fetchGameActivity(item.id, language, signal)
      assertPrintPackActive(signal, deadline)
      const current = detail && printPackItem(detail)
      const worksheet = detail && parseWorksheetPayload(detail)
      if (current?.key !== item.key || !worksheet) throw new Error('Worksheet changed')
      expectedPages = worksheet.printVariants.a4.pageCount
    }
    const bytes = await readFile(item.url, 'application/pdf', bytesRemaining, signal, deadline)
    assertPrintPackActive(signal, deadline)
    bytesRemaining -= bytes.length
    if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') throw new Error('Invalid PDF')
    const source = await PDFDocument.load(bytes, { updateMetadata: false })
    assertPrintPackActive(signal, deadline)
    const count = source.getPageCount()
    if (expectedPages !== null && count !== expectedPages) throw new Error('Worksheet page count changed')
    if (!count || total + count + 1 > MAX_PAGES) throw new Error('Too many pack pages')
    const line = text(`${index + 1}. ${item.title}`)
    let size = 17
    while (font.widthOfTextAtSize(line, size) > 440 && size > 10) size--
    if (font.widthOfTextAtSize(line, size) > 440) throw new Error('Pack title too long')
    toc.drawText(line, { x: 42, y, font, size })
    toc.drawText(String(total + 2), { x: 520, y, font, size: 17 })
    y -= 42
    assertPrintPackActive(signal, deadline)
    const pages = await output.copyPages(source, source.getPageIndices())
    assertPrintPackActive(signal, deadline)
    for (const page of pages) output.addPage(page)
    total += count
  }
  assertPrintPackActive(signal, deadline)
  const bytes = await output.save()
  assertPrintPackActive(signal, deadline)
  if (bytes.length > MAX_BYTES) throw new Error('Print pack too large')
  return bytes
}

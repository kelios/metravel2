import { resolvePastePayload } from '@/components/article/articleEditorMediaHelpers'

const image = { name: 'fixture.png', type: 'image/png' } as File
const pdf = { name: 'fixture.pdf', type: 'application/pdf' } as File
const item = (file: File, declaredType = file.type) => ({ kind: 'file', type: declaredType, getAsFile: () => file })
const clipboard = (files: File[], items: ReturnType<typeof item>[] = [], html = '', text = '') => ({
  files, items, getData: (kind: string) => kind === 'text/html' ? html : text,
}) as unknown as DataTransfer

it('chooses the first real image after a nonimage clipboard file', () => {
  expect(resolvePastePayload(clipboard([pdf, image])).file).toBe(image)
  expect(resolvePastePayload(clipboard([image, pdf])).file).toBe(image)
})
it('searches clipboard items if files contain no real image, validating the actual file MIME', () => {
  expect(resolvePastePayload(clipboard([pdf], [item(pdf, 'image/png'), item(image)])).file).toBe(image)
  expect(resolvePastePayload(clipboard([], [item(image)])).file).toBe(image)
  expect(resolvePastePayload(clipboard([pdf], [item(pdf, 'image/png')])).file).toBeUndefined()
})
it('PDF-only or text-only retains text/HTML fallback without an image upload', () => {
  for (const files of [[], [pdf]]) {
    const result = resolvePastePayload(clipboard(files, [], '<p>text</p>', 'text'))
    expect(result.file).toBeUndefined()
    expect(result.cleanedHtml).toBe('<p>text</p>')
    expect(result.knownEmbedHtml).toBeNull()
  }
})

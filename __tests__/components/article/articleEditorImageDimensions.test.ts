import { uploadImage } from '@/api/misc'
import { IMAGE_DIMENSIONS_TIMEOUT_MS, readImageDimensions, uploadImageAndInsert } from '@/components/article/articleEditorMediaHelpers'

jest.mock('@/api/misc', () => ({ uploadImage: jest.fn() }))
jest.mock('@/utils/webImageUpload', () => ({ prepareWebImageFileForUpload: jest.fn(async file => file) }))
jest.mock('@/utils/mediaUrl', () => ({ normalizeMediaUrl: (url: string) => url }))
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))

class FixtureImage {
  static current: FixtureImage
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  naturalWidth = 640
  naturalHeight = 480
  src = ''
  constructor() { FixtureImage.current = this }
}
const originalImage = global.Image
const createDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
const revokeDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')
const fixtureFile = {} as File
const create = jest.fn(() => 'blob:fixture')
const revoke = jest.fn()
beforeEach(() => {
  jest.useFakeTimers(); create.mockClear(); revoke.mockClear()
  global.Image = FixtureImage as unknown as typeof Image
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke })
})
afterEach(() => {
  jest.useRealTimers(); global.Image = originalImage
  if (createDescriptor) Object.defineProperty(URL, 'createObjectURL', createDescriptor)
  else Reflect.deleteProperty(URL, 'createObjectURL')
  if (revokeDescriptor) Object.defineProperty(URL, 'revokeObjectURL', revokeDescriptor)
  else Reflect.deleteProperty(URL, 'revokeObjectURL')
})
const read = (signal?: AbortSignal) => readImageDimensions({ file: fixtureFile, isWeb: true, hasWindow: true, signal })
it('reads dimensions normally and revokes exactly once even after a late timeout/error', async () => {
  const pending = read()
  const lateError = FixtureImage.current.onerror
  FixtureImage.current.onload?.()
  await expect(pending).resolves.toEqual({ width: 640, height: 480 })
  lateError?.(); jest.advanceTimersByTime(IMAGE_DIMENSIONS_TIMEOUT_MS)
  expect(revoke).toHaveBeenCalledTimes(1)
})
it('returns null after a hung image decode, clears listeners and revokes exactly once', async () => {
  const pending = read()
  const lateLoad = FixtureImage.current.onload
  jest.advanceTimersByTime(IMAGE_DIMENSIONS_TIMEOUT_MS)
  await expect(pending).resolves.toBeNull()
  expect(FixtureImage.current.onload).toBeNull()
  expect(FixtureImage.current.onerror).toBeNull()
  lateLoad?.(); expect(revoke).toHaveBeenCalledTimes(1)
})
it('returns null and releases preview immediately after owner unmount/abort', async () => {
  const controller = new AbortController()
  const pending = read(controller.signal)
  controller.abort()
  await expect(pending).resolves.toBeNull()
  jest.advanceTimersByTime(IMAGE_DIMENSIONS_TIMEOUT_MS)
  expect(revoke).toHaveBeenCalledTimes(1)
  await expect(read(controller.signal)).resolves.toBeNull()
  expect(create).toHaveBeenCalledTimes(1)
})
it('decoder failure releases URL', async () => {
  const pending = read(); FixtureImage.current.onerror?.()
  await expect(pending).resolves.toBeNull()
  expect(revoke).toHaveBeenCalledTimes(1)
})


it('a hung decoder after upload falls back to dimensions null and finishes loading; unmount never inserts', async () => {
  for (const unmount of [false, true]) {
    ;(uploadImage as jest.Mock).mockResolvedValueOnce({ url: 'https://example.com/image.jpg' })
    const controller = new AbortController()
    const insertImage = jest.fn()
    const setIsImageUploading = jest.fn()
    const editor = { getSelection: () => ({ index: 0, length: 0 }), root: { innerHTML: 'fixture' }, getLength: () => 1 }
    let decodeStarted!: () => void
    const started = new Promise<void>(resolve => { decodeStarted = resolve })
    const operation = uploadImageAndInsert({ file: fixtureFile, isAuthenticated: true, setIsImageUploading,
      getEditor: () => editor, insertImage,
      isCurrent: () => !controller.signal.aborted,
      readDimensions: () => { const pending = read(controller.signal); decodeStarted(); return pending },
    })
    await started
    if (unmount) controller.abort()
    else jest.advanceTimersByTime(IMAGE_DIMENSIONS_TIMEOUT_MS)
    await operation
    if (unmount) expect(insertImage).not.toHaveBeenCalled()
    else {
      expect(insertImage).toHaveBeenCalledWith('https://example.com/image.jpg', null, { index: 0, length: 0 })
      expect(setIsImageUploading).toHaveBeenLastCalledWith(false)
    }
  }
  expect(revoke).toHaveBeenCalledTimes(2)
})

import type React from 'react'
import type { Root } from 'react-dom/client'
import type { DropzoneOptions, DropzoneState } from 'react-dropzone'
import type { WebGalleryDropzoneControlsProps } from '@/components/travel/gallery/WebGalleryDropzoneControls'

let createRoot: typeof import('react-dom/client').createRoot
let act: typeof React.act
let createElement: typeof React.createElement
let Controls: React.FC<WebGalleryDropzoneControlsProps>
let props: WebGalleryDropzoneControlsProps
let live: DropzoneState
let lateDrop: DropzoneOptions['onDrop']
let root: Root
let host: HTMLDivElement

beforeAll(() => {
  // The actual DOM, RNW and react-dropzone share one React instance.
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/ui/paper', () => jest.requireActual('@/ui/paper.web.tsx'))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  const { useDropzone } = jest.requireActual<typeof import('react-dropzone')>('react-dropzone')
  const { createWebGalleryDropzoneControls } = require('@/components/travel/gallery/WebGalleryDropzoneControls')
  Controls = createWebGalleryDropzoneControls(function useObservedDropzone(options: DropzoneOptions) {
    lateDrop = options.onDrop
    live = useDropzone(options)
    return live
  })
})

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  const colors = require('@/hooks/useTheme').getThemedColors(false)
  props = {
    colors,
    styles: require('@/components/travel/gallery/styles').createGalleryStyles(colors),
    imagesCount: 0, maxImages: 3, isMobileWeb: false, isUploading: false,
    hasErrors: false, selectableCount: 0, selectedCount: 0, allSelected: false, batchUploadProgress: null,
    onFiles: jest.fn(), onTakePhoto: jest.fn(), onDeleteSelected: jest.fn(), onToggleSelectAll: jest.fn(),
  }
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const mount = async (owner = 'first') => {
  await act(async () => { root.render(createElement(Controls, { ...props, key: owner })) })
}

const input = () => host.querySelector<HTMLInputElement>('input[type=file]')!

async function select(method: string, files: File[]) {
  const previous = input()
  const previousRef = live.inputRef
  await act(async () => {
    if (method === 'picker') {
      Object.defineProperty(previous, 'files', { configurable: true, value: files })
      previous.dispatchEvent(new Event('change', { bubbles: true }))
    } else {
      const event = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: { files, types: ['Files'] } })
      previous.parentElement!.dispatchEvent(event)
    }
  })
  expect(previous.isConnected).toBe(false)
  expect(previousRef.current).toBeNull()
  expect(live.inputRef).not.toBe(previousRef)
  expect(live.inputRef.current).toBe(input())
  expect(input().files).toHaveLength(0)
  expect(live.acceptedFiles).toHaveLength(0)
  expect(live.fileRejections).toHaveLength(0)
}

describe('web gallery file lifetime', () => {
  it.each(['picker', 'drop'])('releases the %s batch after handoff even over the limit and accepts the same file again', async method => {
    await mount()
    const files = Array.from({ length: 100 }, (_, i) => new File(['A'], i + '.jpg', { type: 'image/jpeg' }))
    const first = files[0]
    await act(async () => { input().parentElement!.focus() })
    await select(method, files)
    expect(props.onFiles).toHaveBeenCalledWith(files)
    expect(document.activeElement).toBe(input().parentElement)
    await select(method, [first])
    await select(method, [first])
    expect(props.onFiles).toHaveBeenCalledTimes(3)
    expect(props.onFiles).toHaveBeenLastCalledWith([first])
  })

  it('does not steal focus from another element after drop', async () => {
    await mount()
    const outside = document.createElement('button')
    host.appendChild(outside)
    outside.focus()
    await select('drop', [new File(['A'], 'a.jpg')])
    expect(document.activeElement).toBe(outside)
  })

  it('keeps the mobile button mounted and focused while replacing the file input', async () => {
    props.isMobileWeb = true
    await mount()
    const button = host.querySelector<HTMLElement>('[data-testid="gallery-mobile-pick"]')!
    await act(async () => { button.focus() })
    await select('picker', [new File(['A'], 'a.jpg')])
    expect(button.isConnected).toBe(true)
    expect(document.activeElement).toBe(button)
  })

  it('discards late file extraction after a change of editor', async () => {
    await mount()
    const oldDrop = lateDrop!
    await mount('next')
    const currentInput = input()
    await act(async () => { oldDrop([new File(['A'], 'a.jpg')], [], new Event('drop')) })
    expect(props.onFiles).not.toHaveBeenCalled()
    expect(input()).toBe(currentInput)
  })
})

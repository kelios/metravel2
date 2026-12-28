import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import GallerySection from '@/components/travel/GallerySection'
import ImageGalleryComponent from '@/components/travel/ImageGalleryComponent.web'
import type { GalleryValueItem } from '@/components/travel/gallery/types'

export function galleryRecoveryCases(
  runDrop: (files: File[]) => Promise<void>,
  rotateSession: () => void,
  renderWithDialogs: (ui: React.ReactElement) => ReturnType<typeof render>,
) {
  const { showToast } = jest.requireMock('@/utils/toast')
  const { uploadImage, reorderGallery } = jest.requireMock('@/api/misc')
  const files = ['first', 'second', 'third'].map(name => new File([name], name + '.jpg', { type: 'image/jpeg' }))
  const photo = (id: number) => ({ id, url: `/uploads/${id}.jpg`, caption: 'caption ' + id })

  describe('first photo of a note', () => {
    const { prepareWebImageFileForUpload } = jest.requireMock('@/utils/webImageUpload')
    const invalid = new File(['B'], 'invalid.txt', { type: 'text/plain' })
    const empty = new File([], 'empty.jpg', { type: 'image/jpeg' })

    it('never creates a note for invalid, empty or locally unreadable files', async () => {
      const resolveTravelId = jest.fn(async () => '42')
      prepareWebImageFileForUpload.mockRejectedValueOnce(new Error('unreadable'))
      const screen = await render(<GallerySection images={[]} resolveTravelId={resolveTravelId} />)
      await runDrop([invalid, empty, files[0]])
      expect(screen.getAllByTestId('gallery-upload-replace')).toHaveLength(3)
      expect(prepareWebImageFileForUpload).toHaveBeenCalledTimes(1)
      expect(resolveTravelId).not.toHaveBeenCalled()
      expect(uploadImage).not.toHaveBeenCalled()
    })

    it.each(['42', null])('creates the draft once after the first usable photo (id=%s)', async id => {
      const resolveTravelId = jest.fn(async () => id)
      if (id) uploadImage.mockResolvedValueOnce(photo(2)).mockResolvedValueOnce(photo(3))
      const screen = await render(<GallerySection images={[]} resolveTravelId={resolveTravelId} />)
      await runDrop([invalid, files[1], files[2]])
      expect(screen.getByTestId('gallery-upload-replace').props.accessibilityLabel).toBe('Заменить, фото 1')
      expect(resolveTravelId).toHaveBeenCalledTimes(1)
      expect(prepareWebImageFileForUpload.mock.invocationCallOrder[0]).toBeLessThan(resolveTravelId.mock.invocationCallOrder[0])
      expect(uploadImage).toHaveBeenCalledTimes(id ? 2 : 0)
      if (id) {
        expect(uploadImage.mock.calls.map(([body]: [FormData]) => body.get('id'))).toEqual(['42', '42'])
      } else {
        expect(screen.getAllByTestId('gallery-upload-failure')).toHaveLength(3)
      }
    })

    it.each(['preparation', 'draft creation'])('respects cancellation during %s', async stage => {
      let resume!: () => void
      const pending = new Promise<void>(resolve => { resume = resolve })
      const resolveTravelId = jest.fn(async () => {
        if (stage === 'draft creation') await pending
        return '42'
      })
      if (stage === 'preparation') prepareWebImageFileForUpload.mockImplementationOnce(async () => {
        await pending
        return files[0]
      })
      showToast.mockClear()
      const screen = await renderWithDialogs(<GallerySection images={[]} resolveTravelId={resolveTravelId} />)
      await runDrop([files[0]])
      await fireEvent.press(screen.getByTestId('delete-image-button'))
      await fireEvent.press(screen.getByTestId('confirm-delete'))
      await act(async () => { resume() })
      expect(resolveTravelId).toHaveBeenCalledTimes(stage === 'preparation' ? 0 : 1)
      expect(uploadImage).not.toHaveBeenCalled()
      expect(showToast).not.toHaveBeenCalled()
      expect(screen.queryByTestId('gallery-refresh-unknown')).toBeNull()
    })

    it('never takes a different owner that appeared while preparing the first photo', async () => {
      let finish!: (file: File) => void
      prepareWebImageFileForUpload.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      const resolveTravelId = jest.fn(async () => '42')
      const screen = await render(<GallerySection images={[]} resolveTravelId={resolveTravelId} />)
      await runDrop([files[0]])
      await screen.rerender(<GallerySection images={[photo(3)]} travelId="43" resolveTravelId={resolveTravelId} />)
      await act(async () => { finish(files[0]) })
      expect(resolveTravelId).not.toHaveBeenCalled()
      expect(uploadImage).not.toHaveBeenCalled()
      expect(screen.getByTestId('gallery-caption-input-3')).toBeTruthy()
      expect(screen.getAllByTestId('delete-image-button')).toHaveLength(1)
    })
  })

  describe('desktop selection through react-dropzone', () => {
    let width: jest.SpyInstance
    beforeEach(() => {
      width = jest.spyOn(require('@/hooks/useResponsive'), 'useResponsiveWidth').mockReturnValue(1280)
      showToast.mockClear()
    })
    afterEach(() => width.mockRestore())

    async function select(method: string, selected: File[], maxImages: number) {
      const report = jest.fn()
      const screen = await render(<ImageGalleryComponent collection="gallery" idTravel="42"
        maxImages={maxImages} initialImages={[]} onChange={report} />)
      const input = screen.container.queryAll(node => node.type === 'input', { includeSelf: true })
        .find(node => node.props.multiple)
      const root = screen.container.queryAll(node => node.type === 'div', { includeSelf: true })
        .find(node => node.props.onDrop)
      const event = { preventDefault: jest.fn(), persist: jest.fn() }
      await act(async () => {
        if (method === 'picker') input!.props.onChange({ ...event, target: { files: selected } })
        else root!.props.onDrop({ ...event, type: 'drop', dataTransfer: { files: selected, types: ['Files'] } })
      })
      expect(event.preventDefault).toHaveBeenCalled()
      const nextInput = screen.container.queryAll(node => node.type === 'input', { includeSelf: true })
        .find(node => node.props.multiple)!
      const nextRoot = screen.container.queryAll(node => node.type === 'div', { includeSelf: true })
        .find(node => node.props.onDrop)!
      expect(nextInput).not.toBe(input)
      return { screen, report, input: nextInput, root: nextRoot }
    }

    it.each(['picker', 'drop'])('rejects the whole mixed batch above the limit via %s', async method => {
      const invalid = new File(['B'], 'b.txt', { type: 'text/plain' })
      const { screen } = await select(method, [files[0], invalid], 1)
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'info' }))
      expect(screen.queryByTestId('gallery-upload-replace')).toBeNull()
      expect(screen.getByText('Загружено 0 из 1')).toBeTruthy()
      expect(uploadImage).not.toHaveBeenCalled()
    })

    it.each(['picker', 'drop'])('retains the invalid slot and replaces it at the limit via %s', async method => {
      const invalid = new File(['B'], 'b.txt', { type: method === 'picker' ? '' : 'text/plain' })
      uploadImage.mockResolvedValueOnce(photo(1)).mockResolvedValueOnce(photo(3)).mockResolvedValueOnce(photo(2))
      const { screen, report } = await select(method, [files[0], invalid, files[2]], 3)
      const replace = await screen.findByTestId('gallery-upload-replace')
      expect(replace.props.accessibilityLabel).toBe('Заменить, фото 2')
      expect(screen.getByText(/Этот формат пока не загружается/)).toBeTruthy()
      expect(uploadImage).toHaveBeenCalledTimes(2)
      const input = screen.container.queryAll(node => node.type === 'input', { includeSelf: true })
        .find(node => node.props['data-testid'] === 'gallery-replace-input')!
      input.props.ref.current.click = jest.fn()
      await fireEvent.press(replace)
      await act(async () => { input.props.onChange({ currentTarget: { files: [files[1]] } }) })
      expect(uploadImage).toHaveBeenCalledTimes(3)
      expect(report.mock.calls.at(-1)[0].map((item: GalleryValueItem) => item.id)).toEqual(['1', '2', '3'])
      expect(screen.getByText('Загружено 3 из 3')).toBeTruthy()
    })

    it('disables the picker and swallows dragover and drop while uploading', async () => {
      let finish!: (value: ReturnType<typeof photo>) => void
      uploadImage.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      const { screen, root, input } = await select('drop', [files[0]], 3)
      expect(input.props.disabled).toBe(true)
      expect(root.props['aria-disabled']).toBe(true)
      expect(root.props.onClick).toBeFalsy()
      expect(root.props.onKeyDown).toBeFalsy()
      expect(screen.queryByText('Перетащите сюда изображения')).toBeNull()
      for (const handler of [root.props.onDragOver, root.props.onDrop]) {
        const event = { preventDefault: jest.fn(), stopPropagation: jest.fn() }
        handler(event)
        expect(event.preventDefault).toHaveBeenCalledTimes(1)
        expect(event.stopPropagation).toHaveBeenCalledTimes(1)
      }
      await act(async () => { finish(photo(1)) })
      expect(uploadImage).toHaveBeenCalledTimes(1)
      expect(input.props.disabled).toBe(false)
      expect(screen.getByText('Перетащите сюда изображения')).toBeTruthy()
    })
  })

  it('does not PATCH the travel id or a partial list when the retry returns only a URL', async () => {
    showToast.mockClear()
    const report = jest.fn()
    uploadImage.mockResolvedValueOnce(photo(1)).mockRejectedValueOnce({ status: 429 })
      .mockResolvedValueOnce(photo(3)).mockResolvedValueOnce({ url: '/gallery/42/b.jpg' })
    const screen = await render(<ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} onChange={report} />)
    await runDrop(files)
    await fireEvent.press(await screen.findByTestId('gallery-upload-retry'))
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      text2: expect.stringContaining('Порядок фото не сохранён'),
    })), { timeout: 2000 })
    expect(reorderGallery).not.toHaveBeenCalled()
    expect(report.mock.calls.at(-1)[0].map((item: GalleryValueItem) => item.url))
      .toEqual([expect.stringContaining('/1.jpg'), expect.stringContaining('/3.jpg'), expect.stringContaining('/gallery/42/b.jpg')])
  })

  it('retries only the second file in its original slot after form echo and double press', async () => {
    const report = jest.fn()
    function Wizard() {
      const [images, setImages] = React.useState<GalleryValueItem[]>([])
      return <GallerySection travelId={42} images={images} maxImages={3}
        onChange={items => { report(items); setImages(items) }} />
    }
    const screen = await render(<Wizard />)
    uploadImage.mockResolvedValueOnce(photo(1)).mockRejectedValueOnce({ status: 429 })
      .mockResolvedValueOnce(photo(3)).mockResolvedValueOnce({ data: photo(2) })
    await runDrop(files)
    const button = await screen.findByTestId('gallery-upload-retry')
    expect(screen.getByText('Загружено 2 из 3')).toBeTruthy()
    expect(report.mock.calls.at(-1)[0].map((item: GalleryValueItem) => item.id)).toEqual(['1', '3'])
    await act(async () => { button.props.onPress(); button.props.onPress() })
    expect(uploadImage).toHaveBeenCalledTimes(4)
    expect(uploadImage.mock.calls[3][0].get('file')).toBe(files[1])
    expect(uploadImage.mock.calls[3][0].get('id')).toBe('42')
    expect(uploadImage.mock.calls[3][0].get('collection')).toBe('gallery')
    expect(report.mock.calls.at(-1)[0].map((item: GalleryValueItem) => item.id)).toEqual(['1', '2', '3'])
    expect(report.mock.calls.at(-1)[0][1].caption).toBe('caption 2')
    expect(screen.queryByTestId('gallery-upload-failure')).toBeNull()
    await waitFor(() => expect(reorderGallery).toHaveBeenCalledWith(42, ['1', '2', '3'], expect.anything()), { timeout: 2000 })
  })

  it('keeps the existing caption and position when the retry resolves to a later server row', async () => {
    const report = jest.fn()
    uploadImage.mockRejectedValueOnce({ status: 429 }).mockResolvedValueOnce(photo(2))
      .mockResolvedValueOnce(photo(3)).mockResolvedValueOnce({ ...photo(3), caption: '' })
    const screen = await render(<ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} onChange={report} />)
    await runDrop(files)
    await fireEvent.press(await screen.findByTestId('gallery-upload-retry'))
    await waitFor(() => expect(screen.queryByTestId('gallery-upload-failure')).toBeNull())
    expect(report.mock.calls.at(-1)[0].map((item: GalleryValueItem) => item.caption)).toEqual(['caption 2', 'caption 3'])
    expect(uploadImage).toHaveBeenCalledTimes(4)
  })

  it.each([true, false])('allows offline retry only before dispatch (dispatched=%s)', async dispatched => {
    uploadImage.mockImplementationOnce((_body: FormData, _progress: unknown, scope: { onDispatch(): void }) => {
      if (dispatched) scope.onDispatch()
      throw new Error('Failed to fetch')
    })
    const screen = await render(<ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} />)
    await runDrop(files.slice(0, 1))
    expect(await screen.findByTestId('gallery-upload-failure')).toBeTruthy()
    expect(Boolean(screen.queryByTestId('gallery-upload-retry'))).toBe(!dispatched)
    expect(uploadImage).toHaveBeenCalledTimes(1)
  })

  it('retires retry after logout even if a stale press callback survives', async () => {
    uploadImage.mockRejectedValueOnce({ status: 429 })
    const gallery = () => <ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} />
    const screen = await render(gallery())
    await runDrop(files.slice(0, 1))
    const press = (await screen.findByTestId('gallery-upload-retry')).props.onPress
    rotateSession()
    await act(async () => { press() })
    await screen.rerender(gallery())
    expect(screen.queryByTestId('gallery-upload-failure')).toBeNull()
    expect(uploadImage).toHaveBeenCalledTimes(1)
  })

  it('explains an unexpected local preparation error without exposing internal details', async () => {
    const { prepareWebImageFileForUpload } = jest.requireMock('@/utils/webImageUpload')
    prepareWebImageFileForUpload.mockRejectedValueOnce(new Error('internal processing error'))
    const screen = await render(<ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} />)
    await runDrop(files.slice(0, 1))
    expect(await screen.findByText(/Этот файл не удалось добавить в галерею/)).toBeTruthy()
    expect(screen.queryByText(/internal processing error/)).toBeNull()
    expect(uploadImage).not.toHaveBeenCalled()
  })

  it('offers replacement when compression could not meet the upload size limit', async () => {
    const oversized = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'large.jpg', { type: 'image/jpeg' })
    const screen = await render(<ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} />)
    await runDrop([oversized])
    expect(await screen.findByTestId('gallery-upload-replace')).toBeTruthy()
    expect(screen.queryByTestId('gallery-upload-retry')).toBeNull()
    expect(uploadImage).not.toHaveBeenCalled()
  })

  it('keeps the rejection free of preview timers and replaces it at the limit', async () => {
    uploadImage.mockRejectedValueOnce({ status: 413 }).mockResolvedValueOnce(photo(2))
    const screen = await render(<ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} maxImages={1} />)
    const timer = jest.spyOn(global, 'setTimeout')
    try {
      await runDrop(files.slice(0, 1))
      expect(timer.mock.calls.filter(([, ms]) => ms === 45000 || ms === 60000)).toHaveLength(0)
    } finally { timer.mockRestore() }
    const input = screen.container.queryAll(node => node.type === 'input', { includeSelf: true })
      .find(node => node.props['data-testid'] === 'gallery-replace-input')
    if (!input?.props.ref?.current) throw new Error('Missing replacement file input')
    input.props.ref.current.click = jest.fn()
    await fireEvent.press(await screen.findByTestId('gallery-upload-replace'))
    expect(input.props.ref.current.click).toHaveBeenCalledTimes(1)
    await act(async () => { input.props.onChange({ currentTarget: { files: [files[1]] } }) })
    await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(2))
    expect(uploadImage.mock.calls[1][0].get('file')).toBe(files[1])
    expect(screen.getByText('Загружено 1 из 1')).toBeTruthy()
    expect(screen.queryByTestId('gallery-upload-failure')).toBeNull()
  })

  it('releases the retry when the author removes the rejected file', async () => {
    uploadImage.mockRejectedValueOnce({ status: 429 })
    const screen = await render(<ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} />)
    await runDrop(files.slice(0, 1))
    const press = (await screen.findByTestId('gallery-upload-retry')).props.onPress
    await fireEvent.press(screen.getByTestId('gallery-upload-dismiss'))
    await act(async () => { press() })
    expect(uploadImage).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('gallery-upload-failure')).toBeNull()
  })

  it('offers replacement instead of replay for a validation rejection', async () => {
    uploadImage.mockRejectedValueOnce({ status: 413 })
    const screen = await render(<ImageGalleryComponent collection="gallery" idTravel="42" initialImages={[]} />)
    await runDrop(files.slice(0, 1))
    expect(await screen.findByTestId('gallery-upload-replace')).toBeTruthy()
    expect(screen.queryByTestId('gallery-upload-retry')).toBeNull()
    await fireEvent.press(screen.getByTestId('gallery-upload-dismiss'))
    expect(screen.queryByTestId('gallery-upload-failure')).toBeNull()
    expect(uploadImage).toHaveBeenCalledTimes(1)
  })
}

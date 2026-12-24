/** @jest-environment jsdom */
import React from 'react'
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react'
import SelectedStickerAction from '@/components/books/edition/SelectedStickerAction.web'
import {buildSelectedStickerPdf} from '@/services/book/readyBooks/selectedStickers.web'
import current from '@/data/travelBooks/manifest.json'
import type {PublishedBook} from '@/services/book/readyBooks/publication'
jest.mock('@/services/book/readyBooks/selectedStickers.web',()=>({buildSelectedStickerPdf:jest.fn()}))
jest.mock('@/components/books/bookCopy',()=>({useBookCopy:()=>((key:string)=>key)}))
jest.mock('expo-router',()=>({useFocusEffect:()=>undefined}))
const book=current.books.find(item=>item.id==='belarus-memory') as unknown as PublishedBook
const build=jest.mocked(buildSelectedStickerPdf)
it('only prepares explicit chosen marks; a cancelled promise creates no URL, successful output has separate preview/download',async()=>{
  const create=jest.fn(()=> 'blob:sticker-fixture'),revoke=jest.fn()
  const oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL
  URL.createObjectURL=create;URL.revokeObjectURL=revoke
  let finish!:(value:Uint8Array)=>void
  build.mockReturnValueOnce(new Promise(resolve=>{finish=resolve}))
  const view=render(<SelectedStickerAction book={book} profileId="album-a5"/>)
  try{
    expect(build).not.toHaveBeenCalled()
    const prepare=screen.getByRole('button',{name:'selectedStickersPrepare'}) as HTMLButtonElement
    expect(prepare.disabled).toBe(true)
    const boxes=screen.getAllByRole('checkbox')
    fireEvent.click(boxes[0]);fireEvent.click(boxes[4])
    expect(build).not.toHaveBeenCalled()
    await act(async()=>fireEvent.click(prepare))
    expect(build.mock.calls[0].slice(0,4)).toEqual([book,'album-a5','color',[book.stops[0].id,book.stops[4].id]])
    fireEvent.click(screen.getByText('screenPdfCancel'))
    expect(build.mock.calls[0][4].aborted).toBe(true)
    // Ждём конца подготовки по состоянию кнопки: `import()` внутри неё длится дольше любой угаданной паузы.
    await act(async()=>finish(new Uint8Array([1,2,3])))
    await waitFor(()=>expect(prepare.disabled).toBe(false))
    expect(create).not.toHaveBeenCalled()
    expect(screen.queryByText('selectedStickersPreview')).toBeNull()
    build.mockResolvedValueOnce(new Uint8Array([1,2,3]))
    await act(async()=>fireEvent.click(prepare))
    expect((await screen.findByText('selectedStickersPreview')).getAttribute('href')).toBe('blob:sticker-fixture')
    const download=screen.getByText('selectedStickersDownload') as HTMLAnchorElement
    expect(download.getAttribute('href')).toBe('blob:sticker-fixture')
    expect(download.download).toBe('belarus-memory-selected-stickers-color.pdf')
    fireEvent.click(boxes[0])
    expect(revoke).toHaveBeenCalledWith('blob:sticker-fixture')
    expect(screen.queryByText('selectedStickersDownload')).toBeNull()
  }finally{view.unmount();URL.createObjectURL=oldCreate;URL.revokeObjectURL=oldRevoke}
})

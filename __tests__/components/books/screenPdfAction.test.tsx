/** @jest-environment jsdom */
import React from 'react'
import {act,fireEvent,render,screen} from '@testing-library/react'
import ScreenPdfAction from '@/components/books/edition/ScreenPdfAction.web'
import {buildScreenPdf} from '@/services/book/readyBooks/screenPdf.web'
import current from '@/data/travelBooks/manifest.json'
import type {PublishedBook} from '@/services/book/readyBooks/publication'
jest.mock('@/services/book/readyBooks/screenPdf.web',()=>({buildScreenPdf:jest.fn()}))
jest.mock('@/components/books/bookCopy',()=>({useBookCopy:()=>((key:string)=>key)}))
jest.mock('expo-router',()=>({useFocusEffect:()=>undefined}))
const book=current.books.find(item=>item.id==='belarus-photo-memory') as unknown as PublishedBook
const original=book.artifacts.find(a=>a.profileId==='album-a5'&&a.purpose==='read'&&a.component==='body')!
const build=jest.mocked(buildScreenPdf)
it('only prepares on explicit click, never exposes cancelled result, and offers a separate user download',async()=>{
  const create=jest.fn(()=> 'blob:screen-fixture')
  const revoke=jest.fn()
  const oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL
  URL.createObjectURL=create;URL.revokeObjectURL=revoke
  let finish!:(value:Uint8Array)=>void
  build.mockReturnValueOnce(new Promise(resolve=>{finish=resolve}))
  const view=render(<ScreenPdfAction book={book} profileId="album-a5" original={original}/>)
  try{
    expect(build).not.toHaveBeenCalled()
    await act(async()=>fireEvent.click(screen.getByText('screenPdfPrepare')))
    expect(build).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByText('screenPdfCancel'))
    expect(build.mock.calls[0][2].aborted).toBe(true)
    await act(async()=>{finish(new Uint8Array([1,2,3]));await new Promise(resolve=>setTimeout(resolve,5))})
    expect(create).not.toHaveBeenCalled()
    expect(screen.queryByText('screenPdfDownload')).toBeNull()
    build.mockResolvedValueOnce(new Uint8Array([1,2,3]))
    await act(async()=>{fireEvent.click(screen.getByText('screenPdfPrepare'));await new Promise(resolve=>setTimeout(resolve,5))})
    const link=screen.getByText('screenPdfDownload') as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe('blob:screen-fixture')
    expect(link.download).toContain('screenPdfTitle.pdf')
  }finally{view.unmount();URL.createObjectURL=oldCreate;URL.revokeObjectURL=oldRevoke}
})

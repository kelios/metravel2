/** @jest-environment jsdom */
import React from 'react'
import { act,fireEvent,render,screen } from '@testing-library/react'
import PrintLaterAction from '@/components/books/edition/PrintLaterAction.web'
import PrintLaterShelf from '@/components/books/catalog/PrintLaterShelf.web'
import {clearPrintLater,togglePrintLater} from '@/services/book/readyBooks/printLater.web'
import {readyBooks} from '@/services/book/readyBooks/catalog'
import type {PublishedBook} from '@/services/book/readyBooks/publication'

jest.mock('@/components/books/bookCopy',()=>({useBookCopy:()=>((key:string)=>key)}))
jest.mock('@/components/books/edition/EditionParts.web',()=>({useEditionLink:()=>()=>undefined}))
beforeEach(()=>{clearPrintLater()})

it('stores selected real edition and profile locally, opens the exact current print page, removes without server traffic',()=>{
  const book=readyBooks[0] as unknown as PublishedBook
  render(<><PrintLaterAction book={book} profileId="album-a5"/><PrintLaterShelf/></>)
  fireEvent.click(screen.getByText('printLaterSave'))
  expect(screen.getByText('printLaterSaved').getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByText('printLaterOpen').getAttribute('href')).toBe(`/books/${book.slug}?profile=album-a5#book-print-files`)
  fireEvent.click(screen.getByText('printLaterRemoveShort'))
  expect(screen.getByText('printLaterEmpty')).toBeTruthy()
})
it('keeps a saved edition when only its page text layer was added',()=>{
  const book=readyBooks[0] as unknown as PublishedBook
  const withText={...book,revision:book.revision+'.text.0123456789ab'}
  act(()=>{togglePrintLater({bookId:book.id,revision:withText.revision,profileId:'album-a5'})})
  render(<><PrintLaterAction book={book} profileId="album-a5"/><PrintLaterShelf/></>)
  expect(screen.queryByText('printLaterRevised')).toBeNull()
  expect(screen.getByText('printLaterOpen')).toBeTruthy()
  fireEvent.click(screen.getByText('printLaterSaved'))
  expect(screen.getByText('printLaterEmpty')).toBeTruthy()
})
it('does not silently replace stale revision; explicit clear is confirmed',()=>{
  const book=readyBooks[0]
  act(()=>{togglePrintLater({bookId:book.id,revision:'old-fixture',profileId:'album-a5'})})
  render(<PrintLaterShelf/>)
  expect(screen.getByText('printLaterRevised')).toBeTruthy()
  expect(screen.queryByText('printLaterOpen')).toBeNull()
  expect(screen.getByText('printLaterOpenCurrent')).toBeTruthy()
  fireEvent.click(screen.getByText('printLaterClear'))
  expect(screen.getByText('printLaterClearConfirm')).toBeTruthy()
  fireEvent.click(screen.getByText('printLaterClear'))
  expect(screen.getByText('printLaterEmpty')).toBeTruthy()
})

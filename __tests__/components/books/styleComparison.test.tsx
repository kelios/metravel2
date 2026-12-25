/** @jest-environment jsdom */
import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import EditionStyleComparison from '@/components/books/edition/EditionStyleComparison.web'
import { loadReadyBookMetadata, type ReadyBookSummary } from '@/services/book/readyBooks/bookMetadata'
import type { PublishedBook } from '@/services/book/readyBooks/publication'
import { comparableStopPage } from '@/services/book/readyBooks/styleComparison'
import { publishedFixture } from '../../services/book/readyBooks/publicationFixtures'

jest.mock('@/services/book/readyBooks/bookMetadata', () => ({ loadReadyBookMetadata: jest.fn() }))
jest.mock('@/components/books/bookCopy', () => ({ useBookCopy: () => (key:string)=>key }))
jest.mock('@/components/books/edition/EditionParts.web', () => ({ useEditionLink:()=>()=>undefined }))
const load = jest.mocked(loadReadyBookMetadata)

it('loads only explicit alternatives, compares exact active stop, and ignores close-raced metadata', async () => {
  const book=publishedFixture()
  const variant={...book,id:'comparison-photo',slug:'comparison-photo',visualStyle:'photo',
    stops:book.stops.map((stop,index)=>index===1?{...stop,page:13}:stop),
  } as PublishedBook
  const stop=book.stops[1]
  const candidates=[variant] as unknown as ReadyBookSummary[]
  let deliver!: (value:PublishedBook)=>void
  load.mockReturnValueOnce(new Promise(resolve=>{deliver=resolve}))
  const view=render(<EditionStyleComparison book={book} profileId="album-a5" activeStopId={stop.id} candidates={candidates}/>)
  expect(load).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('compareStyles'))
  expect(load).toHaveBeenCalledTimes(1)
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe(stop.id)
  fireEvent.click(screen.getByText('close'))
  await act(async()=>deliver(variant))
  expect(screen.queryByText('compareOpenEdition')).toBeNull()
  load.mockResolvedValueOnce(variant)
  await act(async()=>fireEvent.click(screen.getByText('compareStyles')))
  const link=screen.getByText('compareOpenEdition') as HTMLAnchorElement
  expect(link.getAttribute('href')).toBe(`/books/comparison-photo?profile=album-a5&stop=${encodeURIComponent(stop.id)}`)
  expect(view.container.querySelectorAll('img')).toHaveLength(2)
  expect([...view.container.querySelectorAll('img')].map(node=>node.getAttribute('src'))).toEqual([
    comparableStopPage(book,book,stop.id,'album-a5')!.page.uri,
    comparableStopPage(variant,book,stop.id,'album-a5')!.page.uri,
  ])
})

it('displays the exact three legacy sibling metadata previews from explicit catalogue summaries',async()=>{
  const book=publishedFixture()
  const stop=book.stops[0]
  const variants=['photo','graphic','fantasy'].map(style=>({...book,id:style,slug:style,visualStyle:style,
    preview:book.preview.map(group=>({...group,pages:group.pages.map(page=>({...page,
      uri:`https://metravel.by/travel-books/${style}/${book.revision}/${group.profileId}/preview-${group.component}-${page.number}.webp`
    }))})),
  } as PublishedBook))
  const legacy=variants.map(variant=>Object.fromEntries(Object.entries(variant).filter(([key])=>key!=='kind')) as unknown as PublishedBook)
  for(const variant of legacy)load.mockResolvedValueOnce(variant)
  const view=render(<EditionStyleComparison book={book} profileId="album-a5" activeStopId={stop.id} candidates={variants as unknown as ReadyBookSummary[]}/>)
  await act(async()=>fireEvent.click(screen.getByText('compareStyles')))
  const links=screen.getAllByText('compareOpenEdition') as HTMLAnchorElement[]
  expect(links.map(link=>link.getAttribute('href'))).toEqual(variants.map(variant=>`/books/${variant.slug}?profile=album-a5&stop=${encodeURIComponent(stop.id)}`))
  const sources=[...view.container.querySelectorAll('img')].map(node=>node.getAttribute('src'))
  expect(sources).toEqual([book,...variants].map(variant=>variant.preview.find(group=>group.profileId==='album-a5'&&group.component==='body')!.pages.find(page=>page.number===stop.page)!.uri))
  expect(new Set(sources).size).toBe(4)
})

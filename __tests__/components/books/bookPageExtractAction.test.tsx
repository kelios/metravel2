import React from 'react';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import BookPageExtract from '@/components/books/preview/BookPageExtract.web';
import {publishedFixture} from '../../services/book/readyBooks/publicationFixtures';
const mockExtract=jest.fn(),mockDownload=jest.fn();
jest.mock('@/services/book/readyBooks/pageExtract',()=>({extractBookPages:(...args:unknown[])=>mockExtract(...args)}));
jest.mock('@/utils/downloadUrlOnWeb',()=>({downloadBlobOnWeb:(...args:unknown[])=>mockDownload(...args)}));
jest.mock('@/components/books/bookCopy',()=>({useBookCopy:()=>((key:string)=>key)}));
it('does not restart a cancelled PDF until extraction settles or offer its late blob',async()=>{
  const book=publishedFixture();let settle!:(blob:Blob)=>void;
  mockExtract.mockImplementationOnce(()=>new Promise(resolve=>{settle=resolve;}));
  const ui=render(<BookPageExtract book={book} profileId="album-a5" page={book.stops[0].page}/>);ui.container.querySelector('details')!.open=true;
  fireEvent.click(screen.getByRole('button',{name:'extractPlacePages'}));
  fireEvent.click(screen.getByRole('button',{name:'extractPrepare'}));await waitFor(()=>expect(mockExtract).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole('button',{name:'bookPackCancel'}));expect(mockExtract.mock.calls[0][1].aborted).toBe(true);
  expect(screen.queryByRole('button',{name:'extractPrepare'})).toBeNull();
  await act(async()=>settle(new Blob(['late'])));expect(mockDownload).not.toHaveBeenCalled();expect(screen.queryByRole('button',{name:'extractDownload'})).toBeNull();
  expect(screen.getByRole('button',{name:'extractPrepare'})).toBeTruthy();
});

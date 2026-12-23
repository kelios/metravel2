import React from 'react';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import BookPackAction from '@/components/books/edition/BookPackAction.web';
import {bookPackPlan} from '@/services/book/readyBooks/bookPackPlan';
import {publishedFixture} from '../../services/book/readyBooks/publicationFixtures';
const mockBuild=jest.fn(),mockDownload=jest.fn();
jest.mock('@/services/book/readyBooks/bookPackArchive',()=>({buildBookPackArchive:(...args:unknown[])=>mockBuild(...args)}));
jest.mock('@/utils/downloadUrlOnWeb',()=>({downloadBlobOnWeb:(...args:unknown[])=>mockDownload(...args)}));
jest.mock('@/components/books/bookCopy',()=>({useBookCopy:()=>((key:string)=>key)}));
function fixture(){const book=publishedFixture(),profileId='album-a5' as const;
  const sample=book.artifacts.find(a=>a.profileId===profileId)!;
  return {...book,artifacts:[...book.artifacts,{...sample,id:'instruction',purpose:'instructions' as const,component:'instructions' as const}]};
}
const plan=()=>bookPackPlan(fixture(),'album-a5','home-rings')!;
beforeEach(()=>{mockBuild.mockReset();mockDownload.mockReset();});
it('selects only the exact physical format plus published instruction (#4616)',()=>{
  const book=fixture();const pack=bookPackPlan(book,'album-a5','home-rings')!;
  expect(pack.entries.map(entry=>[entry.file.purpose,entry.file.component])).toEqual([['home-rings','body'],['home-rings','cover'],['instructions','instructions']]);
  expect(pack.entries.every(entry=>entry.file.profileId==='album-a5'&&entry.file.revision===book.revision)).toBe(true);
  expect(pack.bytes).toBe(pack.entries.reduce((sum,entry)=>sum+entry.file.bytes,0));
  expect(bookPackPlan(book,'pocket-150x100','home-rings')).toBeNull();
  expect(bookPackPlan(publishedFixture(),'album-a5','home-rings')).toBeNull();
});
it('discards late completion after explicit cancel and only downloads ready archive on a second click',async()=>{
  let finish!:(blob:Blob)=>void;mockBuild.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));mockDownload.mockReturnValue(true);
  const selected=plan();render(<BookPackAction plan={selected}/>);
  fireEvent.click(screen.getByRole('button',{name:'bookPackPrepare'}));await waitFor(()=>expect(mockBuild).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole('button',{name:'bookPackCancel'}));expect(mockBuild.mock.calls[0][1].aborted).toBe(true);
  expect(screen.getByRole('status').textContent).toBe('bookGenerationCancelling');
  expect(screen.queryByRole('button',{name:'bookPackPrepare'})).toBeNull();
  expect(mockBuild).toHaveBeenCalledTimes(1);
  await act(async()=>finish(new Blob(['late'])));expect(mockDownload).not.toHaveBeenCalled();
  const fresh=new Blob(['fixture']);mockBuild.mockResolvedValueOnce(fresh);
  fireEvent.click(screen.getByRole('button',{name:'bookPackPrepare'}));await screen.findByRole('button',{name:'bookPackDownload'});
  expect(mockDownload).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'bookPackDownload'}));expect(mockDownload).toHaveBeenCalledWith(fresh,selected.filename);
});

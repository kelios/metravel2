import React from 'react';
import {render,screen} from '@testing-library/react';
import manifest from '@/data/travelBooks/manifest.json';
import EditionDownloads from '@/components/books/edition/EditionDownloads.web';
import {publishedBookSchema,type PublishedArtifact} from '@/services/book/readyBooks/publication';

jest.mock('@/components/books/bookCopy',()=>({useBookCopy:()=>((key:string)=>key)}));
jest.mock('@/components/books/edition/ScreenPdfAction.web',()=>({__esModule:true,default:({profileId}:{profileId:string})=><div data-testid="screen-pdf">{profileId}</div>}));
jest.mock('@/components/books/edition/SelectedStickerAction.web',()=>({__esModule:true,default:({profileId}:{profileId:string})=><div data-testid="stickers">{profileId}</div>}));

it('keeps one screen PDF and one sticker block after every size change',()=>{
  const errors=jest.spyOn(console,'error').mockImplementation(()=>undefined);
  const book=publishedBookSchema.parse(manifest.books.find(item=>item.id==='poland-memory'));
  const downloads=(profileId:PublishedArtifact['profileId'])=><EditionDownloads book={book} profileId={profileId} details="" onRequested={()=>undefined} sectionId="downloads" printSectionId="print"/>;
  const ui=render(downloads('pocket-150x100'));
  for(const profileId of ['album-a5','pocket-150x100','album-a5'] as const){
    ui.rerender(downloads(profileId));
    expect(screen.getAllByTestId('screen-pdf').map(node=>node.textContent)).toEqual([profileId]);
    expect(screen.getAllByTestId('stickers').map(node=>node.textContent)).toEqual([profileId]);
  }
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
});

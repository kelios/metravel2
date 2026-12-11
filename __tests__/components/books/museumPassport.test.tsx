import React from 'react';
import {fireEvent,render,screen,within} from '@testing-library/react';
import MuseumPassportDetails from '@/components/books/MuseumPassportDetails.web';
import {museumPassportFixture} from '../../services/book/readyBooks/museumPassportFixture';
import {translate} from '@/i18n';
import {trackReadyBookEvent} from '@/utils/growthFunnelAnalytics';

jest.mock('@/components/books/BooksFrame',()=>({BooksFrame:({children}:React.PropsWithChildren)=><main>{children}</main>}));
jest.mock('expo-router',()=>({useRouter:()=>({push:jest.fn()}),useLocalSearchParams:()=>({})}));
jest.mock('@/utils/growthFunnelAnalytics',()=>({trackReadyBookEvent:jest.fn()}));

it('downloads four distinct exact files and exposes print geometry without embedding PDFs',()=>{
  const passport=museumPassportFixture(),{container}=render(<MuseumPassportDetails passport={passport}/>);
  const downloads=Array.from(container.querySelectorAll('a[download]'));
  expect(downloads.map(anchor=>anchor.getAttribute('href'))).toEqual([passport.read.uri,passport.booklet.uri,passport.wrapCover.uri,passport.stickers.uri]);
  expect(downloads.map(anchor=>anchor.getAttribute('download'))).toEqual(['read.pdf','booklet-a3.pdf','cover-a3.pdf','stickers-a4.pdf']);
  expect(container.querySelector('iframe,object,embed')).toBeNull();
  expect(screen.getByText(translate('books:museumBookletHint'))).toBeTruthy();
  expect(screen.getByText(translate('books:museumWrapHint'))).toBeTruthy();
  expect(screen.getByText(translate('books:museumStickersHint'))).toBeTruthy();
  expect(screen.getByText(/90 ppi/).textContent).toContain(translate('books:printNotCertified'));
});

it('keeps all numbered PDF destinations in the document with a native pre-hydration disclosure',()=>{
  const passport=museumPassportFixture(),{container}=render(<MuseumPassportDetails passport={passport}/>);
  const disclosure=screen.getByText(translate('books:museumShowAll',{count:'13'})).closest('details');
  expect(disclosure).not.toBeNull();
  expect(disclosure?.open).toBe(false);
  expect(disclosure?.querySelector('summary')).toBeTruthy();
  for(const museum of passport.museums){
    const destination=Array.from(container.querySelectorAll('a')).find(anchor=>anchor.textContent===museum.title);
    expect(destination?.getAttribute('href')).toBe(`${passport.read.uri}#page=${museum.page}`);
  }
  expect(disclosure?.querySelector('a')?.textContent).toBe('Muzeum 13');
});


it('offers a direct A4 reading action and puts print disclosure before the print files',()=>{
  const passport=museumPassportFixture();
  render(<MuseumPassportDetails passport={passport}/>);
  const read=screen.getByRole('link',{name:translate('books:museumRead'),exact:true});
  const print=screen.getByRole('link',{name:translate('books:museumFiles'),exact:true});
  expect(read.getAttribute('href')).toBe(passport.read.uri);
  expect(read.classList.contains('rbe-btn-primary')).toBe(true);
  expect(read.hasAttribute('download')).toBe(false);
  expect(print.getAttribute('href')).toBe('#museum-passport-downloads');

  const reading=screen.getByRole('region',{name:translate('books:read')});
  expect(reading.querySelectorAll('a[download]')).toHaveLength(1);
  const printing=screen.getByRole('region',{name:translate('books:museumFiles')});
  const note=within(printing).getByText(/90 ppi/);
  const downloads=Array.from(printing.querySelectorAll('a[download]'));
  expect(downloads.map(link=>link.getAttribute('href'))).toEqual([
    passport.booklet.uri,passport.wrapCover.uri,passport.stickers.uri,
  ]);
  expect(note.compareDocumentPosition(downloads[0])&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  read.addEventListener('click',event=>event.preventDefault(),{once:true});
  downloads[0].addEventListener('click',event=>event.preventDefault(),{once:true});
  fireEvent.click(read);
  fireEvent.click(downloads[0]);
  expect(trackReadyBookEvent).toHaveBeenCalledWith('ReadyBookPreviewOpened',passport,expect.any(String));
  expect(trackReadyBookEvent).toHaveBeenCalledWith('ReadyBookDownloadRequested',passport,expect.any(String),{
    artifactPurpose:'booklet',artifactComponent:'body',
  });
});

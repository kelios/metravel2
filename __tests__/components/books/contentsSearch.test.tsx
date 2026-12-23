import React from 'react';
import {render,fireEvent,screen} from '@testing-library/react';
import BookContents from '@/components/books/BookContents.web';
jest.mock('@/components/books/bookCopy',()=>({useBookCopy:()=>((key:string)=>key)}));
it('locally filters the expanded ordinary index without renumbering or losing stop links (#4614)',()=>{
  const stops=Array.from({length:31},(_,i)=>({id:`place-${i}`,title:i===11?'Глубокое':i===20?'Łódź':`Место ${i}`,page:i===11?20:i+1}));
  const open=jest.fn();const ui=render(<BookContents stops={stops} contentLocale="ru" editionSlug="belarus" profileId="album-a5" onOpenStop={open}/>);
  expect(ui.container.querySelectorAll('li:not([hidden])')).toHaveLength(8);
  fireEvent.click(screen.getByRole('button',{name:'routeShowAll'}));
  const search=screen.getByRole('searchbox',{name:'routeSearch'});
  fireEvent.change(search,{target:{value:'ГЛУБОКОЕ'}});
  const rows=ui.container.querySelectorAll('li:not([hidden])');expect(rows).toHaveLength(1);
  expect(rows[0].querySelector('.rbe-route-n')?.textContent).toBe('12');
  const link=rows[0].querySelector('a')!;expect(link.getAttribute('href')).toBe('/books/belarus?stop=place-11&profile=album-a5');
  fireEvent.click(link);expect(open).toHaveBeenCalledWith('place-11',link);
  fireEvent.change(search,{target:{value:'lodz'}});expect(ui.container.querySelectorAll('li:not([hidden])')).toHaveLength(1);
  expect(ui.container.querySelector('li:not([hidden])')?.textContent).toContain('Łódź');
  fireEvent.click(screen.getByRole('button',{name:'routeSearchClear'}));expect(ui.container.querySelectorAll('li:not([hidden])')).toHaveLength(31);
});

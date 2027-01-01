import React from 'react';
import {fireEvent,render,screen,within} from '@testing-library/react';
import MuseumPassportMap,{type MuseumMapPoint} from '@/components/books/MuseumPassportMap.web';
import {translate} from '@/i18n';

const mockFitBounds=jest.fn();
const mockMap={fitBounds:mockFitBounds};
const mockLoader=jest.fn();
type ClusterProps={points:{id:number;coord:string}[];PopupContent:React.ComponentType<{point:unknown;closePopup:()=>void}>};
const mockClose=jest.fn();

jest.mock('@/hooks/useLeafletLoader',()=>({useLeafletLoader:()=>mockLoader()}));
jest.mock('@/components/MapPage/Map/useLeafletIcons',()=>({useLeafletIcons:()=>null}));
jest.mock('@/components/MapPage/Map/MapCanvas',()=>({MapCanvas:({children}:{children:()=>React.ReactNode})=><div>{children()}</div>}));
jest.mock('@/components/MapPage/Map/MarkerClusterGroup',()=>({__esModule:true,default:({points,PopupContent}:ClusterProps)=><>
  {points.map(point=><div key={point.id} data-testid={`pin-${point.id}`} data-coord={point.coord}><PopupContent point={point} closePopup={mockClose}/></div>)}
</>}));

const wawel:MuseumMapPoint={number:1,title:'Zamek Królewski na Wawelu',lat:50.055048,lng:19.9351622,page:'3',pdfHref:'/passport.pdf#page=3',officialHref:'https://wawel.krakow.pl/co-zwiedzac'};
const plain:MuseumMapPoint={number:7,title:'Muzeum 7',lat:50.05,lng:19.95,page:'9',pdfHref:'/passport.pdf#page=9',officialHref:''};

beforeEach(()=>{
  jest.clearAllMocks();
  mockLoader.mockReturnValue({L:{},RL:{useMap:()=>mockMap,Popup:()=>null},ready:true,error:null});
});

it('opens the official site and the exact PDF page from a pin (#4620)',()=>{
  const onPdfOpen=jest.fn();
  render(<MuseumPassportMap points={[wawel,plain]} onPdfOpen={onPdfOpen}/>);
  const pin=screen.getByTestId('pin-1');
  expect(pin.getAttribute('data-coord')).toBe('50.055048,19.9351622');
  expect(within(pin).getByText(wawel.title).getAttribute('lang')).toBe('pl');
  expect(within(pin).getByRole('link',{name:translate('books:museumOfficialSource')}).getAttribute('href')).toBe(wawel.officialHref);
  const pdf=within(pin).getByRole('link',{name:translate('books:museumPdfPage',{page:'3'})});
  expect(pdf.getAttribute('href')).toBe(wawel.pdfHref);
  fireEvent.click(pdf);
  expect(onPdfOpen).toHaveBeenCalledTimes(1);
  fireEvent.click(within(pin).getByRole('button',{name:translate('books:close')}));
  expect(mockClose).toHaveBeenCalledTimes(1);
  expect(within(screen.getByTestId('pin-7')).getAllByRole('link')).toHaveLength(1);
});

it('fits the map to the shown pins only when they change',()=>{
  const points=[wawel,plain],open=jest.fn();
  const ui=render(<MuseumPassportMap points={points} onPdfOpen={open}/>);
  ui.rerender(<MuseumPassportMap points={points} onPdfOpen={open}/>);
  expect(mockFitBounds).toHaveBeenCalledTimes(1);
  ui.rerender(<MuseumPassportMap points={[wawel]} onPdfOpen={open}/>);
  expect(mockFitBounds).toHaveBeenLastCalledWith([[wawel.lat,wawel.lng]],expect.objectContaining({maxZoom:15}));
});

it('offers a retry when Leaflet does not load',()=>{
  mockLoader.mockReturnValue({L:null,RL:null,ready:false,error:new Error('offline')});
  render(<MuseumPassportMap points={[wawel]} onPdfOpen={jest.fn()}/>);
  expect(screen.getByText(translate('books:museumMapError'))).toBeTruthy();
  mockLoader.mockReturnValue({L:{},RL:{useMap:()=>mockMap,Popup:()=>null},ready:true,error:null});
  fireEvent.click(screen.getByRole('button',{name:translate('books:retry')}));
  expect(screen.getByTestId('pin-1')).toBeTruthy();
});

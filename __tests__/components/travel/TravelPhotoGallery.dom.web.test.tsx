import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import * as Clipboard from 'expo-clipboard'
import TravelHeroInteractiveSlider from '@/components/travel/details/TravelHeroInteractiveSlider.web'
import PhotoSingleLink from '@/components/travel/details/PhotoSingleLink.web'
import type { SliderRef } from '@/components/travel/sliderParts/types'

const mockScrollTo=jest.fn()
const mockFullscreen=jest.fn((_props:unknown): React.ReactElement | null => null)
const mockImageProps=jest.fn()
jest.mock('expo-clipboard',()=>({setStringAsync:jest.fn(()=>Promise.resolve(true))}))
jest.mock('@expo/vector-icons/Feather',()=>({__esModule:true,default:({name}:{name:string})=><span data-icon={name}/> }))
jest.mock('@/components/travel/Slider.web',()=>{
  const React=require('react')
  return {__esModule:true,default:React.forwardRef((props:any,ref:React.Ref<SliderRef>)=>{
    React.useImperativeHandle(ref,()=>({scrollTo:(index:number,animated:boolean)=>{
      mockScrollTo(index,animated);props.onIndexChanged(index)
    },next:jest.fn(),prev:jest.fn()}))
    return <div data-testid="mock-slider"/>
  })}
})
jest.mock('@/components/travel/FullscreenGallery',()=>({__esModule:true,default:(props:unknown)=>mockFullscreen(props)}))
jest.mock('@/components/ui/ImageCardMedia',()=>({__esModule:true,default:(props:{src:string})=>{mockImageProps(props);return <img src={props.src} alt=""/>}}))

const rows=Array.from({length:30},(_,index)=>({id:900+index,photoId:900+index,url:`/gallery/${index}.webp`,thumb_url:`/gallery/${index}-thumb.webp`,caption:`Фото ${index+1}`}))
const path='/travels/rodniki-belarusi'
const props={photoArticle:{slug:'rodniki-belarusi',publication_status:'published' as const,publish:true,moderation:true},
  galleryImages:rows,isMobile:true,aspectRatio:1.6,preloadCount:2,firstImagePreloaded:true,onFirstImageLoad:jest.fn(),onImagePress:jest.fn(),onIndexChanged:jest.fn(),onInteractionStart:jest.fn()}
const original=window.location.href

beforeEach(()=>{window.history.replaceState(null,'',path);mockScrollTo.mockClear();mockImageProps.mockClear();(Clipboard.setStringAsync as jest.Mock).mockClear()})
afterEach(()=>window.history.replaceState(null,'',original))

it.each([true,false])('opens the actual 30 photo index only on demand and jumps directly to the selected frame (mobile=%s)',async isMobile=>{
  props.onImagePress.mockClear()
  render(<TravelHeroInteractiveSlider {...props} isMobile={isMobile}/>)
  const trigger=screen.getByRole('button',{name:'Открыть список фотографий'})
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.querySelector('img[src*="-thumb"]')).toBeNull()
  trigger.focus()
  fireEvent.click(trigger)
  const dialog=await screen.findByRole('dialog',{name:'Фотографии маршрута'})
  expect(dialog.querySelectorAll('img')).toHaveLength(30)
  const last=screen.getByRole('button',{name:'Фото 30 из 30: Фото 30'})
  expect(last.querySelector('img')?.getAttribute('src')).toBe('/gallery/29-thumb.webp')
  const lastThumb=mockImageProps.mock.calls.find(([image])=>image.src==='/gallery/29-thumb.webp')?.[0]
  expect(lastThumb).toMatchObject({width:160,height:96,fit:'cover',loading:'lazy',alt:''})
  expect(lastThumb).not.toHaveProperty('blurBackground')

  fireEvent.click(last)
  expect(mockScrollTo).toHaveBeenLastCalledWith(29,false)
  expect(props.onImagePress.mock.calls).toEqual(isMobile ? [] : [[29]])
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
  expect(Clipboard.setStringAsync).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Копировать ссылку на выбранное фото'}))
  await waitFor(()=>expect(Clipboard.setStringAsync).toHaveBeenCalledWith('https://metravel.by/travels/rodniki-belarusi#photo-929'))
  expect(window.location.pathname+window.location.hash).toBe(path)
})
it('hands focus and the scroll lock from the desktop grid to the selected fullscreen frame until Escape', () => {
  const Gallery = jest.requireActual<typeof import('@/components/travel/FullscreenGallery.web')>('@/components/travel/FullscreenGallery.web').default
  mockFullscreen.mockImplementation(input => <Gallery {...input as React.ComponentProps<typeof Gallery>} />)
  function DesktopGallery() {
    const [frame, setFrame] = React.useState<number | null>(null)
    return <TravelHeroInteractiveSlider {...props} galleryImages={rows.slice(0, 2)} isMobile={false}
      onImagePress={setFrame} fullscreenVisible={frame !== null} fullscreenIndex={frame ?? 0}
      onCloseFullscreen={() => setFrame(null)} />
  }
  const overflow = document.body.style.overflow
  const view = render(<DesktopGallery />)
  try {
    const trigger = screen.getByRole('button', { name: 'Открыть список фотографий' })
    trigger.focus()
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', { name: 'Фото 2 из 2: Фото 2' }))
    const viewer = screen.getByTestId('travel-fullscreen-gallery')
    expect(screen.getByTestId('travel-fullscreen-gallery-counter').textContent).toBe('2 / 2')
    expect(document.activeElement === viewer).toBe(true)
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.keyUp(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.style.overflow).toBe(overflow)
    expect(document.activeElement).toBe(trigger)
    expect(mockScrollTo).toHaveBeenLastCalledWith(1, false)
  } finally {
    view.unmount()
    document.body.style.overflow = overflow
    mockFullscreen.mockImplementation(() => null)
  }
})

it('honors direct ID link, leaves ordinary article anchors alone and falls back when photo disappears',async()=>{
  window.history.replaceState(null,'',path+'#photo-920')
  const view=render(<TravelHeroInteractiveSlider {...props}/>)
  await waitFor(()=>expect(mockScrollTo).toHaveBeenLastCalledWith(20,false))
  expect(Clipboard.setStringAsync).not.toHaveBeenCalled()
  expect(window.location.hash).toBe('#photo-920')
  mockScrollTo.mockClear()
  act(()=>{
    window.history.replaceState(null,'',path+'#родник')
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
  expect(mockScrollTo).not.toHaveBeenCalled()
  act(()=>{
    window.history.replaceState(null,'',path+'#photo-920')
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
  await waitFor(()=>expect(mockScrollTo).toHaveBeenLastCalledWith(20,false))
  view.rerender(<TravelHeroInteractiveSlider {...props} galleryImages={rows.filter(row=>row.photoId!==920)}/>)
  await waitFor(()=>expect(mockScrollTo).toHaveBeenLastCalledWith(0,false))
  expect(window.location.hash).toBe('#photo-920')
})
it('does not expose photo sharing or respond to photo fragments for draft/preview/non-ID data',async()=>{
  window.history.replaceState(null,'','/travels/998#photo-920')
  const view=render(<TravelHeroInteractiveSlider {...props}/>)
  expect(screen.queryByRole('button',{name:'Копировать ссылку на выбранное фото'})).toBeNull()
  expect(mockScrollTo).not.toHaveBeenCalled()
  view.unmount()
  window.history.replaceState(null,'',path+'#photo-920')
  render(<TravelHeroInteractiveSlider {...props} photoArticle={{...props.photoArticle,publication_status:'draft'}}/>)
  expect(screen.queryByRole('button',{name:'Копировать ссылку на выбранное фото'})).toBeNull()
  expect(mockScrollTo).not.toHaveBeenCalled()
})

it.each(['ru','be','uk','pl','en'])('localizes the explicit gallery controls in %s without changing photo identity',async locale=>{
  const {i18n}=require('@/i18n') as typeof import('@/i18n')
  await act(async()=>{await i18n.changeLanguage(locale)})
  try {
    render(<TravelHeroInteractiveSlider {...props}/>)
    const label=i18n.t('travel:photoGallery.openIndex')
    expect(label).not.toContain('photoGallery')
    fireEvent.click(screen.getByRole('button',{name:label}))
    expect(await screen.findByRole('dialog',{name:i18n.t('travel:photoGallery.indexTitle')})).toBeTruthy()
    const frame=i18n.t('travel:photoGallery.frame',{position:'2',total:'30'})
    fireEvent.click(screen.getByRole('button',{name:`${frame}: Фото 2`}))
    expect(mockScrollTo).toHaveBeenLastCalledWith(1,false)
  } finally {await act(async()=>{await i18n.changeLanguage('ru')})}
})

it('keeps the counter lane clear on a narrow article by using icon-only gallery controls', () => {
  render(<TravelHeroInteractiveSlider {...props} isMobile />)
  const actions = screen.getByTestId('gallery-overlay-actions')
  expect(actions.style.maxWidth).toBe('calc(100% - 96px)')
  expect(actions.style.flexWrap).toBe('wrap')
  const index = screen.getByRole('button', { name: 'Открыть список фотографий' })
  expect(index.textContent).not.toContain('Все фото')
  expect(index.style.padding).toBe('0px')
  const link = screen.getByRole('button', { name: 'Копировать ссылку на выбранное фото' })
  expect(link.textContent).not.toContain('Ссылка на фото')
  expect(link.style.minWidth).toBe('44px')
})

it('keeps visible copy result icon and announced feedback at constant compact size', async () => {
  const {i18n}=require('@/i18n') as typeof import('@/i18n')
  render(<TravelHeroInteractiveSlider {...props} isMobile />)
  const control=screen.getByRole('button',{name:i18n.t('travel:photoGallery.copyLink')})
  const style=control.getAttribute('style')
  expect(control.querySelector('[data-icon="link"]')).not.toBeNull()
  ;(Clipboard.setStringAsync as jest.Mock).mockResolvedValueOnce(true)
  fireEvent.click(control)
  await waitFor(()=>expect(control.querySelector('[data-icon="check"]')).not.toBeNull())
  expect(control.title).toBe(i18n.t('travel:photoGallery.copied'))
  expect(control.querySelector('[role="status"]')?.textContent).toBe(i18n.t('travel:photoGallery.copied'))
  ;(Clipboard.setStringAsync as jest.Mock).mockResolvedValueOnce(false)
  fireEvent.click(control)
  await waitFor(()=>expect(control.querySelector('[data-icon="alert-circle"]')).not.toBeNull())
  expect(control.title).toBe(i18n.t('travel:photoGallery.copyFailed'))
  expect(control.querySelector('[role="status"]')?.textContent).toBe(i18n.t('travel:photoGallery.copyFailed'))
  expect(control.getAttribute('style')).toBe(style)
})

it('keeps gallery control labels beside the counter on a wide article', () => {
  render(<TravelHeroInteractiveSlider {...props} isMobile={false} />)
  const actions = screen.getByTestId('gallery-overlay-actions')
  expect(actions.style.maxWidth).toBe('')
  expect(screen.getByRole('button', { name: 'Открыть список фотографий' }).textContent).toContain('Все фото')
  expect(screen.getByRole('button', { name: 'Копировать ссылку на выбранное фото' }).textContent).toContain('Ссылка на фото')
})

it('does not make the filtered fullscreen copy eligible when the original gallery contains a duplicate ID with no URL',async()=>{
  mockFullscreen.mockClear()
  render(<TravelHeroInteractiveSlider {...props} galleryImages={[
    {...rows[0],url:''},rows[0],rows[1],
  ]} fullscreenVisible fullscreenIndex={1}/>)
  await waitFor(()=>{
    const last=mockFullscreen.mock.calls[mockFullscreen.mock.calls.length-1][0] as {
      images:{id:number}[];photoLinks:(string|null)[];initialIndex:number
    }
    expect(last.images.map(image=>image.id)).toEqual([900,901])
    expect(last.initialIndex).toBe(0)
    expect(last.photoLinks).toEqual([null,'https://metravel.by/travels/rodniki-belarusi#photo-901'])
  })
})
it('opens a single desktop photo without replacing the LCP image with a slider', () => {
  const viewer = { visible: false, onOpen: jest.fn(), onClose: jest.fn() }
  render(<PhotoSingleLink photoArticle={props.photoArticle} image={rows[0]} viewer={viewer}/>)
  const open = screen.getByRole('button', { name: 'Просмотр фотографий во весь экран' })
  expect(open.style.cursor).toBe('zoom-in')
  fireEvent.click(open)
  expect(viewer.onOpen).toHaveBeenCalledTimes(1)
  expect(screen.queryByTestId('mock-slider')).toBeNull()
})

it('copies a lone published backend photo from the lightweight control without mounting a slider',async()=>{
  const view=render(<PhotoSingleLink photoArticle={props.photoArticle} image={rows[0]}/>)
  expect(screen.queryByTestId('mock-slider')).toBeNull()
  fireEvent.click(await screen.findByRole('button',{name:'Копировать ссылку на выбранное фото'}))
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith('https://metravel.by/travels/rodniki-belarusi#photo-900')
  view.rerender(<PhotoSingleLink photoArticle={props.photoArticle} image={{url:rows[0].url}}/>)
  expect(screen.queryByRole('button',{name:'Копировать ссылку на выбранное фото'})).toBeNull()
})

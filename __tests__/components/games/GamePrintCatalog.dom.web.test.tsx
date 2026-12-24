import type React from 'react'
import { parseGameActivityCard, type GameActivity } from '@/components/games/gameActivity'

import { verifiedPrintPilots } from '@/__tests__/fixtures/gamePrintVerifiedPilots'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let PrintCatalog: typeof import('@/components/games/GamePrintCatalog').default
const root = 'https://metravel.by/travel-games-media/coloring-03-fixture/'
const rows = [
  ['3-5',3,5], ['6-10',6,10], ['10-plus',10,null], ['complete-half',null,null],
].map(([suffix,ageMin,ageMax]) => parseGameActivityCard({
  slug: `raskraska-fixture-hill-${suffix}`, legacy_id: `fixture-hill-${suffix}`,
  kind:'coloring', edition:1, title:`Fixture Hill · ${suffix}`, content_locale:'en',
  age_min:ageMin, age_max:ageMax, country_codes:suffix === 'complete-half' ? [] : ['PL'],
  print_url:`${root}fixture-hill-${suffix}.pdf`,print_locale:'en',
  cover_url:`${root}fixture-hill-${suffix}.webp`,cover_origin:'illustration',
  ...(suffix === '3-5' ? { print_bytes: 2048, print_pages: 1, print_paper: 'A4', print_preview_verified: true } : {}),
}) as GameActivity)

jest.mock('expo-router', () => {
  const mockReact = require('react')
  return {
    router:{push:jest.fn()},
    Link:({href,asChild,children,...props}:any) => asChild
      ? mockReact.cloneElement(mockReact.Children.only(children),{...props,href})
      : mockReact.createElement('a',{...props,href},children),
  }
})
jest.mock('@/components/ui/ImageCardMedia', () => {
  const mockReact = require('react')
  return {__esModule:true,default:({src,alt}: {src: string;alt: string}) => mockReact.createElement('img',{src,alt})}
})

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({createElement} = require('react'))
  testDom = require('@testing-library/react/pure')
  PrintCatalog = require('@/components/games/GamePrintCatalog').default
})
afterEach(() => testDom.cleanup())

it('expands one place in place, keeps individual links and opens only the exact preview image', () => {
  const {render,screen,fireEvent} = testDom
  const originalUrl = window.location.href
  render(createElement(PrintCatalog,{activities:rows}))
  const show = screen.getByRole('button',{name:'Показать версии: Fixture Hill'})
  expect(show.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByRole('link',{name:rows[0].title})).toBeNull()
  fireEvent.click(show)
  for(const activity of rows) expect(screen.getByRole('link',{name:activity.title}).getAttribute('href')).toBe(`/games/${activity.id}?from=catalog`)
  expect(screen.getByRole('button',{name:'Свернуть версии: Fixture Hill'}).getAttribute('aria-expanded')).toBe('true')
  expect(screen.queryByRole('img',{name:`Предпросмотр: ${rows[0].title}`})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:`Предпросмотр листа: ${rows[0].title}`}))
  expect(screen.getByRole('img',{name:`Предпросмотр: ${rows[0].title}`}).getAttribute('src')).toBe(rows[0].coverUrl)
  expect(document.querySelector('img[src$=".pdf"]')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:`Закрыть предпросмотр: ${rows[0].title}`}))
  expect(screen.queryByRole('img',{name:`Предпросмотр: ${rows[0].title}`})).toBeNull()
  expect(window.location.href).toBe(originalUrl)
})
it('combines actual age and country filters, resets and keeps missing metadata explicit', () => {
  const {render,screen,fireEvent} = testDom
  render(createElement(PrintCatalog,{activities:rows}))
  fireEvent.click(screen.getByRole('radio',{name:'Возраст не указан'}))
  expect(screen.getByRole('link',{name:rows[3].title})).toBeTruthy()
  expect(screen.queryByRole('link',{name:rows[0].title})).toBeNull()
  expect(screen.getByText('Формат бумаги, число страниц и размер PDF не указаны')).toBeTruthy()
  const link = screen.getByRole('link',{name:rows[3].title})
  const description = link.getAttribute('aria-describedby')?.split(' ').map(id => document.getElementById(id)?.textContent).join(' ')
  expect(description).toContain('Формат бумаги, число страниц и размер PDF не указаны')
  expect(screen.getByText('У части игр страна не указана. Фильтр по стране включает только подтверждённые значения.')).toBeTruthy()

  fireEvent.click(screen.getByRole('radio',{name:'Польша'}))
  expect(screen.getByText('Ничего не найдено. Измените фильтры.')).toBeTruthy()
  fireEvent.click(screen.getByRole('radio',{name:'Страна не указана'}))
  expect(screen.getByRole('link',{name:rows[3].title})).toBeTruthy()
  fireEvent.change(screen.getByRole('searchbox',{name:'Поиск по названию места'}),{target:{value:'no match'}})
  expect(screen.getByText('Ничего не найдено. Измените фильтры.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'Сбросить фильтры'}))
  expect(screen.getByRole('button',{name:'Показать версии: Fixture Hill'})).toBeTruthy()
})
it('does not present a legacy manifest sheet count as metadata for a replacement published PDF', () => {
  const {render,screen} = testDom
  const manifest = {...rows[1],id:'raskraska-fixture-book',legacyId:'fixture-book',title:'Manifest booklet',origin:'manifest',printUrl:'/travel-games-media/coloring-03-fixture/booklet.pdf',sheetCount:12} as GameActivity
  const replaced = {...manifest,id:'published-booklet',title:'Published replacement booklet',origin:'api',printUrl:`${root}newer-booklet.pdf`} as GameActivity
  render(createElement(PrintCatalog,{activities:[manifest,replaced]}))
  expect(screen.getAllByText('Листов в сборнике: 12')).toHaveLength(1)
  const link = screen.getByRole('link',{name:'Published replacement booklet'})
  const description = link.getAttribute('aria-describedby')?.split(' ').map(id => document.getElementById(id)?.textContent).join(' ')
  expect(description).not.toContain('Листов в сборнике: 12')
  expect(description).toContain('Формат бумаги, число страниц и размер PDF не указаны')
})
it('preserves direct manifest PDF links and canonical detail links for singleton cards', () => {
  const {render,screen} = testDom
  const manifest = {...rows[0],id:'raskraska-single-sheet',legacyId:'single-sheet',title:'Manifest Fixture',origin:'manifest',printUrl:'/travel-games-media/coloring-03-fixture/single.pdf'} as GameActivity
  const published = {...rows[1],id:'published-fixture',legacyId:'',title:'Published Fixture'} as GameActivity
  render(createElement(PrintCatalog,{activities:[manifest,published]}))
  expect(screen.getByRole('link',{name:/PDF.*Manifest Fixture/}).getAttribute('href')).toBe(`${root}single.pdf`)
  expect(screen.getByRole('link',{name:'Published Fixture'}).getAttribute('href')).toBe('/games/published-fixture?from=catalog')
})

it.each(['ru','be','uk','pl','en'])('localizes filter, grouping and preview actions in %s', async locale => {
  const {render,screen,fireEvent,act} = testDom
  const {i18n} = require('@/i18n') as typeof import('@/i18n')
  await act(async () => {await i18n.changeLanguage(locale)})
  try {
    const view = render(createElement(PrintCatalog,{activities:rows}))
    const search = i18n.t('gamesStatic:printPlaceSearch')
    expect(search).not.toContain('printPlaceSearch')
    expect(screen.getByRole('searchbox',{name:search})).toBeTruthy()
    expect(screen.getByRole('radiogroup',{name:i18n.t('gamesStatic:printAgeFilter')})).toBeTruthy()
    expect(screen.getByRole('radiogroup',{name:i18n.t('gamesStatic:printCountryFilter')})).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:i18n.t('gamesStatic:printShowVariantsFor',{title:'Fixture Hill'})}))
    expect(screen.getByRole('button',{name:i18n.t('gamesStatic:printOpenPreviewFor',{title:rows[0].title})})).toBeTruthy()
    view.unmount()
  } finally {await act(async () => {await i18n.changeLanguage('ru')})}
})

jest.mock('@/services/games/printPack',()=>({buildPrintPack:jest.fn()}))
jest.mock('@/utils/downloadUrlOnWeb',()=>({downloadBlobOnWeb:jest.fn(()=>true)}))

it('selects two coloring variants and one worksheet in order, cancels even a late PDF, and preserves direct card links', async()=>{
  const {render,screen,fireEvent,act,waitFor}=testDom
  const {buildPrintPack}=require('@/services/games/printPack')
  const {downloadBlobOnWeb}=require('@/utils/downloadUrlOnWeb')
  buildPrintPack.mockReset(); downloadBlobOnWeb.mockClear()
  const worksheet=parseGameActivityCard({slug:'fixture-diary',kind:'worksheet',edition:1,title:'Diary',content_locale:'en',print_locale:'en',print_url:root+'diary.pdf'})!
  const originalUrl=window.location.href
  render(createElement(PrintCatalog,{activities:[...rows,worksheet]}))
  fireEvent.click(screen.getByRole('button',{name:'Показать версии: Fixture Hill'}))
  fireEvent.click(screen.getByRole('checkbox',{name:`Выбрать: ${rows[1].title} [EN]`}))
  fireEvent.click(screen.getByRole('checkbox',{name:`Выбрать: ${rows[0].title} [EN]`}))
  fireEvent.click(screen.getByRole('checkbox',{name:'Выбрать: Diary (A4) [EN]'}))
  expect(screen.getByText('Выбрано: 3')).toBeTruthy()
  expect(buildPrintPack).not.toHaveBeenCalled()
  expect(downloadBlobOnWeb).not.toHaveBeenCalled()
  let complete:(bytes:Uint8Array)=>void=()=>undefined
  buildPrintPack.mockImplementationOnce(()=>new Promise<Uint8Array>(resolve=>{complete=resolve}))
  fireEvent.click(screen.getByRole('button',{name:'Собрать и скачать PDF'}))
  await waitFor(()=>expect(buildPrintPack).toHaveBeenCalledTimes(1))
  const [items,heading,locale,signal]=buildPrintPack.mock.calls[0]
  expect(items.map((item:{id:string})=>item.id)).toEqual([rows[1].id,rows[0].id,worksheet.id])
  expect([heading,locale]).toEqual(['Оглавление','ru'])
  fireEvent.click(screen.getByRole('button',{name:'Отменить сборку'}))
  expect(signal.aborted).toBe(true)
  expect(screen.getByRole('button',{name:'Собрать и скачать PDF'}).getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(screen.getByRole('button',{name:'Собрать и скачать PDF'}))
  expect(buildPrintPack).toHaveBeenCalledTimes(1)
  await act(async()=>complete(new Uint8Array([1,2,3])))
  expect(downloadBlobOnWeb).not.toHaveBeenCalled()
  expect(screen.getByText('Сборка отменена. Скачивание не начато.')).toBeTruthy()
  buildPrintPack.mockResolvedValueOnce(new Uint8Array([1,2,3]))
  fireEvent.click(screen.getByRole('button',{name:'Собрать и скачать PDF'}))
  await waitFor(()=>expect(downloadBlobOnWeb).toHaveBeenCalledTimes(1))
  expect(downloadBlobOnWeb).toHaveBeenCalledWith(expect.any(Blob),'metravel-print-ru.pdf')
  expect(screen.getByRole('link',{name:worksheet.title}).getAttribute('href')).toBe('/games/fixture-diary?from=catalog')
  expect(window.location.href).toBe(originalUrl)
})

it('yields before the download so a queued Cancel can win when generation completes',async()=>{
  const {render,screen,fireEvent,waitFor}=testDom
  const {buildPrintPack}=require('@/services/games/printPack')
  const {downloadBlobOnWeb}=require('@/utils/downloadUrlOnWeb')
  buildPrintPack.mockReset(); downloadBlobOnWeb.mockClear()
  render(createElement(PrintCatalog,{activities:rows}))
  fireEvent.click(screen.getByRole('button',{name:'Показать версии: Fixture Hill'}))
  for(const item of rows.slice(0,2)) fireEvent.click(screen.getByRole('checkbox',{name:`Выбрать: ${item.title} [EN]`}))
  buildPrintPack.mockImplementationOnce(async()=>{
    // Simulates the user's click waiting on the main task queue while PDF
    // parsing completes; the promise continuation by itself would win.
    setTimeout(()=>fireEvent.click(screen.getByRole('button',{name:'Отменить сборку'})),0)
    return new Uint8Array([1,2,3])
  })
  fireEvent.click(screen.getByRole('button',{name:'Собрать и скачать PDF'}))
  await waitFor(()=>expect(screen.getByText('Сборка отменена. Скачивание не начато.')).toBeTruthy())
  await waitFor(()=>expect(screen.getByRole('button',{name:'Собрать и скачать PDF'}).getAttribute('aria-disabled')).not.toBe('true'))
  expect(downloadBlobOnWeb).not.toHaveBeenCalled()
})

it('rejects a late CPU-bound result without waiting for the abort timer to fire',async()=>{
  const {render,screen,fireEvent,waitFor}=testDom
  const {buildPrintPack}=require('@/services/games/printPack')
  const {downloadBlobOnWeb}=require('@/utils/downloadUrlOnWeb')
  buildPrintPack.mockReset(); downloadBlobOnWeb.mockClear()
  let now=1000
  const monotonic=jest.spyOn(performance,'now').mockImplementation(()=>now)
  try {
    render(createElement(PrintCatalog,{activities:rows}))
    fireEvent.click(screen.getByRole('button',{name:'Показать версии: Fixture Hill'}))
    for(const item of rows.slice(0,2)) fireEvent.click(screen.getByRole('checkbox',{name:`Выбрать: ${item.title} [EN]`}))
    buildPrintPack.mockImplementationOnce(async()=>{
      // Simulated blocked main thread: elapsed time advances, queued timer
      // does not execute, and pdf-lib returns via its promise continuation.
      now+=60_001
      return new Uint8Array([1,2,3])
    })
    fireEvent.click(screen.getByRole('button',{name:'Собрать и скачать PDF'}))
    await waitFor(()=>expect(screen.getByText('Не удалось собрать PDF. Проверьте сеть, доступность материалов и ограничение размера. Попробуйте снова.')).toBeTruthy())
    expect(buildPrintPack.mock.calls[0][3].aborted).toBe(false)
    expect(downloadBlobOnWeb).not.toHaveBeenCalled()
  } finally {monotonic.mockRestore()}
})

it('shows verified PDF size and pages but keeps unverified paper size unknown (#4553)', () => {
  const {render,screen} = testDom
  const printed = {...rows[0], id:'verified-print', legacyId:'', title:'Verified PDF', printBytes:2048, printPages:3,printPaper:undefined,printPreview:undefined}
  render(createElement(PrintCatalog,{activities:[printed]}))
  const link = screen.getByRole('link',{name:'Verified PDF'})
  const description = link.getAttribute('aria-describedby')?.split(' ').map(id => document.getElementById(id)?.textContent).join(' ')
  expect(description).toContain('Страниц: 3')
  expect(description).toContain('Размер PDF:')
  expect(description).toContain('Формат бумаги не указан')
  expect(description).not.toContain('число страниц и размер PDF не указаны')
})

it.each(['ru','be','uk','pl','en'])('shows actual known pilot facts, exact bytes and separate unknown control in %s without asset reads', async locale => {
  const {render,screen,fireEvent,act} = testDom
  const {i18n,formatInteger} = require('@/i18n') as typeof import('@/i18n')
  await act(async () => {await i18n.changeLanguage(locale)})
  try {
    const [mir,babia] = verifiedPrintPilots.map(row => parseGameActivityCard(row)!)
    const unknown = {...rows[3],id:'unknown-print',legacyId:'',title:'Unknown printable'}
    const polish = {...rows[1],id:'polish-control',legacyId:'',title:'Polish control',countryCodes:['PL']}
    const fetchSpy = jest.spyOn(globalThis,'fetch')
    const view = render(createElement(PrintCatalog,{activities:[mir,babia,polish,unknown]}))
    const link = screen.getByRole('link',{name:mir.title})
    const description = link.getAttribute('aria-describedby')?.split(' ').map(id => document.getElementById(id)?.textContent).join(' ')
    expect(description).toContain('A4')
    expect(description).toContain(i18n.t('gamesStatic:worksheetPageCount',{count:formatInteger(1)}))
    expect(description).toContain(formatInteger(103404))
    expect(description).not.toContain(i18n.t('gamesStatic:printUnknownPaper'))
    expect(screen.getByRole('link',{name:babia.title})).toBeTruthy()
    expect(screen.queryByRole('button',{name:i18n.t('gamesStatic:printOpenPreviewFor',{title:unknown.title})})).toBeNull()
    expect(screen.getAllByText(i18n.t('gamesStatic:printUnknownMetadata'))).not.toHaveLength(0)
    fireEvent.click(screen.getByRole('button',{name:i18n.t('gamesStatic:printOpenPreviewFor',{title:mir.title})}))
    expect(screen.getByRole('img',{name:i18n.t('gamesStatic:printPreviewAlt',{title:mir.title})}).getAttribute('src')).toBe(mir.coverUrl)
    expect(document.querySelector('img[src$=".pdf"]')).toBeNull()
    fireEvent.click(screen.getByRole('radio',{name:i18n.t('gamesStatic:printNoCountry')}))
    expect(screen.getByRole('link',{name:babia.title})).toBeTruthy()
    expect(screen.queryByRole('link',{name:mir.title})).toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
    view.unmount()
  } finally {await act(async () => {await i18n.changeLanguage('ru')})}
})

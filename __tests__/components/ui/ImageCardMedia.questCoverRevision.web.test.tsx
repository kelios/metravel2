/** @jest-environment jsdom */
import type React from 'react'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let hydrateRoot: typeof import('react-dom/client').hydrateRoot
let renderToString: typeof import('react-dom/server').renderToString
let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup
let ImageCardMedia: React.ComponentType<Record<string, unknown>>
let nativeSharp: typeof import('@/components/ui/ImageCardMedia').buildNativeSharpImageSource
const originalWorker = process.env.JEST_WORKER_ID
const originalApi = process.env.EXPO_PUBLIC_API_URL
const COVER = 'https://metravel.by/quest-cover/quests/123/main/fixture.webp'
const SQUARE = `${COVER}?surface=square&w=320`
const SRCSET = `${COVER}?surface=square&w=160 160w, ${SQUARE} 320w`
const ALT = 'Synthetic cover'

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement, act } = require('react'))
  ;({ hydrateRoot } = require('react-dom/client'))
  ;({ renderToString, renderToStaticMarkup } = require('react-dom/server.node'))
  ;({ default: ImageCardMedia, buildNativeSharpImageSource: nativeSharp } = require('@/components/ui/ImageCardMedia'))
  delete process.env.JEST_WORKER_ID
  process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by/api'
}, 60_000)
afterAll(() => {
  if (originalWorker !== undefined) process.env.JEST_WORKER_ID = originalWorker
  if (originalApi === undefined) delete process.env.EXPO_PUBLIC_API_URL
  else process.env.EXPO_PUBLIC_API_URL = originalApi
})

const media = (props: Record<string, unknown>) => createElement(ImageCardMedia, {
  alt: ALT, width: 320, height: 213, fit: 'contain', priority: 'high', loading: 'eager', ...props,
})
const attributes = (html: string) => {
  const container = document.createElement('div')
  container.innerHTML = html
  const img = container.querySelector(`img[alt="${ALT}"]`)
  expect(img).not.toBeNull()
  return [img!.getAttribute('src'), img!.getAttribute('srcset'), img!.getAttribute('sizes')]
}

it('revises the actual preoptimized landscape and root-relative fallback src, leaves other images unchanged', () => {
  expect(attributes(renderToString(media({src:`${COVER}?w=320&q=85&f=webp`,optimizeWeb:false})))[0])
    .toBe(`${COVER}?w=320&q=85&f=webp&qc_rev=4`)
  expect(attributes(renderToString(media({src:'/quest-cover/quests/123/main/fixture.webp'})))[0])
    .toBe('/quest-cover/quests/123/main/fixture.webp?qc_rev=4')
  expect(attributes(renderToString(media({src:'https://metravel.by/gallery/123/a.webp?w=320',optimizeWeb:false})))[0])
    .toBe('https://metravel.by/gallery/123/a.webp?w=320')
})

it('keeps generated responsive width and revised url aligned', () => {
  const [src, srcSet] = attributes(renderToString(media({src:COVER})))
  expect(src).toBe(`${COVER}?w=320&qc_rev=4`)
  const candidates = srcSet!.split(', ')
  expect(candidates).toContain(`${COVER}?w=320&qc_rev=4 320w`)
  expect(candidates.every(candidate => /w=\d+&qc_rev=4 \d+w$/.test(candidate))).toBe(true)
})

it('uses exactly the revised square manifest attributes on server and hydration, including preload fallback', async () => {
  const element = media({src:COVER,webResponsiveSource:{src:SQUARE,srcSet:SRCSET,sizes:'132px'}})
  const original = renderToString(element)
  const expected = [`${SQUARE}&qc_rev=4`,`${COVER}?surface=square&w=160&qc_rev=4 160w, ${SQUARE}&qc_rev=4 320w`,'132px']
  expect(attributes(original)).toEqual(expected)
  const { addImagePreloadFallbackHrefs } = require('@expo/router-server/build/utils/html')
  const htmlDoc = renderToStaticMarkup(createElement('html',null,createElement('head'),createElement('body',null,element)))
  const doc = new DOMParser().parseFromString(addImagePreloadFallbackHrefs(htmlDoc),'text/html')
  const preload = [...doc.querySelectorAll('link[rel="preload"][as="image"]')].find(link => link.getAttribute('imagesrcset') === expected[1])
  expect(preload?.getAttribute('href')).toBe(expected[0])
  expect(preload?.getAttribute('imagesizes')).toBe(expected[2])
  const container = document.createElement('div')
  container.innerHTML = original
  document.body.appendChild(container)
  const errors: unknown[] = []
  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(async () => { root = hydrateRoot(container,element,{onRecoverableError:error=>errors.push(error)}) })
    expect(attributes(container.innerHTML)).toEqual(expected)
    expect(errors).toEqual([])
  } finally { await act(async()=>root?.unmount());container.remove() }
})

it('does not add the browser revision to the native sharp source', () => {
  const source = nativeSharp({uri:COVER,width:132,height:88,quality:60,fit:'contain',pixelRatio:2})
  expect(source?.uri).toContain('w=320')
  expect(source?.uri).not.toContain('qc_rev')
})

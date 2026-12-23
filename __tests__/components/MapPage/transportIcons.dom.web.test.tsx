import type { Root } from 'react-dom/client'
import type { TransportMode } from '@/types/route'

import { mapGenerated3 as ru } from '@/i18n/locales/ru/generated/map_03'
import { mapGenerated3 as be } from '@/i18n/locales/be/generated/map_03'
import { mapGenerated3 as uk } from '@/i18n/locales/uk/generated/map_03'
import { mapGenerated3 as pl } from '@/i18n/locales/pl/generated/map_03'
import { mapGenerated3 as en } from '@/i18n/locales/en/generated/map_03'

let tMessages: Record<string, string> = ru
let createElement: typeof import('react').createElement
let act: typeof import('react').act
let useState: typeof import('react').useState
let createRoot: typeof import('react-dom/client').createRoot
let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup
let MapIcon: typeof import('@/components/MapPage/MapIcon.web').default
let SegmentedControl: typeof import('@/components/MapPage/SegmentedControl').default
let getTransportModes: typeof import('@/components/MapPage/transportModes').getTransportModes
let getORSProfile: typeof import('@/utils/routingHelpers').getORSProfile

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => ({
    __esModule: true,
    default: ({ name }: { name: string }) => require('react').createElement('span', { 'data-feather': name }),
  }))
  jest.doMock('@/components/MapPage/MapIcon', () => jest.requireActual('@/components/MapPage/MapIcon.web'))
  jest.doMock('@/i18n', () => ({
    translate: (key: string) => tMessages[key.replace(/^map:/, '')] ?? key,
  }))
  jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => require('@/constants/designSystem').getThemedColors(false),
  }))

  ;({ createElement, act, useState } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ renderToStaticMarkup } = require('react-dom/server.node'))
  MapIcon = require('@/components/MapPage/MapIcon.web').default
  SegmentedControl = require('@/components/MapPage/SegmentedControl').default
  ;({ getTransportModes } = require('@/components/MapPage/transportModes'))
  ;({ getORSProfile } = require('@/utils/routingHelpers'))
})

describe('web transport glyphs #4588', () => {
  it('renders distinct reviewed geometry, preserving size/color/style without focus or extra accessible name', () => {
    const paths = ['directions-car', 'directions-walk', 'directions-bike'].map(name => {
      const host = document.createElement('div')
      host.innerHTML = renderToStaticMarkup(createElement(MapIcon, { name, size: 18, color: '#123456', style: { width: 24, opacity: 0.7 } }))
      const svg = host.querySelector('svg')!
      expect(svg).not.toBeNull()
      expect(svg.getAttribute('aria-hidden')).toBe('true')
      expect(svg.getAttribute('focusable')).toBe('false')
      expect(svg.getAttribute('width')).toBe('18')
      expect(svg.getAttribute('height')).toBe('18')
      expect(svg.getAttribute('viewBox')).toBe('0 0 24 24')
      expect(svg.style.width).toBe('24px')
      expect(svg.style.opacity).toBe('0.7')
      expect(svg.querySelector('[stroke="#123456"]')).not.toBeNull()
      expect(svg.querySelector('path')).not.toBeNull()
      expect(host.querySelector('[data-feather]')).toBeNull()
      return svg.querySelector('path')?.getAttribute('d')
    })
    expect(new Set(paths).size).toBe(3)
  })

  it.each([['hiking', 'activity'], ['arrival-bus', 'truck'], ['search', 'search'], ['directions-transit', 'compass']])(
    'keeps unrelated icon %s on its original Feather mapping', (name, feather) => {
      const host = document.createElement('div')
      host.innerHTML = renderToStaticMarkup(createElement(MapIcon, { name, size: 18, color: '#123456' }))
      expect(host.querySelector('svg')).toBeNull()
      expect(host.querySelector('[data-feather]')?.getAttribute('data-feather')).toBe(feather)
    },
  )

  const cases: Array<[string, Record<string, string>, readonly string[]]> = [
    ['ru', ru, ['Авто', 'Пешком', 'Велосипед']],
    ['be', be, ['Аўта', 'Пешшу', 'Веласіпед']],
    ['uk', uk, ['Авто', 'Пішки', 'Велосипед']],
    ['pl', pl, ['Samochód', 'Na piechotę', 'Rower']],
    ['en', en, ['Car', 'On foot', 'Bicycle']],
  ]
  it.each(cases)('keeps %s radio labels, checked state, pointer and keyboard profile selection', async (_locale, messages, labels) => {
    tMessages = messages
    const profiles: string[] = []
    function Harness() {
      const [value, setValue] = useState<TransportMode>('foot')
      return createElement(SegmentedControl, {
        options: [...getTransportModes()],
        value,
        compact: true,
        dense: true,
        iconOnly: true,
        webKeyboardNavigation: true,
        role: 'radio',
        onChange: key => {
          const mode = key as TransportMode
          profiles.push(getORSProfile(mode))
          setValue(mode)
        },
      })
    }
    const host = document.createElement('div')
    document.body.appendChild(host)
    let root: Root | undefined
    try {
      root = createRoot(host)
      await act(async () => root?.render(createElement(Harness)))
      const radios = Array.from(host.querySelectorAll<HTMLElement>('[role="radio"]'))
      expect(radios.map(radio => radio.getAttribute('aria-label'))).toEqual(labels)
      expect(radios.map(radio => radio.getAttribute('title'))).toEqual(labels)
      expect(radios.map(radio => radio.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
      expect(radios.map(radio => radio.querySelector('svg')?.getAttribute('aria-hidden'))).toEqual(['true', 'true', 'true'])
      expect(radios.map(radio => radio.getAttribute('tabindex'))).toEqual(['-1', '0', '-1'])
      await act(async () => radios[0].click())
      expect(radios[0].getAttribute('aria-checked')).toBe('true')
      await act(async () => radios[1].click())
      expect(radios[1].getAttribute('aria-checked')).toBe('true')
      radios[1].focus()
      await act(async () => { radios[1].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'ArrowRight' })) })
      expect(radios[2].getAttribute('aria-checked')).toBe('true')
      expect(document.activeElement).toBe(radios[2])
      expect(profiles).toEqual(['driving-car', 'foot-walking', 'cycling-regular'])
    } finally {
      await act(async () => root?.unmount())
      host.remove()
      tMessages = ru
    }
  })
})

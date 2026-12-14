import type { Root } from 'react-dom/client'
import type React from 'react'
import type { PrintDirectory } from '@/data/travelBooks/schema/providers'

const mockOpen = jest.fn().mockResolvedValue(true)
let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let PrintProvidersView: React.ComponentType<import('react').ComponentProps<
  typeof import('@/components/books/printProviders/PrintProviders.web').PrintProvidersView
>>
let directory: PrintDirectory

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/utils/externalLinks', () => ({
    ...jest.requireActual('@/utils/externalLinks'),
    openExternalUrlInNewTab: mockOpen,
  }))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ PrintProvidersView } = require('@/components/books/printProviders/PrintProviders.web'))
  const { printDirectorySchema } = require('@/data/travelBooks/schema/providers')
  directory = printDirectorySchema.parse(require('@/data/travelBooks/providers.json'))
})

it('preserves ordinary and browser-managed opens for a named Kraków printing partner (#4080)', async () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  const onProviderOpened = jest.fn()
  try {
    await act(async () => {
      root.render(createElement(PrintProvidersView, {
        directory, profileId: 'album-a5', bodyPageCount: 108, initialCountry: 'PL', onProviderOpened,
      }))
    })
    const city = container.querySelector('select')!
    await act(async () => {
      city.value = 'krakow'
      city.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const vendor = directory.providers.find(item => item.name === 'Kseropak')!
    const link = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href]')).find(
      item => item.getAttribute('aria-label')?.endsWith(': Kseropak'),
    )!
    expect(link).toBeDefined()
    expect(link.getAttribute('href')).toBe(new URL(vendor.url).href)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.rel.split(/\s+/)).toContain('noopener')
    expect(link.textContent).toContain('Сайт пункта печати')

    for (const [type, options] of [
      ['click', { ctrlKey: true }], ['click', { metaKey: true }], ['auxclick', { button: 1 }],
    ] as const) {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...options })
      await act(async () => { link.dispatchEvent(event) })
      expect(event.defaultPrevented).toBe(false)
    }
    expect(mockOpen).not.toHaveBeenCalled()

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    await act(async () => { link.dispatchEvent(event) })
    expect(event.defaultPrevented).toBe(true)
    expect(mockOpen).toHaveBeenCalledTimes(1)
    expect(mockOpen).toHaveBeenCalledWith(vendor.url)
    expect(onProviderOpened).toHaveBeenCalledWith(vendor.id)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})

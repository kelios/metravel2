import type { Root } from 'react-dom/client'
import { sharedStaticResources as be } from '@/i18n/locales/be/static/shared_static'
import { sharedStaticResources as en } from '@/i18n/locales/en/static/shared_static'
import { sharedStaticResources as pl } from '@/i18n/locales/pl/static/shared_static'
import { sharedStaticResources as ru } from '@/i18n/locales/ru/static/shared_static'
import { sharedStaticResources as uk } from '@/i18n/locales/uk/static/shared_static'

describe('offline help on /app (#4120)', () => {
  let ReactActual: typeof import('react')
  let createRoot: typeof import('react-dom/client').createRoot
  let AppDownloadScreen: typeof import('@/app/app').default
  let root: Root
  let container: HTMLDivElement

  beforeAll(() => {
    jest.resetModules()
    jest.doMock('react-native', () => jest.requireActual('react-native-web'))
    jest.doMock('expo-router', () => ({ useIsFocused: () => false }))
    jest.doMock('@/components/layout/CustomHeader', () => ({ __esModule: true, default: () => null }))
    jest.doMock('@/components/seo/LazyInstantSEO', () => ({ __esModule: true, default: () => null }))
    jest.doMock('@/components/appDownload/AppDownloadJsonLd', () => ({ __esModule: true, default: () => null }))
    jest.doMock('@/components/appDownload/AppStoreButtons', () => ({ __esModule: true, default: () => null }))
    jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }))
    jest.doMock('@/components/ui/LinkPressable', () => ({
      __esModule: true,
      default: ({ href, children }: { href: string; children: import('react').ReactNode }) =>
        require('react').createElement('a', { href }, children),
    }))
    ReactActual = require('react')
    ;({ createRoot } = require('react-dom/client'))
    AppDownloadScreen = require('@/app/app').default
  })

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await ReactActual.act(async () => root.unmount())
    container.remove()
  })

  it('renders a unique real fragment target, the signed-in native path and a separate web library link', async () => {
    await ReactActual.act(async () => root.render(ReactActual.createElement(AppDownloadScreen)))
    expect(container.querySelectorAll('#offline')).toHaveLength(1)
    const section = container.querySelector('#offline')!
    expect(section.querySelector('h2')).not.toBeNull()
    expect(section.textContent).toMatch(/iOS.*Android.*войдите.*Профиль.*Настройки.*Офлайн/i)
    expect(section.textContent).toMatch(/на сайте.*в том же браузере/i)
    expect(section.querySelector('a[href="/offline"]')?.textContent).toMatch(/офлайн/i)
  })
  it.each(Object.entries({ be, en, pl, ru, uk }))('%s renders the real fragment and offline library link', async (locale, resources) => {
    const { i18n, translate }: typeof import('@/i18n') = require('@/i18n')
    const original = i18n.language
    try {
      await i18n.changeLanguage(locale)
      await ReactActual.act(async () => root.render(ReactActual.createElement(AppDownloadScreen)))
      const fragment = container.querySelector('#offline')
      expect(container.querySelectorAll('#offline')).toHaveLength(1)
      expect(fragment?.querySelector('h2')?.textContent).toBe(resources['appDownload.page.offlineHeading'])
      expect(fragment?.textContent).toContain(resources['appDownload.page.offlineWebPath'])
      expect(fragment?.querySelector('a[href="/offline"]')?.textContent).toBe(translate('offline:settingsTitle'))
    } finally {
      await i18n.changeLanguage(original)
    }
  })
  it.each(Object.entries({ be, en, pl, ru, uk }))('%s keeps the native path distinct from the web instructions', (_locale, copy) => {
    const native = copy['appDownload.page.offlineNativePath']
    const web = copy['appDownload.page.offlineWebPath']
    expect(native).toMatch(/iOS.*Android/)
    expect(native.match(/{{\w+}}/g)).toEqual(['{{profile}}', '{{settings}}', '{{library}}'])
    expect(web).not.toMatch(/{{|iOS|Android/)
    expect(web.trim().length).toBeGreaterThan(30)
  })

})

import type { Root } from 'react-dom/client'

let ReactActual: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let LanguageOptionList: typeof import('@/components/layout/LanguageOptionList').default
const setLocale = jest.fn(async () => undefined)

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => {
    const React = require('react')
    return () => React.createElement('span')
  })
  jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => new Proxy({}, { get: () => '#123456' }),
  }))
  jest.doMock('@/i18n/LocaleProvider', () => ({
    useLocale: () => ({
      locale: 'pl',
      setLocale,
      supportedLocales: ['ru', 'be', 'uk', 'pl', 'en'],
    }),
  }))
  jest.doMock('@/i18n/localeLabels', () => ({
    getLocaleDisplayName: (locale: string) => locale,
    getLocaleDisplayCode: (locale: string) => locale.toUpperCase(),
  }))
  ReactActual = require('react')
  ;({ createRoot } = require('react-dom/client'))
  LanguageOptionList = require('@/components/layout/LanguageOptionList.tsx').default
})

it('marks the selected language with aria-checked and selects another with Space', async () => {
  const { act, createElement } = ReactActual
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  setLocale.mockClear()

  try {
    await act(() => root.render(createElement(LanguageOptionList, { testIDPrefix: 'header-language-option' })))
    const option = (locale: string) => container.querySelector<HTMLElement>(`[data-testid="header-language-option-${locale}"]`)!
    expect(option('pl').getAttribute('role')).toBe('radio')
    expect(option('pl').getAttribute('aria-checked')).toBe('true')
    expect(option('en').getAttribute('aria-checked')).toBe('false')

    const english = option('en')
    english.focus()
    await act(() => {
      english.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
    })
    expect(setLocale).toHaveBeenCalledWith('en')
  } finally {
    await act(() => root.unmount())
    container.remove()
  }
})

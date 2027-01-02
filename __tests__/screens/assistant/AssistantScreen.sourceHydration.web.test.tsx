/**
 * @jest-environment jsdom
 */

import type React from 'react'

/**
 * #5303: статическая оболочка `/assistant` собирается без строки запроса, а браузер приходит с
 * `?source=travel:816`. Первый клиентский рендер выбирал примеры «по источнику», серверная разметка
 * несла общие — текст трёх кнопок расходился, React #418 (3 загрузки из 3 на штатной сборке).
 *
 * Здесь — настоящий серверный рендер react-native-web без параметра и настоящая гидрация
 * `hydrateRoot` с параметром: разметка сходится, а примеры «по источнику» появляются после гидрации.
 * Контроли: ссылка, которая не разбирается, оставляет общие примеры; обычное клиентское монтирование
 * (переход внутри приложения) приходит к примерам «по источнику».
 */

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let hydrateRoot: typeof import('react-dom/client').hydrateRoot
let createRoot: typeof import('react-dom/client').createRoot
let renderToString: typeof import('react-dom/server').renderToString
let AssistantScreen: React.ComponentType<{ sourceParam?: string | string[] | null }>
let general: string[]
let bySource: string[]

const EXAMPLE = '[data-testid="assistant-example"]'

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  // The jest-expo preset resolves `.native` files; the browser gets these variants.
  jest.doMock('@/components/ui/KeyboardAvoidingContainer', () => jest.requireActual('@/components/ui/KeyboardAvoidingContainer.tsx'))
  jest.doMock('@/components/ui/KeyboardFormScrollView', () => jest.requireActual('@/components/ui/KeyboardFormScrollView.tsx'))
  jest.doMock('@/hooks/nativeKeyboardFrame', () => jest.requireActual('@/hooks/nativeKeyboardFrame.ts'))
  jest.doMock('@/components/screens/assistant/useAssistantChat', () => ({
    useAssistantChat: () => ({
      turns: [],
      sourceRef: null,
      sourceCard: null,
      remaining: 20,
      inputError: null,
      busy: false,
      ask: async () => undefined,
      stop: () => undefined,
      retry: () => undefined,
      clearInputError: () => undefined,
    }),
  }))
  jest.doMock('@/components/layout/ScreenHeaderContext', () => ({ useScreenHeader: () => undefined }))
  jest.doMock('@/components/layout/bottomChromeInset', () => ({
    useScrollBottomPadding: () => 16,
    asBottomDimension: (value: number) => value,
  }))
  jest.doMock('@/components/seo/LazyInstantSEO', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/components/screens/assistant/AssistantProfileNotice', () => ({ AssistantProfileNotice: () => null }))
  // Карточка хода тянет карточки с reanimated; в проверяемом пустом состоянии ходов нет.
  jest.doMock('@/components/screens/assistant/AssistantTurnCard', () => ({ AssistantTurnCard: () => null }))
  jest.doMock('@/hooks/useResponsive', () => ({
    useResponsive: () => ({ width: 1280, isPhone: false, isLargePhone: false }),
  }))
  ;({ createElement, act } = require('react'))
  ;({ hydrateRoot, createRoot } = require('react-dom/client'))
  // `.node`: браузерная сборка серверного рендера требует MessageChannel, которого нет в jsdom.
  ;({ renderToString } = require('react-dom/server.node'))
  AssistantScreen = require('@/components/screens/assistant/AssistantScreen').default
  const { aiAssistStaticResources } = require('@/i18n/locales/ru/static/ai_assist_static')
  general = [1, 2, 3].map((n) => aiAssistStaticResources[`ask.example${n}`])
  bySource = [1, 2, 3].map((n) => aiAssistStaticResources[`ask.sourceExample${n}`])
}, 60_000)

const isHydrationMessage = (args: unknown[]) =>
  /hydrat|did not match|server rendered|#418|#419|#423|#425/i.test(args.map(String).join(' '))

const labels = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>(EXAMPLE)].map((node) => (node.textContent ?? '').trim())

/** Сервер рисует экран без параметра, клиент гидрирует его с `sourceParam`. */
async function hydrateWith(sourceParam: string | null) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  container.innerHTML = renderToString(createElement(AssistantScreen, { sourceParam: null }))
  const serverLabels = labels(container)
  const serverNodes = [...container.querySelectorAll<HTMLElement>(EXAMPLE)]

  const hydrationErrors: unknown[] = []
  const consoleError = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (isHydrationMessage(args)) hydrationErrors.push(args)
  })
  let root: import('react-dom/client').Root | undefined
  await act(async () => {
    root = hydrateRoot(container, createElement(AssistantScreen, { sourceParam }), {
      onRecoverableError: (error) => hydrationErrors.push(error),
    })
  })
  await act(async () => {
    await Promise.resolve()
  })
  consoleError.mockRestore()

  return {
    container,
    serverLabels,
    serverNodes,
    hydrationErrors,
    cleanup: async () => {
      await act(async () => root?.unmount())
      container.remove()
    },
  }
}

describe('/assistant?source=…: примеры и серверная оболочка (#5303)', () => {
  it('оболочка без параметра несёт три общих примера', () => {
    const html = renderToString(createElement(AssistantScreen, { sourceParam: null }))
    const container = document.createElement('div')
    container.innerHTML = html
    expect(labels(container)).toEqual(general)
  })

  it.each(['travel:816', 'quest:1'])('гидрация с `?source=%s` сходится с оболочкой, примеры «по источнику» приходят после неё', async (param) => {
    const view = await hydrateWith(param)
    try {
      expect(view.serverLabels).toEqual(general)
      // Расхождения нет: React не сообщил о нём и не заменил серверную разметку экрана.
      expect(view.hydrationErrors).toEqual([])
      expect(view.container.querySelector('[data-testid="assistant-screen"]')?.getAttribute('data-live')).toBe('true')
      // После гидрации — примеры под страницу, с которой пришёл посетитель.
      expect(labels(view.container)).toEqual(bySource)
    } finally {
      await view.cleanup()
    }
  })

  it('контроль: ссылка, которая не разбирается, оставляет общие примеры и те же узлы кнопок', async () => {
    const view = await hydrateWith('bogus')
    try {
      expect(view.hydrationErrors).toEqual([])
      expect(labels(view.container)).toEqual(general)
      expect([...view.container.querySelectorAll<HTMLElement>(EXAMPLE)]).toEqual(view.serverNodes)
    } finally {
      await view.cleanup()
    }
  })

  it('клиентское монтирование без оболочки (переход внутри приложения) показывает примеры «по источнику»', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    let root: import('react-dom/client').Root | undefined
    await act(async () => {
      root = createRoot(container)
      root.render(createElement(AssistantScreen, { sourceParam: 'travel:816' }))
    })
    try {
      expect(labels(container)).toEqual(bySource)
    } finally {
      await act(async () => root?.unmount())
      container.remove()
    }
  })
})

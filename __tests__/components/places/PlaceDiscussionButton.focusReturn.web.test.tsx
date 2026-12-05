/**
 * @jest-environment jsdom
 */

// #3706: после «Назад» со входа обсуждение открывается по `?discussion=`, но
// смена маршрута успевает перенести фокус на #main-content, и окно запоминает
// именно его. Закрытие обсуждения возвращает фокус на «Комментарии» своей
// карточки, а не туда, где фокус был в момент открытия. Проверка идёт в DOM
// react-native-web: фокус — свойство документа. Окно заменено простой панелью:
// здесь проверяется контракт кнопки, а не Modal.
import type React from 'react'
import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let waitFor: typeof import('@testing-library/dom').waitFor
let createRoot: typeof import('react-dom/client').createRoot
let Button: React.ComponentType<{ pointId: number; placeTitle: string; requestedFromUrl?: boolean }>

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: jest.fn(), setParams: jest.fn(), push: jest.fn() }),
}))
jest.mock('@expo/vector-icons/Feather', () => () => null)
jest.mock('@/components/places/PlaceCommentsPanel', () => {
  const { createElement: h } = require('react')
  return ({ onClose }: { onClose: () => void }) =>
    h('button', { type: 'button', 'data-testid': 'panel-close', onClick: onClose }, 'Закрыть')
})

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ act, createElement } = require('react'))
  ;({ waitFor } = require('@testing-library/dom'))
  ;({ createRoot } = require('react-dom/client'))
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Button = require('@/components/places/PlaceDiscussionButton').default
})

let container: HTMLDivElement
let main: HTMLDivElement
let root: Root

beforeEach(() => {
  main = document.createElement('div')
  main.id = 'main-content'
  main.tabIndex = -1
  container = document.createElement('div')
  main.appendChild(container)
  document.body.appendChild(main)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  main.remove()
})

const discussionButton = () => container.querySelector<HTMLElement>('[data-testid="place-discussion-101"]')
const closeButton = () => container.querySelector<HTMLElement>('[data-testid="panel-close"]')

it('returns focus to «Комментарии» after the route moved it to #main-content', async () => {
  await act(async () => {
    root.render(createElement(Button, { pointId: 101, placeTitle: 'Замок', requestedFromUrl: true }))
  })
  await waitFor(() => expect(closeButton()).not.toBeNull())
  // Эффект смены маршрута (`WebAppRuntimeEffects`) срабатывает после эффекта карточки.
  main.focus()
  expect(document.activeElement).toBe(main)

  await act(async () => { closeButton()!.click() })
  expect(closeButton()).toBeNull()
  await waitFor(() => expect(document.activeElement).toBe(discussionButton()))
})

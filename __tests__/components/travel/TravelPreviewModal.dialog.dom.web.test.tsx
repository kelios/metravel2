import type React from 'react'
import type { Root } from 'react-dom/client'

// #4095: превью карточки в мастере полагается на RNW Modal — он и есть диалог
// (роль, aria-modal, ловушка, Escape, возврат фокуса). Вторая роль внутри давала
// два вложенных `aria-modal`, внешний без имени.
let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let TravelPreviewModal: React.ComponentType<any>

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => {
    const ReactActual = jest.requireActual('react')
    return { __esModule: true, default: ({ name }: { name: string }) => ReactActual.createElement('span', null, name) }
  })
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  TravelPreviewModal = require('@/components/travel/TravelPreviewModal').default
})

describe('превью карточки — один диалог (#4095)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })

  it('даёт ровно один именованный modal-диалог и закрывается по Escape', async () => {
    const onClose = jest.fn()
    await act(async () => {
      root.render(createElement(TravelPreviewModal, { visible: true, onClose, formData: { name: 'Тест' } }))
    })

    // RNW делает слой активным диалогом по окончании fade-in.
    const modal = document.querySelector<HTMLElement>('[aria-modal="true"]')
    expect(modal).not.toBeNull()
    const portalRoot = Array.from(document.body.children).find((node) => node.contains(modal))
    await act(async () => {
      portalRoot?.firstElementChild?.dispatchEvent(new Event('animationend', { bubbles: true }))
    })

    const dialogs = document.querySelectorAll('[role="dialog"]')
    expect(dialogs).toHaveLength(1)
    expect(document.querySelectorAll('[aria-modal="true"]')).toHaveLength(1)
    expect(dialogs[0].getAttribute('aria-label')).toBe('Превью карточки')

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

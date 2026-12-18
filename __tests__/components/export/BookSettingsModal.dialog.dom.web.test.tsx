import type React from 'react'
import type { Root } from 'react-dom/client'

// #4095: «Экспорт в PDF» на странице путешествия открывал два вложенных
// `aria-modal`: безымянный слой RNW Modal и собственный диалог окна настроек.
// Здесь настоящий DOM react-native-web и вся цепочка кнопки страницы:
// TravelPdfExportControl → ленивый мост → ленивое окно настроек.
let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let TravelPdfExportControl: React.ComponentType<any>

const LAST_SETTINGS = {
  title: 'Путешествие: Тест',
  subtitle: '',
  coverType: 'auto',
  template: 'minimal',
  sortOrder: 'date-desc',
  includeToc: true,
  includeGallery: true,
  includeMap: true,
  includeChecklists: false,
  checklistSections: ['clothing', 'food', 'electronics'],
}

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/components/export/BookSettingsModal', () =>
    jest.requireActual('@/components/export/BookSettingsModal.tsx'),
  )
  jest.doMock('@expo/vector-icons/Feather', () => {
    const ReactActual = jest.requireActual('react')
    return { __esModule: true, default: ({ name }: { name: string }) => ReactActual.createElement('span', null, name) }
  })
  // Стабильные ссылки: мост сообщает состояние наверх эффектом по `cancel`.
  const exportState = {
    pdfExport: { isGenerating: false, progress: 0, currentStage: 'validating', cancel: jest.fn() },
    lastSettings: LAST_SETTINGS,
    settingsSummary: 'minimal',
    handleOpenPrintBookWithSettings: jest.fn(async () => undefined),
  }
  jest.doMock('@/components/travel/hooks/useSingleTravelExport', () => ({
    useSingleTravelExport: () => exportState,
  }))
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  TravelPdfExportControl = require('@/components/travel/TravelPdfExportControl').default
})

const nextFrames = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60))
  })

describe('окно экспорта PDF — один диалог (#4095)', () => {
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

  it('открывает один именованный modal-диалог, Escape закрывает и возвращает фокус на кнопку', async () => {
    await act(async () => {
      root.render(
        createElement(TravelPdfExportControl, {
          travel: { id: 1, slug: 'test', name: 'Тест' },
          mutedText: '#555',
          actionBtnStyle: null,
        }),
      )
    })

    const trigger = container.querySelector<HTMLElement>('[role="button"]')
    expect(trigger).not.toBeNull()
    trigger!.focus()
    expect(document.activeElement).toBe(trigger)

    await act(async () => {
      trigger!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    // Ленивые мост и окно: даём обоим чанкам догрузиться.
    for (let i = 0; i < 5 && !document.querySelector('[role="dialog"]'); i += 1) {
      await nextFrames()
    }

    const dialogs = document.querySelectorAll('[role="dialog"]')
    const modalLayers = document.querySelectorAll('[aria-modal="true"]')
    expect(dialogs).toHaveLength(1)
    expect(modalLayers).toHaveLength(1)
    expect(modalLayers[0]).toBe(dialogs[0])

    const dialog = dialogs[0] as HTMLElement
    const labelledBy = dialog.getAttribute('aria-labelledby')
    expect(labelledBy).toBeTruthy()
    expect(document.getElementById(labelledBy!)?.textContent).toContain('Настройки фотоальбома')

    await nextFrames()
    expect(dialog.contains(document.activeElement)).toBe(true)

    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      document.activeElement!.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true, cancelable: true }))
    })
    await nextFrames()

    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.querySelector('[aria-modal="true"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })
})

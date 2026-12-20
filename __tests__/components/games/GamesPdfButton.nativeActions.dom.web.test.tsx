import type React from 'react'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GamesPdfButton: typeof import('@/components/games/GamesPdfButton').default

const mockPrint = jest.fn()
jest.mock('@/utils/games/gameFileAction', () => ({
  isGameFilePrintAvailable: () => true,
  startGameFileAction: jest.fn().mockResolvedValue(true),
  startGamePrintAction: (...args: unknown[]) => mockPrint(...args),
}))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({
    t: (key: string, values?: { action: string; deck: string }) =>
      values ? `${values.action}: ${values.deck}` : key,
  }),
}))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => {
    const web = jest.requireActual('react-native-web')
    return { ...web, Platform: { ...web.Platform, OS: 'ios' } }
  })
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  GamesPdfButton = require('@/components/games/GamesPdfButton').default
})

afterEach(() => {
  testDom.cleanup()
  mockPrint.mockReset()
})

const analytics = { activityId: 'nesvizh', kind: 'coloring' as const, source: 'article' as const, asset: 'sheet' as const }

it('retains the compact PDF label but names each native share action by its document', () => {
  const { render, screen } = testDom
  render(createElement('div', null, ...['Несвиж', 'Мир'].map(title => createElement(GamesPdfButton, {
    key: title, url: '/sheet.pdf', label: 'PDF', accessibilityLabel: 'Web download name',
    documentTitle: title, compact: true, analytics,
  }))))
  expect(screen.getAllByText('PDF')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'gamesStatic:pdfShareNative: Несвиж' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'gamesStatic:pdfShareNative: Мир' })).toBeTruthy()
})

it('returns silently to the available print button after dismissal; alerts on real failure', async () => {
  const { render, screen, fireEvent, act } = testDom
  mockPrint.mockResolvedValueOnce('cancelled').mockResolvedValueOnce('unavailable')
  render(createElement(GamesPdfButton, { url: '/sheet.pdf', label: 'PDF', documentTitle: 'Несвиж', analytics }))
  const print = screen.getByRole('button', { name: 'gamesStatic:pdfPrintNative: Несвиж' })
  await act(async () => { fireEvent.click(print) })
  expect(mockPrint).toHaveBeenCalledWith('/sheet.pdf')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(print.getAttribute('aria-disabled')).not.toBe('true')
  await act(async () => { fireEvent.click(print) })
  expect(screen.getByRole('alert').textContent).toBe('gamesStatic:pdfErrorNative')
})

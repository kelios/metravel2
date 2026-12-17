import type React from 'react'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GamesPdfButton: typeof import('@/components/games/GamesPdfButton.web').default

const mockStartDownload = jest.fn()
jest.mock('@/utils/externalLinks', () => ({ startBrowserFileDownload: (url: string) => mockStartDownload(url) }))
const mockAnalytics = jest.fn()
jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (name: string, params: Record<string, unknown>) => mockAnalytics(name, params),
  sendAnalyticsEvent: (name: string, params: Record<string, unknown>) => mockAnalytics(name, params),
}))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string) => key }),
}))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  GamesPdfButton = require('@/components/games/GamesPdfButton.web').default
})

const analytics = { activityId: 'nesvizh', kind: 'coloring' as const, source: 'article' as const, asset: 'sheet' as const }

afterEach(() => {
  testDom.cleanup()
  mockAnalytics.mockReset()
})

it('confirms a started download in a polite live region (#4297)', () => {
  mockStartDownload.mockReturnValue(true)
  const { render, screen, fireEvent } = testDom
  render(createElement(GamesPdfButton, { url: '/sheet.pdf', label: 'PDF', analytics }))
  expect(screen.queryByText('gamesStatic:pdfStarted')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'PDF' }))

  expect(mockStartDownload).toHaveBeenCalledWith(`${window.location.origin}/sheet.pdf`)
  expect(screen.getByText('gamesStatic:pdfStarted').getAttribute('aria-live')).toBe('polite')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(mockAnalytics).toHaveBeenCalledWith('game_pdf_download', expect.objectContaining({
    activity_id: 'nesvizh', kind: 'coloring', source: 'article', asset: 'sheet', method: 'download',
  }))
})

it('reports a failed start as an alert without the confirmation', () => {
  mockStartDownload.mockReturnValue(false)
  const { render, screen, fireEvent } = testDom
  render(createElement(GamesPdfButton, { url: '/sheet.pdf', label: 'PDF', analytics }))
  fireEvent.click(screen.getByRole('button', { name: 'PDF' }))
  expect(screen.getByRole('alert').textContent).toBe('gamesStatic:pdfError')
  expect(screen.queryByText('gamesStatic:pdfStarted')).toBeNull()
  expect(mockAnalytics).not.toHaveBeenCalled()
})

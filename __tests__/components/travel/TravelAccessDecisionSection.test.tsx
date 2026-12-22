import { fireEvent, render, screen, within } from '@testing-library/react-native'

import TravelAccessDecisionSection from '@/components/travel/details/sections/TravelAccessDecisionSection'
import { accessDecisionPayload, accessDecisionTravel } from '@/__tests__/fixtures/travelAccessDecision'
import { openExternalUrl } from '@/utils/externalLinks'

jest.mock('@/utils/externalLinks', () => ({
  ...jest.requireActual('@/utils/externalLinks'),
  openExternalUrl: jest.fn(async () => true),
}))

const sectionStyles = { sectionContainer: {}, sectionHeaderText: {}, sectionSubtitle: {} } as any
const onShowStart = jest.fn()
const show = (payload?: unknown) => render(
  <TravelAccessDecisionSection
    travel={accessDecisionTravel(payload)}
    sectionStyles={sectionStyles}
    onShowStart={onShowStart}
  />,
)

describe('TravelAccessDecisionSection', () => {
  beforeEach(() => jest.clearAllMocks())

  it('labels the official check, our own visit and the unconfirmed part separately', async () => {
    await show()
    expect(screen.getByText('Доступ и правила')).toBeTruthy()
    expect(screen.getByText(/^Мы были здесь: август 2026/)).toBeTruthy()
    expect(screen.getByText('Наш опыт')).toBeTruthy()

    const closed = within(screen.getByTestId('travel-access-rule-dog-closed'))
    expect(closed.getByText('Нельзя')).toBeTruthy()
    expect(closed.getByText(/Официально, проверено 21 декабря 2026/)).toBeTruthy()

    const unknown = within(screen.getByTestId('travel-access-rule-ticket-unknown'))
    expect(unknown.getByText('Не подтверждено')).toBeTruthy()
    expect(unknown.getByText('Сведений о плате нет.')).toBeTruthy()
    expect(unknown.queryByText(/Официально/)).toBeNull()
  })

  it('names one state by what it is about', async () => {
    const payload = accessDecisionPayload()
    const [ticket, season, , dog] = payload.rules
    Object.assign(season, { state: 'allowed' })
    Object.assign(dog, { state: 'allowed' })
    Object.assign(ticket, { state: 'not_applicable', claim: 'Билет не нужен.', evidence: dog.evidence })
    payload.visit = { ...payload.visit, date: '2026-08-14', precision: 'day' }
    await show(payload)
    expect(within(screen.getByTestId('travel-access-rule-season-allowed')).getByText('Открыто')).toBeTruthy()
    expect(within(screen.getByTestId('travel-access-rule-dog-allowed')).getByText('Можно')).toBeTruthy()
    expect(within(screen.getByTestId('travel-access-rule-ticket-not_applicable')).getByText('Не относится')).toBeTruthy()
    expect(screen.getByText(/^Мы были здесь: 14 августа 2026/)).toBeTruthy()
  })

  it('opens the source through the shared helper', async () => {
    await show()
    const rule = within(screen.getByTestId('travel-access-rule-dog-closed'))
    await fireEvent.press(rule.getByRole('link'))
    expect(openExternalUrl).toHaveBeenCalledWith('https://www.tanap.sk/zvierata.pdf')
  })

  it('shows the public start point of the same article on the map', async () => {
    await show()
    await fireEvent.press(screen.getByRole('button', { name: 'Показать старт на карте' }))
    expect(onShowStart).toHaveBeenCalledWith({ id: 16977, coord: '49.13,20.22' })
  })

  it('renders nothing without a valid record', async () => {
    await show({ ...accessDecisionPayload(), schema_version: 2 })
    expect(screen.queryByTestId('travel-access-decision')).toBeNull()
  })
})

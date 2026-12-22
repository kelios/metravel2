import type { PrivacySettingsDto } from '@/api/privacy'
import { render, fireEvent } from '@testing-library/react-native'

jest.mock('@/constants/designSystem', () => ({
  DESIGN_TOKENS: { radii: { sm: 8, md: 12, lg: 16, pill: 999 } },
}))

const mockSetAudience = jest.fn()
const initialSettings: PrivacySettingsDto = {
    trips: 'all',
    routes: 'all',
    social: 'registered',
    achievements: 'all',
    visited_places: 'all',
}
const initialState = {
  settings: initialSettings as PrivacySettingsDto | undefined,
  isLoading: false,
  isError: false,
  isSaving: false,
  setAudience: mockSetAudience,
  refetch: jest.fn(),
}
let mockHookState = initialState
jest.mock('@/hooks/usePrivacySettings', () => ({
  usePrivacySettings: () => mockHookState,
}))

import PrivacySettingsMatrix from '@/components/settings/PrivacySettingsMatrix'

beforeEach(() => {
  jest.clearAllMocks()
  mockHookState = { ...initialState, settings: { ...initialSettings } }
})

describe('PrivacySettingsMatrix', () => {
  it('renders a row for every content type', async () => {
    const { getByText } = await render(<PrivacySettingsMatrix />)
    expect(getByText('Путешествия')).toBeTruthy()
    expect(getByText('Маршруты')).toBeTruthy()
    expect(getByText('Контакты и соцсети')).toBeTruthy()
    expect(getByText('Достижения')).toBeTruthy()
    expect(getByText('Посещённые места')).toBeTruthy()
  })

  it('calls setAudience with the chosen content type + audience', async () => {
    const { getAllByText } = await render(<PrivacySettingsMatrix />)
    // "Только я" appears once per content-type row; pressing the first toggles trips.
    await fireEvent.press(getAllByText('Только я')[0])
    expect(mockSetAudience).toHaveBeenCalledWith('trips', 'only_me')
  })

  it('shows a retry and no radios or misleading selection when settings are unknown', async () => {
    mockHookState = { ...mockHookState, settings: undefined, isError: true }
    const { getByText, queryAllByRole, queryByText } = await render(<PrivacySettingsMatrix />)
    expect(getByText('Не удалось загрузить настройки приватности. Повторите попытку.')).toBeTruthy()
    expect(queryAllByRole('radio')).toHaveLength(0)
    expect(queryByText('Путешествия')).toBeNull()
    await fireEvent.press(getByText('Повторить'))
    expect(mockHookState.refetch).toHaveBeenCalledTimes(1)
    expect(mockSetAudience).not.toHaveBeenCalled()
  })

  it('shows previously loaded actual selections with a stale-data notice and retry', async () => {
    mockHookState = { ...mockHookState, settings: { ...initialSettings, trips: 'only_me' }, isError: true }
    const { getByText, getAllByRole } = await render(<PrivacySettingsMatrix />)
    expect(getByText('Не удалось обновить настройки приватности. Показаны последние загруженные значения.')).toBeTruthy()
    const radios = getAllByRole('radio')
    expect(radios).toHaveLength(20)
    expect(radios[0].props.accessibilityState.selected).toBe(false)
    expect(radios[3].props.accessibilityState.selected).toBe(true)
    await fireEvent.press(getByText('Повторить'))
    expect(mockHookState.refetch).toHaveBeenCalledTimes(1)
  })

  it('shows a spinner while loading', async () => {
    mockHookState.isLoading = true
    const { queryByText } = await render(<PrivacySettingsMatrix />)
    expect(queryByText('Путешествия')).toBeNull()
  })
})

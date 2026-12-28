import { fireEvent, render, waitFor } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { TravelHeroFavoriteToggle } from '@/components/travel/details/TravelHeroFavoriteToggle'
import { showToast } from '@/utils/toast'

const mockAddFavorite = jest.fn()
const mockRemoveFavorite = jest.fn()
const mockIsFavorite = jest.fn()
const mockRequireAuth = jest.fn()

jest.mock('@/components/travel/details/TravelDetailsHeroStyles', () => ({
  useTravelDetailsHeroStyles: () => ({
    heroFavoriteBtn: {},
    heroFavoriteBtnActive: {},
    heroFavoriteBtnMobile: {},
    heroFavoriteBtnLabel: {},
    heroFavoriteBtnLabelActive: {},
  }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({ textOnDark: '#fff' }),
}))

jest.mock('@/context/AuthContext', () => ({
  useAuth: jest.fn(),
}))

jest.mock('@/context/FavoritesContext', () => ({
  useFavorites: () => ({
    addFavorite: mockAddFavorite,
    removeFavorite: mockRemoveFavorite,
    isFavorite: mockIsFavorite,
  }),
}))

jest.mock('@/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ requireAuth: mockRequireAuth, requireAuthFor: mockRequireAuth }),
}))

jest.mock('@/utils/toast', () => ({ ...jest.requireActual('@/utils/toast.web'),
  showToast: jest.fn(),
}))

const { useAuth } = jest.requireMock('@/context/AuthContext') as {
  useAuth: jest.Mock
}

describe('TravelHeroFavoriteToggle', () => {
  const originalPlatformOS = Platform.OS

  beforeEach(() => {
    Platform.OS = originalPlatformOS as any
    useAuth.mockReturnValue({ isAuthenticated: true })
    mockAddFavorite.mockReset()
    mockRemoveFavorite.mockReset()
    mockIsFavorite.mockReset()
    mockRequireAuth.mockReset()
    ;(showToast as jest.Mock).mockReset()
  })

  afterAll(() => {
    Platform.OS = originalPlatformOS as any
  })

  it('shows the web action label and keeps the desktop a11y label', async () => {
    Platform.OS = 'web' as any
    mockIsFavorite.mockReturnValue(false)

    const { getByLabelText, queryByText } = await render(
      <TravelHeroFavoriteToggle
        travel={{ id: 1, slug: 'desktop', name: 'Desktop travel' } as any}
        isMobile={false}
      />
    )

    expect(getByLabelText('Добавить в «Хочу поехать»')).toBeTruthy()
    expect(queryByText('Хочу поехать')).toBeTruthy()
  })

  it('uses mobile label text as a11y label and hides visible text', async () => {
    Platform.OS = 'ios' as any
    mockIsFavorite.mockReturnValue(true)

    const { getByLabelText, queryByText } = await render(
      <TravelHeroFavoriteToggle
        travel={{ id: 2, slug: 'mobile', name: 'Mobile travel' } as any}
        isMobile
      />
    )

    expect(getByLabelText('В «Хочу поехать»')).toBeTruthy()
    expect(queryByText('В «Хочу поехать»')).toBeNull()
  })

  it('saves web guest routes locally and explains sync', async () => {
    Platform.OS = 'web' as any
    useAuth.mockReturnValue({ isAuthenticated: false, authReady: true })
    mockIsFavorite.mockReturnValue(false)

    const { getByLabelText, queryByText } = await render(
      <TravelHeroFavoriteToggle
        travel={{ id: 3, slug: 'auth', name: 'Auth travel' } as any}
        isMobile={false}
      />
    )

    const button = getByLabelText('Добавить в «Хочу поехать»')
    expect(queryByText('Войдите или зарегистрируйтесь, чтобы сохранить маршрут.')).toBeNull()
    expect(button.props.accessibilityHint).toBe('Войдите, чтобы синхронизировать «Хочу поехать».')
    await fireEvent.press(button)
    expect(mockRequireAuth).not.toHaveBeenCalled()
    expect(mockAddFavorite).toHaveBeenCalledWith(expect.objectContaining({ id: 3, type: 'travel' }))
    expect(showToast).toHaveBeenCalledTimes(1)
    expect(showToast).not.toHaveBeenCalledWith(expect.objectContaining({ text1: 'Войдите, чтобы сохранять маршруты' }))
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ text1: 'Сохранено на этом устройстве', action: expect.any(Object) })
    )
  })

  it('saves Android guest favorite locally instead of requiring auth', async () => {
    Platform.OS = 'android' as any
    useAuth.mockReturnValue({ isAuthenticated: false })
    mockIsFavorite.mockReturnValue(false)
    mockAddFavorite.mockResolvedValue(undefined)

    const { getByLabelText } = await render(
      <TravelHeroFavoriteToggle
        travel={{
          id: 384,
          slug: 'zakshuvek-biriuzovyi-karer',
          name: 'Закшувек',
          travel_image_thumb_url: 'https://cdn.example.com/zakshuvek.jpg',
          countryName: 'Польша',
        } as any}
        isMobile
      />
    )

    await fireEvent.press(getByLabelText('Хочу поехать'))

    await waitFor(() => {
      expect(mockAddFavorite).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 384,
          type: 'travel',
          title: 'Закшувек',
          url: '/travels/zakshuvek-biriuzovyi-karer',
        })
      )
    })

    expect(mockRequireAuth).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        text1: 'Сохранено на этом устройстве',
        text2: 'Войдите, чтобы синхронизировать «Хочу поехать».',
      })
    )
  })

  it('adds favorite and shows success toast', async () => {
    mockIsFavorite.mockReturnValue(false)
    mockAddFavorite.mockResolvedValue(undefined)

    const { getByLabelText } = await render(
      <TravelHeroFavoriteToggle
        travel={{
          id: 4,
          slug: 'add',
          name: 'Add travel',
          travel_image_thumb_url: 'https://cdn.example.com/thumb.jpg',
          countryName: 'Беларусь',
        } as any}
        isMobile={false}
      />
    )

    await fireEvent.press(getByLabelText('Добавить в «Хочу поехать»'))

    await waitFor(() => {
      expect(mockAddFavorite).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 4,
          type: 'travel',
          title: 'Add travel',
          url: '/travels/add',
        })
      )
    })

    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        text1: 'Добавлено в «Хочу поехать»',
      })
    )
  })

  it('removes favorite and shows success toast', async () => {
    mockIsFavorite.mockReturnValue(true)
    mockRemoveFavorite.mockResolvedValue(undefined)

    const { getByLabelText } = await render(
      <TravelHeroFavoriteToggle
        travel={{ id: 5, slug: 'remove', name: 'Remove travel' } as any}
        isMobile={false}
      />
    )

    await fireEvent.press(getByLabelText('Удалить из «Хочу поехать»'))

    await waitFor(() => {
      expect(mockRemoveFavorite).toHaveBeenCalledWith(5, 'travel')
    })

    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'info',
        text1: 'Удалено из «Хочу поехать»',
      })
    )
  })
})

/**
 * Тост первооткрывателя места объявляется один раз (#5291): `isFresh` — это
 * «недавнее», и без постоянной отметки тост и событие аналитики повторялись бы
 * при каждой перезагрузке страницы.
 */
import { render } from '@testing-library/react-native'

import Toast from '@/components/achievements/PlaceFirstBadgeToast'
import { __resetSeenAwardsMemoryForTests } from '@/utils/awardToastSeen'

const mockBadges = jest.fn()
const mockTrack = jest.fn()
const mockOwner = jest.fn<string | null, []>()

jest.mock('@/hooks/useGamification', () => ({
  useMyPlaceFirstBadges: (...args: unknown[]) => ({ scopeId: 'fixture', isCurrentScope: () => true, ...mockBadges(...args) }),
}))
jest.mock('@/utils/gamificationAnalytics', () => ({
  trackPlaceFirstBadgeEarned: (...args: unknown[]) => mockTrack(...args),
}))
jest.mock('@/hooks/useQueryOwner', () => ({
  useQueryOwner: () => mockOwner(),
}))

const place = (id: number, isFresh = true) => ({
  id,
  placeId: id * 10,
  placeName: `Место ${id}`,
  discoveredAt: '2026-12-22T09:00:00Z',
  isFresh,
})

describe('PlaceFirstBadgeToast (#5291)', () => {
  beforeEach(() => {
    mockBadges.mockReset()
    mockTrack.mockReset()
    mockOwner.mockReset()
    mockOwner.mockReturnValue('104')
  })

  it('свежий бейдж объявлен один раз, перезагрузка не повторяет тост и событие', async () => {
    mockBadges.mockReturnValue({ data: [place(1)] })
    const first = await render(<Toast />)
    expect(first.getByRole('alert')).toBeTruthy()
    expect(mockTrack).toHaveBeenCalledTimes(1)
    await first.unmount()

    __resetSeenAwardsMemoryForTests()
    const second = await render(<Toast />)
    expect(second.queryByRole('alert')).toBeNull()
    expect(mockTrack).toHaveBeenCalledTimes(1)
  })

  it('несвежий бейдж и неизвестный пользователь — тоста нет', async () => {
    mockBadges.mockReturnValue({ data: [place(2, false)] })
    const stale = await render(<Toast />)
    expect(stale.queryByRole('alert')).toBeNull()
    await stale.unmount()

    mockOwner.mockReturnValue(null)
    mockBadges.mockReturnValue({ data: [place(3)] })
    const guest = await render(<Toast />)
    expect(guest.queryByRole('alert')).toBeNull()
    expect(mockTrack).not.toHaveBeenCalled()
  })
})

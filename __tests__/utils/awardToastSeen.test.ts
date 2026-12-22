/**
 * Память «о награде уже сказано» (#5291): отметка переживает перезагрузку,
 * разделена по пользователям и не роняет тост при сбое хранилища.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'

import {
  __resetSeenAwardsMemoryForTests,
  badgeAwardKey,
  loadSeenAwards,
  peekSeenAwards,
  placeFirstAwardKey,
} from '@/utils/awardToastSeen'

const KEY = 'metravel:awardToastSeen:v1:'
const reload = () => __resetSeenAwardsMemoryForTests()

describe('awardToastSeen', () => {
  beforeEach(async () => {
    reload()
    await AsyncStorage.clear()
    jest.restoreAllMocks()
  })

  it('отметка переживает перезагрузку страницы', async () => {
    const seen = await loadSeenAwards('104')
    const award = badgeAwardKey(7, '2026-12-22T09:00:00Z')
    expect(seen.has(award)).toBe(false)
    seen.add(award)
    expect(seen.has(award)).toBe(true)

    reload()
    expect(peekSeenAwards('104')).toBeNull()
    const afterReload = await loadSeenAwards('104')
    expect(afterReload.has(award)).toBe(true)
    expect(peekSeenAwards('104')).toBe(afterReload)
  })

  it('у каждого пользователя своя память', async () => {
    const award = placeFirstAwardKey(3)
    ;(await loadSeenAwards('104')).add(award)

    reload()
    expect((await loadSeenAwards('1')).has(award)).toBe(false)
    expect((await loadSeenAwards('104')).has(award)).toBe(true)
  })

  it('повторная выдача значка — другой ключ', () => {
    expect(badgeAwardKey(7, '2026-12-22T09:00:00Z')).not.toBe(badgeAwardKey(7, '2026-12-23T09:00:00Z'))
    expect(badgeAwardKey(7, '2026-12-22T09:00:00Z')).not.toBe(placeFirstAwardKey(7))
  })

  it('записи старше недели не копятся', async () => {
    const now = Date.now()
    await AsyncStorage.setItem(`${KEY}104`, JSON.stringify({ old: now - 8 * 24 * 60 * 60 * 1000, fresh: now - 60 * 1000 }))

    const seen = await loadSeenAwards('104')
    expect(seen.has('old')).toBe(false)
    expect(seen.has('fresh')).toBe(true)

    seen.add('new')
    const stored = JSON.parse((await AsyncStorage.getItem(`${KEY}104`)) as string)
    expect(Object.keys(stored).sort()).toEqual(['fresh', 'new'])
  })

  it('испорченная запись и недоступное хранилище не роняют: остаётся память процесса', async () => {
    await AsyncStorage.setItem(`${KEY}104`, '{not json')
    expect((await loadSeenAwards('104')).has('any')).toBe(false)

    reload()
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('SecurityError'))
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('QuotaExceededError'))
    const seen = await loadSeenAwards('104')
    expect(() => seen.add('x')).not.toThrow()
    expect(seen.has('x')).toBe(true)
  })
})

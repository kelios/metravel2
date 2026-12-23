import { Platform } from 'react-native'
import { downloadTextFileWeb } from '@/utils/routeExport'
import { exportQuestOfflineMap } from '@/components/quests/questOfflineMapExport'
import { buildQuestRouteGeometry } from '@/components/quests/questRouteGeometry'

jest.mock('@/utils/routeExport', () => ({
  ...jest.requireActual('@/utils/routeExport'),
  downloadTextFileWeb: jest.fn(),
}))
jest.mock('@/components/quests/questRouteGeometry', () => ({
  ...jest.requireActual('@/components/quests/questRouteGeometry'),
  buildQuestRouteGeometry: jest.fn(),
}))

const provider = jest.mocked(buildQuestRouteGeometry)
const download = jest.mocked(downloadTextFileWeb)
const steps = [{ lat: 50, lng: 19 }, { lat: 50.1, lng: 19.1 }, { lat: 50.2, lng: 19.2 }]
const track: [number, number][] = [[19, 50], [19.05, 50.05], [19.2, 50.2]]
const base = { title: 'Test route', steps }

describe('#5081 actual offline GPX entrypoint retains legacy decision and provider contract', () => {
  const platform = Platform.OS
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    jest.clearAllMocks()
  })
  afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: platform }))

  it('supplied direct or default-routed track, single point, points-only and unrequired bypass the provider', async () => {
    expect(await exportQuestOfflineMap({ ...base, routeTrack: track, routeSource: 'direct' })).toBe(true)
    const direct = download.mock.calls.at(-1)?.[0].content
    expect(direct).toContain('<trkpt lat="50.05" lon="19.05">')
    expect(await exportQuestOfflineMap({ ...base, routeTrack: track })).toBe(true)
    const routed = download.mock.calls.at(-1)?.[0].content
    expect(routed).not.toEqual(direct) // legacy default source is routed, metadata differs
    expect(await exportQuestOfflineMap({ ...base, steps: [steps[0]] })).toBe(true)
    expect(await exportQuestOfflineMap({ ...base, pointsOnly: true })).toBe(true)
    expect(download.mock.calls.at(-1)?.[0].content).not.toContain('<trkpt ')
    expect(await exportQuestOfflineMap({ ...base, requireRoutedTrack: false })).toBe(true)
    expect(provider).not.toHaveBeenCalled()
  })

  it('requests the closed loop with existing provider options and declines an unverified direct result', async () => {
    provider.mockResolvedValueOnce({ track, source: 'direct', distanceM: 1, durationS: 1 })
    expect(await exportQuestOfflineMap({ ...base, closeLoop: true, routeMode: 'bike' })).toBe(false)
    expect(provider).toHaveBeenLastCalledWith([...steps, steps[0]], { routeMode: 'bike' })
    expect(download).not.toHaveBeenCalled()
    provider.mockResolvedValueOnce({ track, source: 'routed', distanceM: 1, durationS: 1 })
    expect(await exportQuestOfflineMap(base)).toBe(true)
    expect(provider).toHaveBeenLastCalledWith(steps, { routeMode: undefined })
    expect(download).toHaveBeenCalledTimes(1)
    const failure = new Error('provider failed')
    provider.mockRejectedValueOnce(failure)
    await expect(exportQuestOfflineMap(base)).rejects.toBe(failure)
    expect(download).toHaveBeenCalledTimes(1)
  })
})

import { formatNativeSupportDiagnostics } from '@/utils/nativeSupportDiagnostics'

it('rejects unknown platforms and prevents fields, identifiers or multiline values from leaking', () => {
  const synthetic = {
    appVersion: '1.0.8\naccount_id=123', buildVersion: 'device-serial', platform: 'ios',
    osVersion: '18.5\nlocation=51.0', locale: 'token-like-value',
    accountId: 'private-id', deviceSerial: 'serial-abc', token: 'secret', location: [1, 2],
  }
  expect(formatNativeSupportDiagnostics(synthetic)).toBe(
    'app_version=unknown\nbuild_version=unknown\nplatform=ios\nos_version=unknown\nlocale=unknown'
  )
  expect(formatNativeSupportDiagnostics({ ...synthetic, platform: 'web' })).toBeNull()
})

it('preserves actual numeric versions, not an arbitrary development string', () => {
  expect(formatNativeSupportDiagnostics({
    appVersion: '1.0.8', buildVersion: '27.2', platform: 'ios', osVersion: '18.5.1', locale: 'pl',
  })).toBe('app_version=1.0.8\nbuild_version=27.2\nplatform=ios\nos_version=18.5.1\nlocale=pl')
  expect(formatNativeSupportDiagnostics({
    appVersion: '1.0.8', platform: 'android', osVersion: '35.2', locale: 'en',
  })).toContain('os_version=unknown')
})


it.each(['\n','\r','\r\n','\u2028','\u2029'])('rejects a terminal line separator in every version field (%j)', suffix => {
  for (const platform of ['ios', 'android']) {
    expect(formatNativeSupportDiagnostics({
      appVersion: '1.0.8' + suffix, buildVersion: '27' + suffix,
      platform, osVersion: '35' + suffix, locale: 'en' + suffix,
    })).toBe(`app_version=unknown\nbuild_version=unknown\nplatform=${platform}\nos_version=unknown\nlocale=unknown`)
  }
})

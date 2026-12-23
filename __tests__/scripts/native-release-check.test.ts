/** @jest-environment node */
const { selectTests, assertRequiredTests, assertRequiredExecution } = require('../../scripts/native-release-check')

const fs = require('node:fs')
const path = require('node:path')
const activityRelaunch = path.join('navigation', 'ExpoActivityRelaunchRouter.test.tsx')

const shared = [
  'config/native-compat-governance.test.ts',
  'components/travel/UpsertTravel.createEditFlow.test.tsx',
  'components/MapPage/Map/nativeTileBridge.network.test.ts',
  'services/pdf-export/bookGolden.native.test.ts',
  'i18n/localeFormatting.test.ts',
]
const android = [
  activityRelaunch,
  'config/android-config.test.ts',
  'config/android-native-compat-governance.test.ts',
  'components/UpsertTravel.androidBackgroundSave.native.test.tsx',
]
const ios = ['config/ios-release-config.test.ts', 'components/auth/AppleSignInButton.native.test.tsx']
const outside = [
  'services/pdf-export/bookRendererWorker.test.ts',
  'components/Map.web.test.tsx',
  'scripts/metro-cache-inputs.test.ts',
  'i18n/ssrRequestLocale.test.ts',
  'i18n/webBootCatalogSubset.test.ts',
]
const files = [...shared, ...android, ...ios, ...outside]

it.each([['android', android], ['ios', ios]])('selects shared native and %s suites', (platform, target) => {
  expect(selectTests(files, platform)).toEqual([...shared, ...target].sort())
})


it('requires the real Activity relaunch regression in Android release selection only', () => {
  const actual = fs.readdirSync(path.resolve(__dirname, '..'), { recursive: true })
  const androidTests = selectTests(actual, 'android')
  const iosTests = selectTests(actual, 'ios')
  expect(androidTests.filter(file => file === activityRelaunch)).toHaveLength(1)
  expect(iosTests).not.toContain(activityRelaunch)
  expect(() => assertRequiredTests(androidTests, 'android')).not.toThrow()
  expect(() => assertRequiredTests(androidTests.filter(file => file !== activityRelaunch), 'android'))
    .toThrow('Missing required android release regression')
  expect(() => assertRequiredTests(iosTests, 'ios')).not.toThrow()
})


it('fails Android release if the required regression was not executed, skipped, or absent on disk', () => {
  const testDir = path.resolve(__dirname, '..')
  const expected = path.resolve(testDir, activityRelaunch)
  const suite = { name: expected, status: 'passed', assertionResults: [{ status: 'passed' }, { status: 'passed' }] }
  expect(() => assertRequiredTests([activityRelaunch], 'android', path.join(testDir, '__missing__')))
    .toThrow('Missing required android release regression')
  expect(() => assertRequiredExecution({ testResults: [suite] }, 'android', testDir)).not.toThrow()
  expect(() => assertRequiredExecution({ testResults: [] }, 'android', testDir)).toThrow('did not execute')
  expect(() => assertRequiredExecution({ testResults: [{ ...suite, assertionResults: [{ status: 'pending' }] }] }, 'android', testDir))
    .toThrow('did not execute')
  expect(() => assertRequiredExecution({ testResults: [{ ...suite, status: 'failed' }] }, 'android', testDir))
    .toThrow('did not execute')
  expect(() => assertRequiredExecution({ testResults: [] }, 'ios', testDir)).not.toThrow()
})

#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { spawnSync } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const PLATFORM_CHECKS = {
  android: ['android:release:doctor'],
  ios: ['ios:release:guard', 'ios:store:guard'],
}
const SHARED_CONTRACTS = new Set([
  'AuthContext', 'authNavigation', 'externalLinks', 'FavoriteButton', 'notifications',
  'security', 'UpsertTravel.createEditFlow',
])
// Critical platform regressions whose names do not match the discovery markers.
// A missing/renamed required test must fail the release check, not silently vanish.
const REQUIRED_PLATFORM_TESTS = {
  android: [path.join('navigation', 'ExpoActivityRelaunchRouter.test.tsx')],
  ios: [],
}
const PLATFORM_MARKERS = {
  android: /Android|(?:^|[.-])android(?=[.\-A-Z]|$)/,
  ios: /iOS|IOS|Ios|AppleSignIn|(?:^|[.-])ios(?=[.\-A-Z]|$)/,
}

function selectTests(files, platform) {
  const otherPlatform = platform === 'android' ? 'ios' : 'android'
  return files.filter(file => {
    if (REQUIRED_PLATFORM_TESTS[platform].includes(file)) return true
    const name = path.basename(file).replace(/\.test\.tsx?$/, '')
    if (name === path.basename(file) || /(?:^|[.-])web(?:[.-]|$)/.test(name)) return false
    if (PLATFORM_MARKERS[platform].test(name)) return true
    if (PLATFORM_MARKERS[otherPlatform].test(name)) return false
    const sharedLocale = file.split(path.sep)[0] === 'i18n' &&
      !/^(?:web|ssg|ssr)|Seo/.test(name)
    return /Native|(?:^|[.-])native(?=[.\-A-Z]|$)/.test(name) || sharedLocale || SHARED_CONTRACTS.has(name)
  }).sort()
}

function assertRequiredTests(tests, platform, testDir = path.join(ROOT, '__tests__')) {
  const missing = REQUIRED_PLATFORM_TESTS[platform].filter(file => {
    if (!tests.includes(file)) return true
    try { return !fs.lstatSync(path.join(testDir, file)).isFile() } catch { return true }
  })
  if (missing.length) {
    throw new Error(`Missing required ${platform} release regression: ${missing.join(', ')}`)
  }
}

function assertRequiredExecution(report, platform, testDir = path.join(ROOT, '__tests__')) {
  for (const file of REQUIRED_PLATFORM_TESTS[platform]) {
    const expected = path.resolve(testDir, file)
    const matches = (report?.testResults ?? []).filter(result => path.resolve(result.name) === expected)
    const suite = matches[0]
    if (matches.length !== 1 || suite.status !== 'passed' || !suite.assertionResults?.length ||
        suite.assertionResults.some(assertion => assertion.status !== 'passed')) {
      throw new Error(`Required ${platform} release regression did not execute and pass all tests: ${file}`)
    }
  }
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${path.basename(command)} exited with ${result.status ?? result.signal}`)
  }
}

function main([platform, option, ...extra]) {
  if (!Object.hasOwn(PLATFORM_CHECKS, platform) || (option && option !== '--list') || extra.length) {
    throw new Error('Usage: native-release-check.js <android|ios> [--list]')
  }
  const testDir = path.join(ROOT, '__tests__')
  const selected = selectTests(fs.readdirSync(testDir, { recursive: true }), platform)
  assertRequiredTests(selected, platform)
  const tests = selected.map(file => path.join('__tests__', file))
  if (tests.length === 0) throw new Error(`No tests selected for ${platform}`)
  if (option === '--list') {
    console.log(tests.join('\n'))
    return
  }

  const packageManager = process.env.npm_execpath
  if (!packageManager) throw new Error(`Run npm run ${platform}:release:check`)
  for (const script of [...PLATFORM_CHECKS[platform], 'typecheck', 'guard:external-links', 'audit:high']) {
    run(process.execPath, [packageManager, 'run', script])
  }
  run('bash', ['verify-security-fixes.sh'])
  console.log(`[native-release-check] ${platform}: running ${tests.length} Jest suites`)
  const jestArgs = [path.join(ROOT, 'node_modules/jest/bin/jest.js'), '--runInBand', '--runTestsByPath', ...tests]
  if (REQUIRED_PLATFORM_TESTS[platform].length) {
    const reportDir = fs.mkdtempSync(path.join(os.tmpdir(), `metravel-${platform}-release-check-`))
    const reportFile = path.join(reportDir, 'jest-results.json')
    try {
      run(process.execPath, [...jestArgs, '--json', '--outputFile', reportFile])
      assertRequiredExecution(JSON.parse(fs.readFileSync(reportFile, 'utf8')), platform, testDir)
    } finally {
      fs.rmSync(reportDir, { recursive: true, force: true })
    }
  } else {
    run(process.execPath, jestArgs)
  }
  console.log(`[native-release-check] ${platform}: PASS`)
}

if (require.main === module) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    console.error(`[native-release-check] ${error.message}`)
    process.exitCode = 1
  }
}

module.exports = { selectTests, assertRequiredTests, assertRequiredExecution }

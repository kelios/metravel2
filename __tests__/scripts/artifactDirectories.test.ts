import path from 'node:path'
import { replacePathSepForRegex } from 'jest-regex-util'

// A probe in the shared list must reach both real configs without editing either.
jest.mock('../../scripts/lib/artifactDirectories', () => {
  const actual = jest.requireActual('../../scripts/lib/artifactDirectories')
  return { ...actual, artifactDirectories: [...actual.artifactDirectories, '.artifact-probe'] }
})

const root = path.resolve(__dirname, '../..')
const metro = require('../../metro.config.js').resolver.blockList
const jestConfig = require('../../jest.config.js')
const metroIgnores = (file: string) => [metro].flat().some((pattern: RegExp) => pattern.test(file))
const jestKeys = ['modulePathIgnorePatterns', 'testPathIgnorePatterns', 'watchPathIgnorePatterns']
const jestIgnores = (key: string, file: string) => jestConfig[key].some((source: string) =>
  new RegExp(replacePathSepForRegex(source)).test(file),
)

describe('artifact directory discovery', () => {
  it.each(['.codex-temp', '.codex-debug', '.claude/worktrees', '.artifact-probe'])('prunes %s before reading its contents', (dir) => {
    for (const relative of [dir, `${dir}/clone/package.json`]) {
      expect(metroIgnores(path.resolve(root, relative))).toBe(true)
      expect(metroIgnores(relative)).toBe(true)
      for (const key of jestKeys) expect(jestIgnores(key, path.resolve(root, relative))).toBe(true)
    }
  })

  it('retains the Expo preset exclusions', () => {
    expect(metroIgnores('ios/Pods')).toBe(true)
    expect(metroIgnores(path.join(root, '__tests__/scripts/example.test.ts'))).toBe(true)
  })

  it('only prunes whole directories at the project root', () => {
    for (const relative of ['.codex-tempest/file.ts', 'xcodex-temp/file.ts', 'app/.codex-temp/file.ts']) {
      expect(metroIgnores(path.resolve(root, relative))).toBe(false)
      for (const key of jestKeys) expect(jestIgnores(key, path.resolve(root, relative))).toBe(false)
    }
  })

  it('keeps test helpers available to Jest and project agent files available to Metro', () => {
    const helper = path.join(root, 'e2e/helpers/navigation.ts')
    const agent = path.join(root, '.claude/hooks/review-gate.mjs')
    expect(metroIgnores(helper)).toBe(true)
    expect(metroIgnores(agent)).toBe(false)
    for (const key of jestKeys) {
      expect(jestIgnores(key, helper)).toBe(false)
      expect(jestIgnores(key, agent)).toBe(true)
    }
  })
})

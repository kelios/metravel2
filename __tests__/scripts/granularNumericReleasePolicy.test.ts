/** @jest-environment node */
import fs from 'node:fs'
import childProcess from 'node:child_process'
import { createHash } from 'node:crypto'

const { POLICY, REFERENCE, SCHEMA, fingerprintReleaseTree, readStableNumericPolicy, resolveNumericReplayMode } = require('../../scripts/lib/granularNumericReleasePolicy')

const root = '/synthetic-release'
const row = (name: string, char = 'a') => Buffer.from(`100644 blob ${char.repeat(40)}\t${name}\0`)
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

describe('reviewed stable numeric release policy', () => {
  const descriptor = Buffer.from('synthetic paired descriptor')
  const sources = Buffer.concat([row(REFERENCE), row('docs/release.md')])
  const trackedPolicy = row(POLICY)
  let tree = Buffer.concat([trackedPolicy, sources])
  let bytes = Buffer.from(JSON.stringify({
    schema: SCHEMA, task: 5353, mode: 'stable', release_tree_sha256: hash(sources), reference_sha256: hash(descriptor),
  }))
  let tracked = true
  let dirty = false
  let history = Buffer.alloc(0)
  let exists = true
  let ref = descriptor
  const env = process.env

  beforeEach(() => {
    tracked = exists = true
    dirty = false
    history = Buffer.alloc(0)
    ref = descriptor
    tree = Buffer.concat([trackedPolicy, sources])
    bytes = Buffer.from(JSON.stringify({
      schema: SCHEMA, task: 5353, mode: 'stable', release_tree_sha256: hash(sources), reference_sha256: hash(descriptor),
    }))
    process.env = { ...env, BUNDLE_BUDGET_RUN_ID: 'd'.repeat(32) }
    delete process.env.BUNDLE_PACKING_REPLAY_DRY
    delete process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY
    jest.spyOn(fs, 'realpathSync').mockImplementation((p: any) => p)
    jest.spyOn(fs, 'lstatSync').mockImplementation(((p: string) => {
      if (p.endsWith(POLICY) && !exists) throw Object.assign(new Error('missing'), { code: 'ENOENT' })
      return { isFile: () => true, size: p.endsWith(POLICY) ? bytes.length : ref.length }
    }) as any)
    jest.spyOn(fs, 'readFileSync').mockImplementation(((p: string) => p.endsWith(POLICY) ? bytes : ref) as any)
    jest.spyOn(childProcess, 'execFileSync').mockImplementation(((_cmd: string, args: string[]) => {
      if (args[0] === 'status') return Buffer.from(dirty ? ' M file' : '')
      if (args[0] === 'log') return history
      if (args[0] === 'show') return args[1].endsWith(POLICY) ? bytes : ref
      if (args[0] === 'ls-tree') return args.includes('--') ? (tracked ? trackedPolicy : Buffer.alloc(0)) : tree
      throw new Error('unexpected command')
    }) as any)
  })
  afterEach(() => { jest.restoreAllMocks(); process.env = env })

  it('keeps absent policy legacy and the explicit dry mode unchanged', () => {
    tracked = exists = false
    expect(readStableNumericPolicy(root)).toBeNull()
    expect(resolveNumericReplayMode(root)).toEqual({ mode: 'legacy' })
    process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY = '1'
    expect(resolveNumericReplayMode(root)).toEqual({ mode: 'dry' })
  })
  it('refuses deletion of an already committed release policy instead of reverting to legacy', () => {
    tracked = exists = false
    history = Buffer.from('a'.repeat(40) + '\n')
    expect(() => readStableNumericPolicy(root)).toThrow('Unverified')
  })
  it('requires an exact committed policy and full source tree', () => {
    expect(fingerprintReleaseTree(root)).toBe(hash(sources))
    expect(resolveNumericReplayMode(root)).toMatchObject({ mode: 'stable', policy: { sha256: hash(bytes) } })
    tree = Buffer.concat([tree, row('even-unrelated-document.md')])
    expect(() => readStableNumericPolicy(root)).toThrow('Unverified')
  })
  it('rejects untracked substitute, removed tracked policy, dirty source and changed descriptor', () => {
    tracked = false
    expect(() => readStableNumericPolicy(root)).toThrow('Unverified')
    tracked = true; exists = false
    expect(() => readStableNumericPolicy(root)).toThrow('Unverified')
    exists = true; dirty = true
    expect(() => readStableNumericPolicy(root)).toThrow('Unverified')
    dirty = false; ref = Buffer.from('different reference')
    expect(() => readStableNumericPolicy(root)).toThrow('Unverified')
  })
  it('does not permit a dry environment switch to override the committed release mode', () => {
    process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY = '1'
    expect(() => resolveNumericReplayMode(root)).toThrow('Unverified')
  })
})

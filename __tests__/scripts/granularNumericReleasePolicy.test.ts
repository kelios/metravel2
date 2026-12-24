/** @jest-environment node */
import fs from 'node:fs'
import childProcess from 'node:child_process'
import { createHash } from 'node:crypto'

const { POLICY, REFERENCE, ASYNC_DESCRIPTOR_EXPERIMENT, readCommittedAsyncDescriptorExperiment, CLOSURE_EXPERIMENT, readCommittedClosureExperiment, validateCommittedPolicyAt, validateCommittedReleasePolicy, SCHEMA, fingerprintReleaseTree, readStableNumericPolicy, resolveNumericReplayMode } = require('../../scripts/lib/granularNumericReleasePolicy')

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
      if (args[0] === 'ls-tree') {
        if (!args.includes('--')) return tree
        if (args[args.length-1] === REFERENCE) return row(REFERENCE)
        if ([ASYNC_DESCRIPTOR_EXPERIMENT, CLOSURE_EXPERIMENT].includes(args[args.length-1])) return Buffer.alloc(0)
        return tracked ? trackedPolicy : Buffer.alloc(0)
      }
      throw new Error('unexpected command')
    }) as any)
  })
  afterEach(() => { jest.restoreAllMocks(); process.env = env })

  it('preflights only the resolved committed revision, not the dirty operator checkout', () => {
    const revision = 'f'.repeat(40)
    dirty = true
    expect(validateCommittedReleasePolicy(root, revision)).toMatchObject({ mode: 'stable' })
    expect(jest.mocked(childProcess.execFileSync).mock.calls.every(([, args]) =>
      !Array.isArray(args) || args[0] !== 'status')).toBe(true)
    tree = Buffer.concat([tree, row('even-unrelated-document.md')])
    expect(() => validateCommittedReleasePolicy(root, revision)).toThrow('Unverified stable numeric release policy')
    bytes = Buffer.from('not json')
    expect(() => validateCommittedReleasePolicy(root, revision)).toThrow('Unverified stable numeric release policy')
    expect(() => validateCommittedReleasePolicy(root, 'HEAD')).toThrow('Unverified stable numeric release policy')
    tracked = false
    expect(validateCommittedReleasePolicy(root, revision)).toBeNull()
    history = Buffer.from('a'.repeat(40))
    expect(() => validateCommittedReleasePolicy(root, revision)).toThrow('Unverified stable numeric release policy')
  })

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
  it('binds descriptor opt-in to the whole reviewed release tree and accepted numeric reference', () => {
    const release = 'f'.repeat(40)
    const binding = validateCommittedPolicyAt(root,release)
    const git = jest.mocked(childProcess.execFileSync)
    const original = git.getMockImplementation()!
    let experiment = Buffer.alloc(0)
    let experimentBytes = Buffer.from(JSON.stringify({
      schema:'reviewed-async-descriptor-experiment-v1',task:5380,mode:'stable-descriptor-slots',reference_sha256:hash(descriptor),
    }))
    git.mockImplementation(((cmd:string,args:string[]) => {
      if (args[0] === 'ls-tree' && args[args.length-1] === ASYNC_DESCRIPTOR_EXPERIMENT) return experiment
      if (args[0] === 'show' && args[1].endsWith(ASYNC_DESCRIPTOR_EXPERIMENT)) return experimentBytes
      return (original as any)(cmd,args)
    }) as any)
    expect(readCommittedAsyncDescriptorExperiment(root,release,binding)).toBe(false)
    experiment = row(ASYNC_DESCRIPTOR_EXPERIMENT)
    tree = Buffer.concat([tree,experiment])
    // Adding the tracked experiment to an otherwise valid policy invalidates its binding.
    expect(() => validateCommittedPolicyAt(root,release)).toThrow('Unverified')
    bytes = Buffer.from(JSON.stringify({
      schema: SCHEMA,task:5353,mode:'stable',release_tree_sha256:hash(Buffer.concat([sources,experiment])),reference_sha256:hash(descriptor),
    }))
    const optedIn = validateCommittedPolicyAt(root,release)
    expect(readCommittedAsyncDescriptorExperiment(root,release,optedIn)).toBe(true)
    experimentBytes = Buffer.from(JSON.stringify({schema:'reviewed-async-descriptor-experiment-v1',task:5380,mode:'stable-descriptor-slots',reference_sha256:'0'.repeat(64)}))
    expect(() => readCommittedAsyncDescriptorExperiment(root,release,optedIn)).toThrow('Unverified')
    experiment = Buffer.from(`120000 blob ${'a'.repeat(40)}\t${ASYNC_DESCRIPTOR_EXPERIMENT}\0`)
    expect(() => readCommittedAsyncDescriptorExperiment(root,release,optedIn)).toThrow('Unverified')
  })
  it('enables closure preservation only via exact tracked reference/tree binding; no ambient switch',()=>{
    const release='f'.repeat(40)
    const binding=validateCommittedPolicyAt(root,release)
    const git=jest.mocked(childProcess.execFileSync)
    const original=git.getMockImplementation()!
    let experiment=Buffer.alloc(0)
    const value={schema:'reviewed-closure-preservation-experiment-v1',task:5381,mode:'preserve-all-entry-closures',reference_sha256:hash(descriptor)}
    let experimentBytes=Buffer.from(JSON.stringify(value))
    git.mockImplementation(((cmd:string,args:string[])=>{
      if(args[0]==='ls-tree'&&args[args.length-1]===CLOSURE_EXPERIMENT)return experiment
      if(args[0]==='show'&&args[1].endsWith(CLOSURE_EXPERIMENT))return experimentBytes
      return (original as any)(cmd,args)
    }) as any)
    expect(readCommittedClosureExperiment(root,release,binding)).toBe(false)
    process.env.GRANULAR_CLOSURE_EXPERIMENT='1'
    expect(readCommittedClosureExperiment(root,release,binding)).toBe(false)
    experiment=row(CLOSURE_EXPERIMENT)
    tree=Buffer.concat([tree,experiment])
    expect(()=>validateCommittedPolicyAt(root,release)).toThrow('Unverified')
    bytes=Buffer.from(JSON.stringify({schema:SCHEMA,task:5353,mode:'stable',release_tree_sha256:hash(Buffer.concat([sources,experiment])),reference_sha256:hash(descriptor)}))
    const optedIn=validateCommittedPolicyAt(root,release)
    expect(readCommittedClosureExperiment(root,release,optedIn)).toBe(true)
    expect(validateCommittedReleasePolicy(root,release)).toMatchObject({mode:'stable'})
    experimentBytes=Buffer.from(JSON.stringify({...value,reference_sha256:'0'.repeat(64)}))
    expect(()=>readCommittedClosureExperiment(root,release,optedIn)).toThrow('Unverified')
    experiment=Buffer.from(`120000 blob ${'a'.repeat(40)}\t${CLOSURE_EXPERIMENT}\0`)
    expect(()=>readCommittedClosureExperiment(root,release,optedIn)).toThrow('Unverified')
  })
  it('does not permit a dry environment switch to override the committed release mode', () => {
    process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY = '1'
    expect(() => resolveNumericReplayMode(root)).toThrow('Unverified')
  })
})

/** @jest-environment node */
import fs from 'node:fs'
import childProcess from 'node:child_process'
import { createHash } from 'node:crypto'
import { runIsolatedGit } from './cli-test-utils'

const { POLICY, REFERENCE, ASSISTANT_RELEASE_MODE, FIRST_DISABLED_HISTORICAL_REFERENCE, readCommittedAssistantReleaseMode, assertAssistantBuildMode, assertAssistantCompilerActual, ASYNC_DESCRIPTOR_EXPERIMENT, readCommittedAsyncDescriptorExperiment, validateCommittedPolicyAt, validateCommittedReleasePolicy, SCHEMA, fingerprintReleaseTree, readStableNumericPolicy, resolveNumericReplayMode } = require('../../scripts/lib/granularNumericReleasePolicy')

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
      if (args[0] === 'log') return args[args.length-1] === ASSISTANT_RELEASE_MODE ? Buffer.alloc(0) : history
      if (args[0] === 'show') return args[1].endsWith(POLICY) ? bytes : ref
      if (args[0] === 'ls-tree') {
        if (!args.includes('--')) return tree
        if (args[args.length-1] === REFERENCE) return row(REFERENCE)
        if ([ASYNC_DESCRIPTOR_EXPERIMENT,ASSISTANT_RELEASE_MODE].includes(args[args.length-1])) return Buffer.alloc(0)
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
  it('does not permit a dry environment switch to override the committed release mode', () => {
    process.env.BUNDLE_NUMERIC_ID_REPLAY_DRY = '1'
    expect(() => resolveNumericReplayMode(root)).toThrow('Unverified')
  })
})

describe('early preflight delegates only the exact reviewed recovery segment', () => {
  const recovery = require('../../scripts/lib/reviewedNumericUnpublishedAssignments')
  const { validateCommittedReleasePreflight } = require('../../scripts/lib/granularNumericReleasePolicy')
  const current = 'f'.repeat(40)
  const prior = recovery.ACCEPTED
  const older = Buffer.from(JSON.stringify({fixture: true}))
  const descriptor = Buffer.from(JSON.stringify({
    schema: 'reviewed-stable-numeric-lineage-v2', release_sha: prior,
    previous_reference_sha256: hash(older),
    published_log_name: `prod-${prior.slice(0,9)}-20260101T000000Z.log`,
    variants: Object.fromEntries(['assistant-off','assistant-on'].map((variant,i) =>
      [variant,{source_sha: prior,archive: `${prior}-20260101T000000000Z-${1+i}`}]))
  }))
  const tree = Buffer.concat([row(POLICY),row(REFERENCE)])
  let history: string[]

  beforeEach(() => {
    history = [current,...recovery.SKIPPED,prior]
    jest.spyOn(fs,'realpathSync').mockImplementation((p: any) => p)
    jest.spyOn(fs,'lstatSync').mockImplementation((() => ({isFile: () => true})) as any)
    jest.spyOn(childProcess,'execFileSync').mockImplementation(((_cmd: string,args: string[]) => {
      if (args[0] === 'log') return args[args.length-1] === ASSISTANT_RELEASE_MODE ? Buffer.alloc(0) : Buffer.from(history.join('\n'))
      if (args[0] === 'ls-tree') {
        if (!args.includes('--')) return tree
        const name = args[args.length-1]
        return [POLICY,REFERENCE].includes(name) ? row(name) : Buffer.alloc(0)
      }
      if (args[0] === 'show') {
        const [rev,name] = args[1].split(':')
        const ref = rev === prior ? older : descriptor
        return name === REFERENCE ? ref : Buffer.from(JSON.stringify({
          schema: SCHEMA,task:5353,mode:'stable',
          release_tree_sha256: hash(row(REFERENCE)), reference_sha256:hash(ref),
        }))
      }
      throw new Error('unexpected command')
    }) as any)
  })
  afterEach(() => jest.restoreAllMocks())

  it('passes the identical bound revision, exact skipped history and canonical root to the reviewed verifier', () => {
    // The full verifier authenticates immutable history and registry bytes in
    // reviewedNumericUnpublishedAssignments.test.ts. This seam tests only
    // exact early preflight wiring; no synthetic registry is trusted.
    const verify = jest.spyOn(recovery,'verifyReviewedUnpublishedAssignments').mockReturnValue(undefined)
    expect(validateCommittedReleasePreflight(root,current)).toMatchObject({mode:'stable'})
    expect(verify).toHaveBeenCalledTimes(1)
    expect(verify).toHaveBeenCalledWith({
      root,canonicalRoot:root,history:recovery.SKIPPED,previousSha:prior,currentSha:current,
      currentBinding:expect.objectContaining({bound:true,referenceBytes:descriptor}),
    })
  })

  it('rejects a recovery proof failure before reaching archive checks', () => {
    const verify = jest.spyOn(recovery,'verifyReviewedUnpublishedAssignments').mockImplementation(() => { throw new Error('proof failed') })
    expect(() => validateCommittedReleasePreflight(root,current)).toThrow('LINEAGE_METADATA')
    expect(verify).toHaveBeenCalledTimes(1)
    expect(fs.lstatSync).not.toHaveBeenCalled()
  })

  it('does not grant unknown bound revisions the reviewed recovery exception', () => {
    const unknown = 'e'.repeat(40)
    history = [current,unknown,prior]
    const verify = jest.spyOn(recovery,'verifyReviewedUnpublishedAssignments')
    expect(() => validateCommittedReleasePreflight(root,current)).toThrow(`SKIPPED_BOUND ${unknown.slice(0,9)}`)
    expect(verify).not.toHaveBeenCalled()
  })

  it('rejects a contaminated exact segment using the real verifier, not the ordinary skip rule', () => {
    history = [current,'e'.repeat(40),...recovery.SKIPPED,prior]
    expect(() => validateCommittedReleasePreflight(root,current)).toThrow('LINEAGE_METADATA')
    expect(fs.lstatSync).not.toHaveBeenCalled()
  })
})

// Synthetic source-lock fixtures only: a declaration never authorizes an ON run.
describe('reviewed first assistant-disabled release mode', () => {
  const revision = 'c'.repeat(40)
  const historicalReferenceSourceSha='4830e7e240e4f717c4659c3f2fe68bfff6221867'
  const historical=runIsolatedGit(['show',`${historicalReferenceSourceSha}:config/granular-numeric-reference.json`],process.cwd())
  if (historical.status !== 0) throw new Error('First-disabled historical source unavailable')
  const referenceBytes=Buffer.from(historical.stdout,'utf8')
  // The exact historic C65 descriptor from the accepted 4830 commit remains the fixture. A different v2 is not accepted.
  if (hash(referenceBytes) !== FIRST_DISABLED_HISTORICAL_REFERENCE) throw new Error('First-disabled historical fixture changed; update only by reviewed successor protocol')
  const binding = {bound:true,referenceBytes}
  let tracked:Buffer
  let declaration:Buffer
  let past:Buffer
  let actualHead:string
  beforeEach(() => {
    actualHead=revision
    tracked = row(ASSISTANT_RELEASE_MODE)
    declaration = Buffer.from(JSON.stringify({schema:'reviewed-assistant-release-mode-v1',task:5353,mode:'disabled',reference_sha256:hash(referenceBytes)}))
    past = Buffer.alloc(0)
    jest.spyOn(childProcess,'execFileSync').mockImplementation(((_cmd:string,args:string[]) => {
      if (args[0] === 'rev-parse') return Buffer.from(actualHead+'\n')
      if (args[0] === 'ls-tree') return tracked
      if (args[0] === 'show') return declaration
      if (args[0] === 'log') return past
      throw new Error('unexpected command')
    }) as any)
  })
  afterEach(() => jest.restoreAllMocks())
  it('accepts explicit historical-reference-bound disabled with actual unset only', () => {
    expect(readCommittedAssistantReleaseMode(root,revision,binding)).toBe('disabled')
    expect(assertAssistantBuildMode(root,{source_sha:revision,flags:{EXPO_PUBLIC_AI_ASSISTANT:'<unset>'}},binding)).toBe('disabled')
    for (const value of ['1','0','false','',undefined])
      expect(() => assertAssistantBuildMode(root,{source_sha:revision,flags:{EXPO_PUBLIC_AI_ASSISTANT:value}},binding)).toThrow('Unverified')
  })
  it('rejects new mode, stale reference, unbound source and future unsupported descriptor', () => {
    expect(() => readCommittedAssistantReleaseMode(root,revision,{...binding,bound:false})).toThrow()
    expect(() => readCommittedAssistantReleaseMode(root,revision,{...binding,referenceBytes:Buffer.from('{}')})).toThrow()
    const otherV2=Buffer.from(JSON.stringify({schema:'reviewed-stable-numeric-lineage-v2',release_sha:'f'.repeat(40)}))
    declaration=Buffer.from(JSON.stringify({schema:'reviewed-assistant-release-mode-v1',task:5353,mode:'disabled',reference_sha256:hash(otherV2)}))
    expect(() => readCommittedAssistantReleaseMode(root,revision,{bound:true,referenceBytes:otherV2})).toThrow()
    declaration = Buffer.from(JSON.stringify({schema:'reviewed-assistant-release-mode-v1',task:5353,mode:'enabled',reference_sha256:hash(referenceBytes)}))
    expect(() => readCommittedAssistantReleaseMode(root,revision,binding)).toThrow()
    const future = Buffer.from(JSON.stringify({schema:'reviewed-stable-numeric-lineage-v3'}))
    declaration = Buffer.from(JSON.stringify({schema:'reviewed-assistant-release-mode-v1',task:5353,mode:'disabled',reference_sha256:hash(future)}))
    expect(() => readCommittedAssistantReleaseMode(root,revision,{bound:true,referenceBytes:future})).toThrow()
  })
  it('binds true compiler launch HEAD and both actual environments, even if captured context claims OFF', () => {
    const context={source_sha:revision,flags:{EXPO_PUBLIC_AI_ASSISTANT:'<unset>'}}
    expect(() => assertAssistantCompilerActual(root,context,{effective:{},childEnv:{}},'disabled')).not.toThrow()
    for (const resolved of [{effective:{EXPO_PUBLIC_AI_ASSISTANT:'1'},childEnv:{}},{effective:{},childEnv:{EXPO_PUBLIC_AI_ASSISTANT:''}}])
      expect(() => assertAssistantCompilerActual(root,context,resolved,'disabled')).toThrow('Unverified')
    actualHead='f'.repeat(40)
    expect(() => assertAssistantCompilerActual(root,context,{effective:{},childEnv:{}},'disabled')).toThrow('Unverified')
  })
  it('retains legacy paired only before enrollment; removal fails closed', () => {
    tracked = Buffer.alloc(0)
    expect(readCommittedAssistantReleaseMode(root,revision,binding)).toBe('legacy-paired')
    past = Buffer.from('d'.repeat(40))
    expect(() => readCommittedAssistantReleaseMode(root,revision,binding)).toThrow()
  })
})

/** @jest-environment node */
export {}
const { isDeepStrictEqual } = require('node:util')
const {
  PARENT_SHA, PARENT_TREE, PRIOR_SHA, PRIOR_TREE, HOLD_SHA256, verifyHeldDeployment, verifyHeldPhysicalRows,
} = require('../../scripts/lib/reviewedOffHeldDeployment')

const baseSha = '5a018a00a22368de5637029d6cb521212015ae38'
const baseTree = '4f44ad9b07e9a46d5fac3f1d203e2f4773fb7387'
const record = 'config/reviewed-numeric-dependency-transition.json'
const scope = 'config/granular-numeric-policy.json\n' + record
const transition = {
  schema: 'reviewed-numeric-dependency-transition-off-only-chain-v1',
  base_sha: baseSha, base_tree: baseTree, proof_base_sha: PRIOR_SHA, proof_base_tree: PRIOR_TREE,
  current_proof_sha256: '2243e322c23ef5571b13ab6310924532a4cde5358da5a8a2c02e8111e9f95f46',
}
const trees: Record<string,string> = { [baseSha]: baseTree, [PARENT_SHA]: PARENT_TREE, [PRIOR_SHA]: PRIOR_TREE }

function checkSource(changes: Record<string, string> = {}) {
  const commands: Record<string, string> = {
    ['diff --name-only --no-renames ' + PRIOR_SHA + ' ' + PARENT_SHA + ' --']: scope,
    ['show ' + PARENT_SHA + ':' + record]: JSON.stringify(transition),
  }
  for (const [sha, tree] of Object.entries(trees)) {
    commands['rev-parse ' + sha + '^{tree}'] = tree
    if (sha !== baseSha) commands['rev-list --parents -n1 ' + sha] = sha + ' ' + baseSha
  }
  const read = jest.fn(() => Buffer.from('{"status":"HOLD_ACTUAL_ORDINARY_DEPLOY_FAILED"}'))
  const git = (args:string[]) => changes[args.join(' ')] ?? commands[args.join(' ')]
  return { read, run: () => verifyHeldDeployment({ git, read }) }
}

describe('historical OFF deployment that stopped before publication', () => {
  it('pins the independent raw capture and refuses a status-only replacement', () => {
    const { read, run } = checkSource()
    expect(() => run()).toThrow('evidence digest')
    expect(read).toHaveBeenCalledWith(HOLD_SHA256)
    expect(HOLD_SHA256).toBe('abe354c00d429c495b4ede852c1e8c329f550916dd346f9382b27e376bee4dd9')
  })

  it.each([PARENT_SHA, PRIOR_SHA])('rejects a wrong parent, merge or replaced tree for %s', sha => {
    const parents = 'rev-list --parents -n1 ' + sha
    for (const line of [sha + ' ' + PARENT_TREE, sha + ' ' + baseSha + ' ' + PRIOR_SHA]) {
      const { read, run } = checkSource({ [parents]: line })
      expect(() => run()).toThrow('parent')
      expect(read).not.toHaveBeenCalled()
    }
    expect(checkSource({ ['rev-parse ' + sha + '^{tree}']: baseTree }).run).toThrow('tree')
  })

  it('requires both exact pins and no product change in the amend', () => {
    const diff = 'diff --name-only --no-renames ' + PRIOR_SHA + ' ' + PARENT_SHA + ' --'
    for (const changed of [record, scope + '\napp/index.tsx']) {
      expect(checkSource({ [diff]: changed }).run).toThrow('amend scope')
    }
    const show = 'show ' + PARENT_SHA + ':' + record
    for (const changed of [{ schema: 'new' }, { proof_base_sha: baseSha }, { current_proof_sha256: 'a'.repeat(64) }]) {
      expect(checkSource({ [show]: JSON.stringify({ ...transition, ...changed }) }).run).toThrow('historical transition')
    }
  })

  it('keeps earlier files intact and leaves new loose IDs for the separate current closure check', () => {
    const pack = Object.freeze({ path: 'pack/existing.pack', sha256: 'a'.repeat(64) })
    const extra = Object.freeze({ path: 'aa/' + 'a'.repeat(38), sha256: 'b'.repeat(64) })
    const current = new Map<string, unknown>([[pack.path, pack], [extra.path, extra]])
    const check = () => verifyHeldPhysicalRows([pack], [], current, isDeepStrictEqual)
    expect(check).not.toThrow()
    expect([...current.values()]).toEqual([pack, extra])
    current.set('pack/unknown.idx', extra)
    expect(check).toThrow('new pack')
    current.delete('pack/unknown.idx')
    current.set(pack.path, { ...pack, sha256: extra.sha256 })
    expect(check).toThrow('physical history')
    current.delete(pack.path)
    expect(check).toThrow('physical history')
  })

  it('rejects a duplicate physical row or a pack transition with an unobserved endpoint', () => {
    const pack = { path: 'pack/existing.pack', sha256: 'a'.repeat(64) }
    const current = new Map([[pack.path, pack]])
    const other = { ...pack, path: 'pack/other.pack' }
    const step = { before: other, after: other, causal_claim: false }
    expect(() => verifyHeldPhysicalRows([pack, pack], [], current, isDeepStrictEqual)).toThrow('physical history')
    expect(() => verifyHeldPhysicalRows([pack], [step], current, isDeepStrictEqual)).toThrow('pack history')
  })
})

describe('local-only interrupted recovery', () => {
  const held = require('../../scripts/lib/reviewedOffHeldDeployment')
  const routes = require('../../scripts/lib/reviewedNumericOffOnlyCurrentTransition693161')
  const oid = 'a3f3b80904747761eeeff8b6dc0a04e74237cae6'
  const path = oid.slice(0, 2) + '/' + oid.slice(2)
  const before = { path, sha256: 'a'.repeat(64), metadata: { ino: 1, mtime_ms: 10, ctime_ms: 11 } }
  const after = { ...before, metadata: { ino: 1, mtime_ms: 20, ctime_ms: 21 } }
  const change = { before, after, oid, causal_claim: false }
  const prior = new Map([[path, before]])
  it('matches both observed endpoints and rejects even a subsequent timestamp change', () => {
    const current = new Map([[path, after]])
    expect(() => held.checkLocalChange(change, prior, current)).not.toThrow()
    expect(() => held.checkLocalChange(change, current, current)).toThrow()
    expect(() => held.checkLocalChange(change, prior, prior)).toThrow()
    for (const patch of [{ ino: 3 }, { mtime_ms: 23 }, { ctime_ms: 22 }]) {
      const row = { ...after, metadata: { ...after.metadata, ...patch } }
      expect(() => held.checkLocalChange(change, prior, new Map([[path, row]]))).toThrow()
    }
    expect(routes.recovery.immutableKnownPackFreshnessMatches(before, after)).toBe(false)
    expect(() => held.checkLocalChange({ ...change, causal_claim: true }, prior, current)).toThrow()
    expect(() => held.beforeLocalAttempt(() => Buffer.from('{}'))).toThrow()
  })

  it('never promotes this earlier source to the current proof or candidate', () => {
    const current = { ...require('../../config/reviewed-numeric-dependency-transition.json'),
      proof_base_sha: held.LOCAL_SHA, proof_base_tree: 'a'.repeat(40), current_proof_sha256: 'a'.repeat(64) }
    expect(() => routes.recovery.validateOffOnlyTransitionRecordShape(current)).toThrow()
    expect(() => routes.recovery.validateCurrentNativePhaseShape({}, '', held.LOCAL_SHA)).toThrow()
  })
})

describe('local OFF retries above the held 09d67 transport', () => {
  const api = require('../../scripts/lib/reviewedOffHeldDeployment')
  const s = api.RETRY_PRIOR_SHA
  const x = api.RETRY_FINAL_SHA
  const prior = 'a'.repeat(40)
  const current = 'b'.repeat(40)
  const sha = (bytes: Buffer) => require('node:crypto').createHash('sha256').update(bytes).digest('hex')
  const absent = (id: string) => ({
    sha: id, receipt_exists:false, receipt_lexists:false, release_exists:false, release_lexists:false,
  })
  const registry = (head: string, ids: string[]) => ({
    schema:'reviewed-local-off-retry-v1', head_sha256:head, absent:ids.map(absent),
  })
  function attempt(sequence: number, prev: string, final: string) {
    return Buffer.from(JSON.stringify({
      schema:'reviewed-local-off-hold-v1', sequence, previous_sha256:prev,
      prior_sha:prior, final_sha:final, parent_sha:PARENT_SHA, status:'HOLD_LOCAL_ONLY', release_authorized:false,
    }))
  }
  it('rejects both original heads as new candidates or evidence', () => {
    const { recovery } = require('../../scripts/lib/reviewedNumericOffOnlyCurrentTransition693161')
    for (const id of [s, x]) {
      const current = { ...require('../../config/reviewed-numeric-dependency-transition.json'),
        proof_base_sha:id, proof_base_tree:prior, current_proof_sha256:'a'.repeat(64) }
      expect(() => recovery.validateOffOnlyTransitionRecordShape(current)).toThrow()
      expect(() => recovery.validateCurrentNativePhaseShape({}, '', id)).toThrow()
    }
  })

  it('binds the two original heads and a continuous sequence of local cancellations', () => {
    const start = api.RETRY_ROOT
    const a = '1'.repeat(40), b = '2'.repeat(40)
    const first = attempt(1,start,a)
    const next = attempt(2,sha(first),b)
    const store = new Map([[sha(first),first],[sha(next),next]])
    const check = (v: ReturnType<typeof registry>) => api.retryPrefix(v,prior,current,(d:string) => store.get(d))
    expect(check(registry(start,[s,x])).binding).toBe([start,s,x].join('|'))
    const expected = registry(sha(next),[s,x,a,b])
    expect(check(expected).binding).toBe([sha(next),s,x,a,b].join('|'))
    for (const ids of [[x,s,a,b],[s,x,a],[s,x,b,a],[s,x,a,a],[s,x,a,current]]) {
      expect(() => check(registry(sha(next),ids))).toThrow()
    }
    for (const bad of [attempt(1,sha(first),b),attempt(2,start,b),attempt(2,sha(first),a)]) {
      store.set(sha(bad),bad)
      expect(() => check(registry(sha(bad),[s,x,a,b]))).toThrow()
    }
    const altered = registry(sha(next),[s,x,a,b])
    altered.absent[2].receipt_lexists = true
    expect(() => check(altered)).toThrow()
    store.set(sha(first),next)
    expect(() => check(expected)).toThrow()
  })

  it('requires all additions, allowing the same prior to contribute zero on a second attempt', () => {
    const before = new Set([s])
    const git = (args:string[]) => args[3] === prior ? [s,prior].join('\n') : [s,current].join('\n')
    expect(api.retryDelta(git,before,prior,[prior])).toEqual([prior])
    expect(api.retryDelta(git,before,prior,[])).toEqual([])
    expect(() => api.retryDelta(git,before,current,[current,x])).toThrow()
    expect(() => api.retryDelta(git,before,current,[])).toThrow()
    expect(api.retryDelta(git,before,current,[current])).toEqual([current])
  })
})

it('accounts for pre-launch and post-exit holds without accepting either as success', () => {
  const { verifyRetryStop } = require('../../scripts/lib/reviewedOffHeldDeployment')
  const event = {final_sha:'f'.repeat(40),final_tree:'a'.repeat(40)}
  const start = '2027-01-01T10:00:00Z'
  const test = (code:number|null, log:string, extra:Record<string,unknown> = {}) => {
    const dry = {
      schema:'reviewed-local-off-dry-v1', status:'HOLD_LOCAL_ONLY', source:event.final_sha,
      tree:event.final_tree, pid:25, code, started_at:start, finished_at:start, expires_at:start,
      host_samples:[], error:'supervision stopped', release_authorized:false,
      log_sha256:require('node:crypto').createHash('sha256').update(log).digest('hex'), ...extra,
    }
    verifyRetryStop(dry,event,(_id:string,_max:number,allowEmpty:boolean) => {
      if (!log && !allowEmpty) throw new Error('Empty raw evidence')
      return Buffer.from(log)
    })
  }
  test(null,'')
  for (const code of [0,143,-15]) test(code,'log',{host_samples:[[start,54,1]]})
  expect(() => test(null,'log')).toThrow()
  expect(() => test(0,'')).toThrow()
  for (const extra of [{error:null},{error:' '},{status:'PASS_DRY_ONLY'},{release_authorized:true},
    {host_samples:[[start,101,1]]},{code:false},{log_sha256:'0'.repeat(64)}]) {
    expect(() => test(0,'log',extra)).toThrow()
  }
})

/** @jest-environment node */
export {}
const { createHash } = require('node:crypto')
const history = require('../../scripts/lib/reviewedNumericOffHistory')
const { verifyRoots, verifyStop } = require('../../scripts/lib/reviewedOffDryHold')

const PRIOR_SHA = '1331488d3e8c981467ad2aa3a817229607f15efe'
const FINAL_SHA = 'a143dcef27d0958a01b2d1319430c782107fb610'
const pin = history.roster[1]
const paths = Array.from({ length: 261 }, (_, i) => String(i).padStart(3, '0'))
const pins = ['config/granular-numeric-policy.json', 'config/reviewed-numeric-dependency-transition.json']
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const ids = paths.concat(Array.from({ length: 13 }, (_, i) => 'extra' + i)).map(s => hash(s).slice(0, 40))
const first = [...ids.slice(0, 270), PRIOR_SHA].sort()
const second = [...ids.slice(4), FINAL_SHA].sort()
const roots = {
  prior_tree: ids[0], source_tree: ids[1], paths, bridge_paths: pins,
  scope_sha256: hash(JSON.stringify(paths)), scope_nul: hash(paths.join('\0')),
  cumulative_scope_nul_sha256: hash(paths.join('\0')), prior_added_ids: first,
  final_added_ids: [...ids.slice(270), FINAL_SHA].sort(), actual_added_ids: [...ids, PRIOR_SHA, FINAL_SHA].sort(),
}
function git(args: string[]) {
  if (args[0] === 'rev-list') return args[3] + ' ' + pin.sourceSha
  if (args[0] === 'rev-parse') return args[1].startsWith(PRIOR_SHA) ? roots.prior_tree : roots.source_tree
  if (args[0] === 'diff') return (args[3] === PRIOR_SHA ? pins : paths).join('\n')
  throw new Error('unexpected command')
}
const context = {
  currentSha: '1'.repeat(40), priorSha: '2'.repeat(40), roster: history.roster, pin, git,
  reachable: (sha: string) => sha === PRIOR_SHA ? first : second,
}

describe('local dry HOLD after 4034fa5cc', () => {
  it('requires the sealed raw record at its exact chronological slot', () => {
    const read = jest.fn(() => Buffer.from('{}'))
    expect(() => history.heldAfterFirst(pin, {}, read, null, null, context)).toThrow('raw digest')
    expect(read).toHaveBeenCalledWith('a11ceca206db40bd53c3d06a9061c2f4194d6aee46702b9096b1cbc6d8d95a16')
    expect(history.heldAfterFirst({sourceSha: context.currentSha}, {}, read)).toEqual([])
    expect(read).toHaveBeenCalledTimes(1)
  })
  it('derives only the 271 prior and five additional final objects', () => {
    expect(() => verifyRoots(context, roots)).not.toThrow()
    expect(() => verifyRoots({...context, reachable: () => first}, roots)).toThrow('reachability')
    const omitCommon = (sha: string) => sha === PRIOR_SHA ? first : second.filter(id => id !== ids[4])
    expect(() => verifyRoots({...context, reachable: omitCommon}, roots)).toThrow('reachability')
    const duplicate = (sha: string) => sha === PRIOR_SHA ? [...first, first[0]] : second
    expect(() => verifyRoots({...context, reachable: duplicate}, roots)).toThrow('reachability')
    expect(() => verifyRoots(context, {...roots, actual_added_ids: second})).toThrow('reachability')
    expect(() => verifyRoots(context, {...roots, paths: paths.slice(1)})).toThrow('scope')
    for (const [command, index, error] of [['rev-list', 0, 'parent'], ['rev-parse', 0, 'tree'],
      ['diff', 0, 'scope diff'], [PRIOR_SHA, 3, 'pin-only amend']] as const) {
      const wrong = (args: string[]) => args[index] === command && (index === 0 || args[0] === 'diff') ? 'wrong' : git(args)
      expect(() => verifyRoots({...context, git: wrong}, roots)).toThrow(error)
    }
  })
  it.each([PRIOR_SHA, FINAL_SHA])('rejects reuse of %s as current or accepted source', (sha) => {
    for (const field of ['currentSha', 'priorSha']) {
      expect(() => verifyRoots({...context, [field]: sha}, roots)).toThrow('local commit reused')
    }
    for (const field of ['sourceSha', 'priorSha']) {
      const roster = [...history.roster, {...pin, [field]: sha}]
      expect(() => verifyRoots({...context, roster}, roots)).toThrow('local commit reused')
    }
  })
  it('accepts only the observed local stop and exact reserve crossing', () => {
    const time = (ms: number) => new Date(Date.UTC(2027, 0, 1, 1) - ms).toISOString()
    const held = {
      fresh_window: { reviewed_at: time(3600000), expires_at: time(0) },
      observed_start_at: time(1800000), remote_observed_before: time(1798000),
      remote_observed_after: time(1797000), observed_end_at: time(1796000),
      source_tree: roots.source_tree, dry_log_sha256: hash('dry'),
    }
    const host_samples = Array.from({length: 246}, (_, i) => [time(2037500 + (245 - i) * 4000), 55, 15 * 1024 ** 3])
    const terminal = {
      schema: 'reviewed-local-off-dry-v1', status: 'HOLD_LOCAL_ONLY', source: FINAL_SHA,
      tree: held.source_tree, code: 143, error: 'RuntimeError: HOLD insufficient observation time for native: 2037s',
      expires_at: time(0), log_sha256: held.dry_log_sha256, release_authorized: false,
      started_at: time(3020000), finished_at: time(2037000), host_samples,
    }
    const run = (patch: object) =>
      verifyStop(held, {...terminal, ...patch}, Buffer.from('DEPLOY=0 a143dcef2 Terminated: 15'), time(3300000))
    expect(() => run({})).not.toThrow()
    for (const patch of [{code: 0}, {release_authorized: true}, {source: PRIOR_SHA}, {error: null}]) {
      expect(() => run(patch)).toThrow('dry stop')
    }
    expect(() => run({started_at: time(3400000)})).toThrow('timeline')
    for (const [i, field, value] of [[244, 0, time(2040000)], [245, 0, time(2039000)], [1, 1, 54], [2, 2, 0]] as const) {
      const samples = host_samples.map(row => [...row])
      samples[i][field] = value
      expect(() => run({host_samples: samples})).toThrow('time reserve')
    }
  })
})

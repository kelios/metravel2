/** @jest-environment node */
export {}
const history = require('../../scripts/lib/reviewedNumericOffHistory')
const routes = require('../../scripts/lib/reviewedNumericOffOnlyCurrentTransition693161')
const legacy = require('../../scripts/lib/reviewedNumericAcceptedOffAnchor693161')
const lineage = require('../../scripts/lib/granularNumericLineage')
const continuity = require('../../scripts/lib/reviewedNumericDependencyContinuity5519')
const descriptor = require('../../config/granular-numeric-reference.json')
const transition = require('../../config/reviewed-numeric-dependency-transition.json')
const { createHash } = require('node:crypto')
const digest = (x: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(x, null, 2) + '\n')
    .digest('hex')

describe('reviewed direct OFF publications', () => {
  it('pins the exact current descriptor and dispatches the matching transition', () => {
    expect(lineage.offOnlyDescriptorShape(descriptor)).toBe(true)
    expect(history.hasReference(digest(descriptor))).toBe(true)
    expect(history.roster.at(-1).sourceSha).toBe(descriptor.release_sha)
    expect(
      continuity.isCurrentOffOnlyHistoricalPerformanceSchema(transition.schema),
    ).toBe(true)
    const hold = transition.current_proof_sha256 === null
    const recovery = transition.schema === history.RECOVERY_SCHEMA
    const current = recovery ? routes.recovery : routes.chain
    const other = recovery ? routes.chain : routes.recovery
    expect(current.validateOffOnlyTransitionRecordShape(transition, hold)).toBe(
      true,
    )
    for (const wrong of [other, routes]) {
      expect(() =>
        wrong.validateOffOnlyTransitionRecordShape(transition, hold),
      ).toThrow()
    }
    for (const patch of [
      { base_sha: legacy.ANCHOR_SHA },
      { schema: routes.SCHEMA },
      { schema: other.SCHEMA },
      { reference_sha256: legacy.REFERENCE_SHA256 },
    ]) {
      expect(() =>
        current.validateOffOnlyTransitionRecordShape(
          { ...transition, ...patch },
          transition.current_proof_sha256 === null,
        ),
      ).toThrow()
    }
    expect(() =>
      lineage.offOnlyDescriptorShape({
        ...descriptor,
        release_sha: legacy.ANCHOR_SHA,
      }),
    ).toThrow()
  })
  it('keeps publication history separate from live authorization', () => {
    const forged = Object.freeze({
      sourceSha: descriptor.release_sha,
      historyOnly: true,
    })
    expect(() => history.observedMarkerForAcceptedAnchor(forged)).toThrow()
    for (const route of [routes.chain, routes.recovery]) {
      expect(() =>
        route.assertVerifiedCurrentOffOnlyDependencyContext(forged),
      ).toThrow()
      expect(() =>
        route.assertVerifiedUnpublishedTransportParents(forged),
      ).toThrow()
    }
    expect(() =>
      history.steps('/unused', transition.base_sha, {}, forged),
    ).toThrow()
  })
  it('checks a second generation without allowing test descriptors into the release list', () => {
    const first = history.roster[0]
    const source = 'a'.repeat(40)
    const { runIsolatedGit } = require('./cli-test-utils')
    const original =
      history.roster.length === 1
        ? descriptor
        : JSON.parse(
            runIsolatedGit(
              [
                'show',
                history.roster[1].sourceSha +
                  ':config/granular-numeric-reference.json',
              ],
              process.cwd(),
            ).stdout,
          )
    const next = {
      ...original,
      release_sha: source,
      previous_reference_sha256: first.reference,
      published_log_name: 'prod-aaaaaaaaa-20270101T102400Z.log',
      assistant_off: {
        ...original.assistant_off,
        source_sha: source,
        archive: source + '-20270101T102400000Z-456',
      },
    }
    const pin = {
      ...first,
      sourceSha: source,
      tree: 'b'.repeat(40),
      priorSha: 'c'.repeat(40),
      publication: 'd'.repeat(32),
      reference: digest(next),
    }
    expect(history.checkLinks([first, pin], [original, next])).toBe(true)
    expect(history.hasReference(pin.reference)).toBe(false)
    expect(() => lineage.offOnlyDescriptorShape(next)).toThrow()
    for (const change of [
      { previous_reference_sha256: legacy.REFERENCE_SHA256 },
      { assistant_off: { ...next.assistant_off, archive: '../escape' } },
      { assistant_off: { ...next.assistant_off, source_sha: first.sourceSha } },
      {
        dormant_historical_on: {
          ...next.dormant_historical_on,
          source_sha: source,
        },
      },
      { published_log_name: 'prod-aaaaaaaaa/other.log' },
      { assistant_on: next.assistant_off },
    ]) {
      const bad = { ...next, ...change }
      expect(() =>
        history.checkLinks(
          [first, { ...pin, reference: digest(bad) }],
          [original, bad],
        ),
      ).toThrow()
    }
    expect(() => history.checkLinks([pin], [next])).toThrow()
    expect(() =>
      history.checkLinks([first, first], [original, original]),
    ).toThrow()
    expect(() => history.checkLinks([first, pin], [original])).toThrow()
  })
})

describe('single unpublished OFF deployment', () => {
  const held = require('../../scripts/lib/reviewedOffHeldDeployment')
  const first = history.roster[0]
  const accepted = first.sourceSha
  const transport = held.PARENT_SHA
  const prior = held.PRIOR_SHA
  const base = legacy.ANCHOR_SHA
  const current = 'a'.repeat(40)
  const published = {
    ...first,
    sourceSha: 'b'.repeat(40),
    priorSha: 'c'.repeat(40),
    reference: 'd'.repeat(64),
    publication: 'e'.repeat(32),
  }
  it('selects only the exact committed schema before requiring the live brand', () => {
    jest.isolateModules(() => {
      const cp = require('node:child_process')
      const git = jest.spyOn(cp, 'execFileSync')
      try {
        const archive = require('../../scripts/lib/reviewedNumericOffHistory')
        const profiles = require('../../scripts/lib/reviewedNumericOffOnlyCurrentTransition693161')
        for (const profile of [profiles.chain, profiles.recovery]) {
          git.mockReturnValue(
            Buffer.from(JSON.stringify({ schema: profile.SCHEMA })),
          )
          expect(archive.currentVerifier('/fixture', current)).toBe(profile)
          expect(git).toHaveBeenLastCalledWith(
            'git',
            [
              'show',
              current + ':config/reviewed-numeric-dependency-transition.json',
            ],
            expect.objectContaining({ cwd: '/fixture' }),
          )
          expect(() =>
            archive.steps(
              '/fixture',
              current,
              {},
              { sourceSha: current, unpublishedTransportParents: [] },
            ),
          ).toThrow()
        }
        git.mockReturnValue(Buffer.from(JSON.stringify({ schema: 'unknown' })))
        expect(() => archive.currentVerifier('/fixture', current)).toThrow()
      } finally {
        git.mockRestore()
      }
    })
  })
  it('accepts a direct publication or the exact recovery, never a generic gap', () => {
    const direct = [current, accepted, base]
    const recovery = [current, transport, accepted, base]
    const check = (prefix: string[], recovering: boolean) =>
      history.checkPolicyPrefix(prefix, current, [first], recovering, false)
    expect(check(direct, false)).toBe(true)
    expect(check(recovery, true)).toBe(true)
    expect(() => check(recovery, false)).toThrow()
    for (const invalid of [
      direct,
      [current, prior, accepted, base],
      [current, transport, prior, accepted, base],
      [current, transport, transport, accepted, base],
      [current, transport, accepted, prior, base],
      [current, transport, base],
    ])
      expect(() => check(invalid, true)).toThrow()
  })
  it('derives historical replay only from the committed second roster entry', () => {
    jest.isolateModules(() => {
      const file = '../../config/reviewed-off-history.json'
      jest.doMock(file, () => [first, published])
      const git = jest.spyOn(require('node:child_process'), 'execFileSync')
      try {
        const archive = require('../../scripts/lib/reviewedNumericOffHistory')
        const committed = (schema: string) =>
          Buffer.from(JSON.stringify({ schema }))
        git.mockReturnValue(committed(history.SCHEMA))
        expect(archive.replaysRecovery('/fixture')).toBe(false)
        git.mockReturnValue(committed(history.RECOVERY_SCHEMA))
        expect(archive.replaysRecovery('/fixture')).toBe(true)
        expect(git).toHaveBeenLastCalledWith(
          'git',
          [
            'show',
            published.sourceSha +
              ':config/reviewed-numeric-dependency-transition.json',
          ],
          expect.objectContaining({ cwd: '/fixture' }),
        )
      } finally {
        git.mockRestore()
        jest.dontMock(file)
      }
    })
  })
  it('replays the archived recovery only at its pinned edge', () => {
    const entries = [first, published]
    const path = [current, published.sourceSha, transport, accepted, base]
    const check = (prefix: string[], recovery: boolean, replay: boolean) =>
      history.checkPolicyPrefix(prefix, current, entries, recovery, replay)
    expect(check(path, false, true)).toBe(true)
    expect(() => check(path, false, false)).toThrow()
    expect(() => check(path, true, false)).toThrow()
    expect(() => check(path, true, true)).toThrow()
    expect(() =>
      check(
        [current, transport, published.sourceSha, accepted, base],
        false,
        true,
      ),
    ).toThrow()
    for (const sha of [transport, prior]) {
      for (const key of ['sourceSha', 'priorSha']) {
        const bad = { ...published, [key]: sha }
        expect(() =>
          history.checkPolicyPrefix(
            [current, bad.sourceSha, transport, accepted, base],
            current,
            [first, bad],
            false,
            true,
          ),
        ).toThrow()
      }
    }
  })
})

describe('failed normal commit physical history', () => {
  const oid = '1'.repeat(40)
  const row = {
    path: '11/' + '1'.repeat(38),
    metadata: { ino: 1 },
    sha256: '2'.repeat(64),
  }
  const held = { ...row, type: 'tree', oid }
  const physical = new Map([[row.path, row]])
  it('requires exact membership, object type, path, raw bytes and metadata', () => {
    expect(() => history.checkHeldRows([held], [oid], physical)).not.toThrow()
    for (const patch of [
      { type: 'commit' },
      { path: 'elsewhere' },
      { metadata: { ino: 2 } },
      { sha256: '3'.repeat(64) },
    ]) {
      expect(() =>
        history.checkHeldRows([{ ...held, ...patch }], [oid], physical),
      ).toThrow()
    }
    expect(() => history.checkHeldRows([held], [], physical)).toThrow()
    expect(() =>
      history.checkHeldRows([held, held], [oid, oid], physical),
    ).toThrow()
    expect(() => history.checkHeldRows([held], [oid], new Map())).toThrow()
  })
  it('only considers the held tree after the first anchored publication', () => {
    const read = jest.fn(() => Buffer.from('{}'))
    expect(
      history.heldAfterFirst({ sourceSha: '0'.repeat(40) }, {}, read),
    ).toEqual([])
    expect(read).not.toHaveBeenCalled()
    expect(() => history.heldAfterFirst(history.roster[0], {}, read)).toThrow()
    expect(read).toHaveBeenCalledTimes(1)
  })
})

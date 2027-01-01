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
    expect(
      routes.chain.validateOffOnlyTransitionRecordShape(
        transition,
        transition.current_proof_sha256 === null,
      ),
    ).toBe(true)
    expect(() =>
      routes.validateOffOnlyTransitionRecordShape(
        transition,
        transition.current_proof_sha256 === null,
      ),
    ).toThrow()
    for (const patch of [
      { base_sha: legacy.ANCHOR_SHA },
      { schema: routes.SCHEMA },
      { reference_sha256: legacy.REFERENCE_SHA256 },
    ]) {
      expect(() =>
        routes.chain.validateOffOnlyTransitionRecordShape(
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
    expect(() =>
      routes.chain.assertVerifiedCurrentOffOnlyDependencyContext(forged),
    ).toThrow()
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

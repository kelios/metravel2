/** @jest-environment node */
export {}
const { verifyNativeTerminal, verifyPartialLog } = require('../../scripts/lib/reviewedOffNativeHold')
const { BASE_SHA } = require('../../scripts/lib/reviewedOffDryHold')
const FINAL_SHA = 'ef7991dc3ec727f595c0d52344baad93494c6a12'
const owner = '1'.repeat(40)
const remote = { 'refs/heads/main': BASE_SHA, 'refs/release/owner': owner }
const held = {
  source_tree: '2'.repeat(40), remote_owner: owner,
  files: { 'final.external': { sha256: '3'.repeat(64) }, 'final.independent': { sha256: '4'.repeat(64) } },
  prior_review_sha256: '5'.repeat(64), current_proof_sha256: '6'.repeat(64),
  native_deadline: '2027-01-01T21:30:59.519000+00:00',
  native_after: remote, native_push_succeeded: false, native_exit_code: null, native_receipt: null,
  native_results: {}, native_worker_count: 1, native_failure_cause: 'absolute pre-deploy reserve deadline reached',
  native_status: 'HOLD_NO_DEPLOY_AUTHORIZED', native_sample_count: 478, native_log_pass_lines: 2115,
  native_log_fail_lines: 0, native_min_memory_observed_percent: 68, native_min_disk_observed_bytes: 54739226624,
}
const sample = [held.native_min_memory_observed_percent, held.native_min_disk_observed_bytes]
const terminal = {
  status: held.native_status, candidate: FINAL_SHA, tree: held.source_tree,
  actual_final_external_receipt_sha256: held.files['final.external'].sha256,
  actual_final_ordinary_local_readback_sha256: held.files['final.independent'].sha256,
  actual_current_observation_independent_sha256: held.prior_review_sha256,
  current_proof_sha256: held.current_proof_sha256, duplicate_optional_final_focused_run: false,
  remote_after: remote, worker_count: 1, deadline: held.native_deadline, error: held.native_failure_cause,
  production_authorized: false, results: {}, receipt: null,
  host_initial: sample, host_samples: Array.from({length: 478}, () => sample),
}
const lines = (n: number) => Array.from({length: n}, (_, i) => 'PASS file-' + i + '.test.ts\n').join('')
const batch = 'related Jest: fresh coordinator (128 suites)\n' + lines(128) +
  'Test Suites: 128 passed, 128 total\nTests:       1477 passed, 1477 total\n'
const partial = lines(58) + 'pre-push-guards: related tests: 2146 к запуску\n' +
  'pre-push-guards: related Jest maxWorkers=1\n' + batch.repeat(16) +
  'related Jest: fresh coordinator (98 suites)\n' + lines(9)

describe('historical pre-push deadline after a successful local dry run', () => {
  it('distinguishes the incomplete related batch from the 58 earlier passes', () => {
    expect(() => verifyPartialLog(partial)).not.toThrow()
    for (const log of [
      partial.replace('maxWorkers=1', 'maxWorkers=4'),
      partial.replace('2146', '2057'),
      partial.replace('1477 passed', '1476 passed'),
      partial.replace('128 suites', '127 suites'),
      partial + 'Test Suites: 98 passed, 98 total\n',
      partial + 'FAIL other.test.ts\n',
      partial.slice(lines(1).length) + lines(1),
    ]) expect(() => verifyPartialLog(log)).toThrow()
  })

  it('requires an unfinished command without a synthetic result, receipt or publication', () => {
    expect(() => verifyNativeTerminal(held, terminal)).not.toThrow()
    for (const patch of [
      {receipt: {}}, {results: {exit_code: 0}}, {worker_count: 4}, {production_authorized: true},
      {candidate: BASE_SHA}, {current_proof_sha256: held.prior_review_sha256}, {error: null},
      {remote_after: {...remote, 'refs/release/busy': FINAL_SHA}},
      {remote_after: {...remote, 'refs/heads/main': FINAL_SHA}},
      {remote_after: {...remote, 'refs/release/owner': FINAL_SHA}},
      {host_samples: terminal.host_samples.slice(1)}, {host_initial: [54, sample[1]]},
    ]) expect(() => verifyNativeTerminal(held, {...terminal, ...patch})).toThrow()
    for (const patch of [
      {native_exit_code: 143}, {native_receipt: {}}, {native_push_succeeded: true}, {native_worker_count: 4},
    ]) expect(() => verifyNativeTerminal({...held, ...patch}, terminal)).toThrow()
  })
})

describe('failed native budget verification after a successful dry build', () => {
  const { verifyFailedLog } = require('../../scripts/lib/reviewedOffNativeHold')
  const failure = 'FAIL __tests__/scripts/bundle-budget-release-contract.test.ts (454.461 s)\n'
  const log = lines(58) + 'pre-push-guards: related tests: 2147 к запуску\n' +
    'pre-push-guards: related Jest maxWorkers=4\n' + batch.repeat(13) +
    'related Jest: fresh coordinator (128 suites)\n' + lines(127) + failure +
    'Unverified actual current OFF-only dependency context\n' +
    'scripts/lib/reviewedNumericOffOnlyCurrentTransition693161.js:186:278\n' + failure +
    'Test Suites: 1 failed, 127 passed, 128 total\nTests:       3 failed, 2422 passed, 2425 total\n' +
    'pre-push-guards: FAILED related tests (exit 1)\npreflight-checks: FAILED pre-push-guards (exit 1)\n'

  it('distinguishes a stopped push from a deadline or successful receipt', () => {
    expect(() => verifyFailedLog(log)).not.toThrow()
    expect(() => verifyPartialLog(log)).toThrow()
    for (const other of [partial, log.replace(batch, ''), log.replace(failure, ''), log.replace('186:278', '186:277'),
      log.replace('maxWorkers=4', 'maxWorkers=1'), log.replace('3 failed', '2 failed'),
      log + 'pre-push-guards: exact related receipt {}\n']) {
      expect(() => verifyFailedLog(other)).toThrow()
    }
  })
})

'use strict'

// The second local candidate passed DEPLOY=0. Its pre-push run stopped before
// the last Jest batch finished. Neither event is a release or a reusable pass.
const { verifyHold, DRY, BASE_SHA, fields, need } = require('./reviewedOffDryHold')
const NATIVE = Object.freeze({
  PRIOR_SHA: '50241c1c363fa4abf2df9c71af36c7bbfa92ed01',
  FINAL_SHA: 'ef7991dc3ec727f595c0d52344baad93494c6a12',
  HOLD_SHA256: '8d7371b050de704f0b1d82a52a5590403f249be7bb22ec1e00c03d103300610a',
  REGISTRY_SHA256: 'faa7950b2ce938c1d9c355abb9a8fde0ff90aac2dbb2c3b79e171a33a4f12116',
  PROBE_SHA256: '96d57a8a9ce20a27a6bd23411b1881c9922928d31af88cd42dc543555b7646d2',
  FINAL_IDS_SHA256: '5854fc825beb5afd671bd4f73fe95c5ce7806bd0160d157a4602c2e257afe4c1',
  scope: 273, priorCount: 26, finalCount: 27, added: 31, packChanges: 0,
  physicalSchema: 'actual-chain-native-hold-physical-history-v1',
  priorSource: DRY.FINAL_SHA, priorHook: 'ordinary-codex-204-retry-prior-amend',
  priorSuffix: '204_RETRY_PRIOR_LOCAL_AMEND_ONLY', verifyEvent: verifyNativeStop,
})
const FAILED_TEST = Object.freeze({
  PRIOR_SHA: '8d7b9c7d0fb7dc9d6a6fdf7089f426c90246d8f4',
  FINAL_SHA: 'be0f17c254156bfb13562f1487ad735a0f3aa291',
  HOLD_SHA256: 'c3d279dcec3b1ebd8e88354f2803c52d5f0161fea823b03df0bb997f1aa58c6c',
  REGISTRY_SHA256: 'ca299ddf630ac975d2606054e6120fd99f65f97dc9e8c94517fcffb236328c87',
  PROBE_SHA256: 'd8f6bf7a0ca82680a65599b6605cfdeeb3219df5f37818b48409bce7725bf5a8',
  FINAL_IDS_SHA256: 'd19842ea59dc2a181cb0fccc20abd5596243ce659e6be504fec22f228bd5d0c3',
  scope: 275, priorCount: 24, finalCount: 25, added: 29, packChanges: 0,
  physicalSchema: 'actual-chain-native-test-hold-physical-history-v1',
  priorSource: NATIVE.FINAL_SHA, priorHook: 'ordinary-codex-204-parallel-prior-amend',
  priorSuffix: '204_PARALLEL_PRIOR_LOCAL_AMEND_ONLY', verifyEvent: verifyFailedTest,
})
const deadlineError = 'absolute pre-deploy reserve deadline reached'

function verifyPartialLog(log) {
  const count = text => (text.match(/^PASS /gm) || []).length
  const parts = log.split(/^pre-push-guards: related Jest maxWorkers=/m)
  need(parts.length === 2 && parts[1].startsWith('1\n') &&
    /^pre-push-guards: related tests: 2146 /m.test(parts[0]) &&
    count(parts[0]) === 58 && !/^FAIL\b/m.test(log), 'native selection')
  const batches = parts[1].split(/^related Jest: fresh coordinator /m)
  need(batches.length === 18 && count(parts[1]) === 2057, 'related batches')
  let passed = 0
  for (const batch of batches.slice(1, 17)) {
    const tests = batch.match(/^Tests:\s+(\d+) passed, (\d+) total$/m)
    need(batch.startsWith('(128 suites)\n') && count(batch) === 128 &&
      /^Test Suites: 128 passed, 128 total$/m.test(batch) &&
      tests && tests[1] === tests[2], 'completed batch')
    passed += Number(tests[1])
  }
  const last = batches[17]
  need(passed === 23632 && last.startsWith('(98 suites)\n') && count(last) === 9 &&
    !/^Test(?: Suites|s):/m.test(last), 'incomplete batch')
}

function healthy([free, disk]) {
  return Number.isFinite(free) && free >= 55 && free <= 100 && Number.isSafeInteger(disk) && disk >= 15 * 1024 ** 3
}

function verifyNativeTerminal(held, terminal, failedTest = false) {
  const count = failedTest ? 306 : 478
  const error = failedTest ? 'ordinary-native-push' : deadlineError
  const results = failedTest ? { 'ordinary-native-push': { exit_code: 1, sha256: held.native_log_sha256 } } : {}
  const workers = failedTest ? 4 : 1
  const remote = { 'refs/heads/main': BASE_SHA, 'refs/release/owner': held.remote_owner }
  fields(terminal, {
    status: 'HOLD_NO_DEPLOY_AUTHORIZED', candidate: failedTest ? FAILED_TEST.FINAL_SHA : NATIVE.FINAL_SHA, tree: held.source_tree,
    actual_final_external_receipt_sha256: held.files['final.external'].sha256,
    actual_final_ordinary_local_readback_sha256: held.files['final.independent'].sha256,
    actual_current_observation_independent_sha256: held.prior_review_sha256,
    current_proof_sha256: held.current_proof_sha256, duplicate_optional_final_focused_run: false,
    remote_after: remote, worker_count: workers, deadline: held.native_deadline, error,
    production_authorized: false, results, receipt: null,
  }, 'native terminal')
  fields(held, { native_after: remote, native_push_succeeded: false, native_exit_code: failedTest ? 1 : null,
    native_receipt: null, native_results: results, native_worker_count: workers, native_failure_cause: error,
    native_status: terminal.status, native_sample_count: count,
    native_log_pass_lines: failedTest ? 1849 : 2115, native_log_fail_lines: failedTest ? 2 : 0,
  }, 'native status')
  const samples = terminal.host_samples
  need(healthy(terminal.host_initial) && samples.length === count && samples.every(healthy) &&
    Math.min(...samples.map(s => s[0])) === held.native_min_memory_observed_percent &&
    Math.min(...samples.map(s => s[1])) === held.native_min_disk_observed_bytes, 'native samples')
}

function verifyNativeStop(held, json, file, observedAt) {
  fields(held, {
    schema: 'actual-chain-local-native-hold-v1', status: 'HOLD_ACTUAL_CHAIN_NATIVE_DEADLINE',
    baseline_hold_sha256: DRY.HOLD_SHA256, baseline_object_count: 153429, prior_physical_rows: 1478,
    actual_object_count: 153460, actual_physical_rows: 1509,
  }, 'deadline hold')
  verifyDryPass(held, json, file, observedAt, NATIVE, DRY, 149)
  need(Date.parse(held.native_deadline) < Date.parse(held.observed_start_at), 'deadline exceeded')
  const script = file('native.script')
  need(script.includes(deadlineError) && script.includes("'MT_RELATED_MAX_WORKERS':'1'"), 'deadline command')
  verifyNativeTerminal(held, json('native.terminal'))
  verifyPartialLog(file('native.log').toString())
}

function verifyDryPass(held, json, file, observedAt, profile, previous, count) {
  fields(held, {
    dry_success: true, dry_exit_code: 0, dry_signal: null, dry_pass_sha256: held.files['dry.pass'].sha256,
    archive_reference_eligible: true, archive_original_exit_code: 0, archive_client_files_verified: 478,
    archive_manifest_sha256: held.files['dry.manifest'].sha256, native_log_sha256: held.files['native.log'].sha256,
    native_terminal_sha256: held.files['native.terminal'].sha256, native_script_sha256: held.files['native.script'].sha256,
  }, 'native hold')
  fields(json('prior.independent'), { source: previous.FINAL_SHA, held_sha256: previous.HOLD_SHA256,
    held_baseline_count: held.baseline_object_count, actual_object_count: held.baseline_object_count + profile.priorCount,
    physical_rows: held.prior_physical_rows + profile.priorCount,
    probe_sha256: previous.PROBE_SHA256, actual_added_ids: held.prior_added_ids }, 'retry review')
  const dry = json('dry.terminal')
  fields(dry, {
    schema: 'reviewed-local-off-dry-v1', status: 'PASS_DRY_ONLY', source: profile.FINAL_SHA,
    tree: held.source_tree, code: 0, error: null, expires_at: held.fresh_window.expires_at,
    log_sha256: held.dry_log_sha256, release_authorized: false,
  }, 'dry pass')
  fields(json('dry.pass'), { terminal_sha256: held.dry_terminal_sha256 }, 'dry reference')
  fields(json('dry.marker'), { sha: profile.FINAL_SHA, dirty: false, deploy: false, ok: true }, 'dry marker')
  fields(json('dry.manifest'), { schema_version: 1, contract: 'canonical-isolated-ssr-v1',
    source_sha: profile.FINAL_SHA, original_exit_code: 0, reference_eligible: true, reasons: [] }, 'dry archive')
  const log = file('dry.log')
  need(log.includes('DEPLOY=0') && log.includes(profile.FINAL_SHA.slice(0, 9)), 'dry pass log')
  const times = [held.fresh_window.reviewed_at, observedAt, dry.started_at, dry.finished_at,
    held.observed_start_at, held.observed_end_at, dry.expires_at].map(Date.parse)
  const expiry = times.at(-1), deadline = Date.parse(held.native_deadline)
  need(held.remote_observed_before === held.observed_start_at && held.remote_observed_after === held.observed_end_at &&
    expiry - times[0] === 3600000 && expiry - deadline === 1200000 &&
    times[3] < held.native_log_birthtime_ms && held.native_log_birthtime_ms < Math.min(deadline, times[4]) &&
    times.every((t, i) => Number.isFinite(t) && (!i || t > times[i-1])), 'native chronology')
  need(dry.host_samples.length === count && dry.host_samples.every(([stamp, ...sample], i) => {
    const t = Date.parse(stamp)
    return t >= times[2] && t <= times[3] && (!i || t > Date.parse(dry.host_samples[i-1][0])) && healthy(sample)
  }), 'dry samples')
  need(file('native.script').includes("'ordinary-native-push',['/usr/bin/git','push','origin','HEAD:main']"), 'native command')
}

function verifyFailedLog(log) {
  const batches = log.split(/^related Jest: fresh coordinator /m)
  const header = batches.shift()
  need(/^pre-push-guards: related tests: 2147 /m.test(header) &&
    /^pre-push-guards: related Jest maxWorkers=4$/m.test(header) &&
    batches.length === 14 && !/^pre-push-guards: (?:exact |PASS)/m.test(log), 'failed selection')
  for (const batch of batches.slice(0, -1)) {
    need(batch.startsWith('(128 suites)\n') && /^Test Suites: 128 passed, 128 total$/m.test(batch) &&
      (batch.match(/^PASS /gm) || []).length === 128, 'failed run prefix')
  }
  const last = batches.at(-1)
  need(last.startsWith('(128 suites)\n') && /^Test Suites: 1 failed, 127 passed, 128 total$/m.test(last) &&
    /^Tests:\s+3 failed, 2422 passed, 2425 total$/m.test(last) &&
    (last.match(/^PASS /gm) || []).length === 127 && /^pre-push-guards: FAILED related tests \(exit 1\)/m.test(last) &&
    /^preflight-checks: FAILED pre-push-guards \(exit 1\)/m.test(last), 'failed batch')
  const failures = [...log.matchAll(/^FAIL (\S+) /gm)]
  need(failures.length === 2 && failures.every(m => m[1] === '__tests__/scripts/bundle-budget-release-contract.test.ts') &&
    last.includes('Unverified actual current OFF-only dependency context') &&
    last.includes('reviewedNumericOffOnlyCurrentTransition693161.js:186:278'), 'failure location')
}

// A failed suite and a deadline have different receipts. Neither can qualify a future push.
function verifyFailedTest(held, json, file, observedAt) {
  fields(held, {
    schema: 'actual-chain-local-native-test-hold-v1', status: 'HOLD_ACTUAL_CHAIN_NATIVE_TEST_FAILURE',
    baseline_hold_sha256: NATIVE.HOLD_SHA256, baseline_object_count: 153460, prior_physical_rows: 1509,
    actual_object_count: 153489, actual_physical_rows: 1538, native_worker_peak: 4, native_worker_samples: 300,
    native_worker_peak_samples: 299, native_failed_partition: 14, native_failed_assertions: 3,
    native_failed_suite: '__tests__/scripts/bundle-budget-release-contract.test.ts',
    native_workers_sha256: held.files['native.workers'].sha256, native_watcher_sha256: held.files['native.watcher'].sha256,
  }, 'test failure')
  verifyDryPass(held, json, file, observedAt, FAILED_TEST, NATIVE, 155)
  verifyNativeTerminal(held, json('native.terminal'), true)
  const w = json('native.workers')
  fields(w, { sha: FAILED_TEST.FINAL_SHA, terminal: held.native_terminal_sha256, log: held.native_log_sha256,
    peak: 4, script: held.native_script_sha256, watcher: held.native_watcher_sha256 }, 'worker records')
  need(held.native_log_birthtime_ms < w.start * 1000 && w.start < w.end &&
    w.end * 1000 < Math.min(Date.parse(held.observed_start_at), Date.parse(held.native_deadline)) &&
    w.samples.length === 300 && w.samples.filter(s => s.worker_pids.length === 4).length === 299 &&
    w.samples.every(s => s.t >= w.start && s.t <= w.end && s.limits.length === 1 && s.limits[0] === '4' &&
      s.chain.at(-1) === w.supervisor && s.worker_pids.length <= 4), 'worker evidence')
  need(file('native.script').includes("'MT_RELATED_MAX_WORKERS':'4'"), 'failed command')
  verifyFailedLog(file('native.log').toString())
}

function verifyLocalStops(input) {
  let baseline = input.baseline
  const retained = new Set()
  const reachable = sha => input.reachable(sha).filter(id => !retained.has(id))
  const profiles = [DRY, NATIVE, FAILED_TEST]
  for (const [i, profile] of profiles.entries()) {
    const successor = profiles[i + 1]?.FINAL_SHA ?? input.roster[2]?.sourceSha ?? input.currentSha
    const held = verifyHold({ ...input, baseline, reachable }, profile, successor)
    if (i) {
      need(Date.parse(baseline.observed_end_at) < Date.parse(held.fresh_window.observed_start_at) &&
        baseline.remote_owner === held.remote_owner && baseline.current_proof_sha256 !== held.current_proof_sha256 &&
        held.actual_added_ids.every(id => !retained.has(id)), 'hold chronology')
    }
    for (const id of held.actual_added_ids) retained.add(id)
    baseline = held
  }
  return [...retained]
}

module.exports = { verifyLocalStops, verifyPartialLog, verifyNativeTerminal, verifyFailedLog }

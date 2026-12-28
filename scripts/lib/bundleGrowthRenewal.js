'use strict'

// A dated renewal from the one authenticated standing carry, never a new grant.
// The portable guard and the read-only CLI share this proof. No private paths,
// compiler environment, raw logs or manifest contents are part of the receipt.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { isDeepStrictEqual: equal } = require('node:util')
const { validateReport, readReport } = require('./bundleBudgetReport')
const { validateCommittedPolicyAt } = require('./granularNumericReleasePolicy')
const growth = require('./bundleGrowthPolicy')
const { verifyCarriedEnvelope, verifyRenewedPolicy } = require('./reviewedPerformanceRenewal')
const variants = ['assistant-off', 'assistant-on']
const budgetPath = 'config/bundle-budget.json'
const directory = 'config/bundle-growth'
const check = (condition, message = 'invalid paired renewal evidence') => {
  if (!condition) throw new Error(`Bundle growth renewal: ${message}`)
}
const git = (root, ...args) => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 4 * 1024 * 1024 })
const blob = (root, source, file) => git(root, 'show', `${source}:${file}`)
const reviewerName = name => typeof name === 'string' && /^[\p{L}\p{N}_.@-]{1,80}$/u.test(name)

function renewalReceipt(previousBytes, anchors, owner, reviewer) {
  check(reviewerName(owner) && reviewerName(reviewer) && owner.toLowerCase() !== reviewer.toLowerCase(),
    'two distinct owner and reviewer identifiers required')
  const fields = { schema: 'reviewed-standing-reference-renewal-v1', owner, reviewer,
    previous_policy_sha256: growth.hash(previousBytes) }
  return { ...fields, receipt_sha256: growth.hash(JSON.stringify({ ...fields, anchors })) }
}

// Recompute the limits from Git, independently of the proposed report and
// receipt hashes. The accepted measurement must predate the old expiry, but
// the reviewer may still act afterwards while all three new reports are fresh.
function verifyPair({ previousBytes, references, policy, reports, published, budgetBytes, standingProof, context, now }) {
  const previous = growth.validatePolicy(JSON.parse(previousBytes))
  const { renewal, ...next } = policy
  const off = next.anchors['assistant-off'], on = next.anchors['assistant-on']
  check(off && on && renewal && next.epoch > previous.epoch && previous.grants.length === 0)
  check(equal(renewal, renewalReceipt(previousBytes, next.anchors, renewal.owner, renewal.reviewer)))
  // Later reviewed context changes still use #5300 on this pair. They must
  // start at the new source, never inherit an old epoch's transitions.
  const { context_transitions: transitions, ...atRenewal } = next
  verifyRenewedPolicy(previous, atRenewal, off.source_sha)
  if (transitions !== undefined) {
    check(Array.isArray(transitions) && transitions.length > 0 && transitions.every(item =>
      Date.parse(item.reviewed_at) > Date.parse(published.generated_at) &&
      context.isAncestor(off.source_sha, item.base_sha)))
  }
  check(new Set([off.run_id, on.run_id, off.published_run_id]).size === 3)
  check(published.build_run_id === off.published_run_id && published.sha === off.source_sha &&
    equal(published.measurements, reports['assistant-off'].measurements) &&
    equal(published.growth?.metrics, reports['assistant-off'].growth?.metrics))
  const budget = JSON.parse(budgetBytes)
  const measurement = growth.measurementFingerprint(budget)
  check(budget.growthPolicy === growth.POLICY_PATH)
  for (const variant of variants) {
    const old = previous.anchors[variant], anchor = next.anchors[variant], reference = references[variant]
    check(old?.standing_receipt_sha256 && old.source_sha === previous.anchors['assistant-off'].source_sha &&
      old.standing_receipt_sha256 === previous.anchors['assistant-off'].standing_receipt_sha256 &&
      anchor.reviewed_by === renewal.reviewer && anchor.config_sha256 === growth.hash(budgetBytes) &&
      anchor.config_sha256 === old.config_sha256)
    const authenticated = standingProof(old, reference, variant)
    check(authenticated)
    growth.validateReceipt(anchor, reports[variant], variant, measurement, now)
    for (const report of variant === 'assistant-off' ? [reports[variant], published] : [reports[variant]]) {
      const measuredAt = Date.parse(report.generated_at)
      check(measuredAt <= now && now - measuredAt <= growth.MAX_AGE_MS &&
        report.config.fingerprint === anchor.config_sha256 && report.toolchain.fingerprint === anchor.report_toolchain &&
        report.growth?.migration_sha256 === undefined && growth.reportVariant(report) === variant)
      check(['node','zlib','brotli'].every(key => typeof reference.toolchain.versions[key] === 'string' &&
        report.toolchain.versions[key] === reference.toolchain.versions[key]), 'compressor change needs separate review')
      const expected = growth.evaluateGrowth({ policy: previous, variant, reference,
        identity: { ...anchor, compressor: report.toolchain.versions }, current: growth.validateMeasurement(report),
        now: measuredAt, ...context, standingProof: () => authenticated })
      check(expected.pass && report.growth?.anchor_sha === old.source_sha && report.growth?.epoch === old.epoch &&
        equal(expected.metrics, report.growth.metrics), 'accepted report differs from the previous envelope')
      verifyCarriedEnvelope(anchor, report, variant)
    }
  }
}

function verifyHistory(root, policy, reports, published, now) {
  const source = policy.anchors['assistant-off'].source_sha
  check(/^[0-9a-f]{40}$/.test(source))
  validateCommittedPolicyAt(root, source)
  git(root, 'merge-base', '--is-ancestor', source, 'HEAD')
  const previousBytes = blob(root, source, growth.POLICY_PATH)
  const previous = growth.validatePolicy(JSON.parse(previousBytes))
  const budgetBytes = blob(root, source, budgetPath)
  check(budgetBytes.equals(fs.readFileSync(path.join(root, budgetPath))))
  const references = {}
  for (const variant of variants) {
    const bytes = blob(root, source, `${directory}/${variant}.json`)
    check(growth.hash(bytes) === previous.anchors[variant]?.report_sha256)
    references[variant] = validateReport(JSON.parse(bytes))
  }
  const standingProof = (anchor, reference, variant) => growth.validateStandingCarry(root, anchor, reference, variant)
  const context = {
    isAncestor: (from, to = source) => {
      check([from,to].every(value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)))
      git(root, 'merge-base', '--is-ancestor', from, to)
      return true
    },
    changedInputs: from => growth.changedMustName(root, from, source),
    transitionProof: receipt => growth.readTransitionProof(root, receipt),
  }
  verifyPair({ previousBytes, references, policy, reports, published, budgetBytes, standingProof, context, now })
}

function verifyPortableRenewal(root, policy, now) {
  // A report may omit growth for initial enrollment. Only the Git tree at
  // its source can establish that it actually preceded the first policy.
  const anchors = Object.values(policy.anchors)
  if (anchors.every(anchor => anchor.standing_receipt_sha256 !== undefined)) {
    check(policy.renewal === undefined)
    return
  }
  const enrolled = anchors.some(anchor => {
    check(/^[0-9a-f]{40}$/.test(anchor.source_sha))
    return git(root, 'ls-tree', '-z', anchor.source_sha, '--', growth.POLICY_PATH).length > 0
  })
  if (!enrolled) { check(policy.renewal === undefined); return }
  check(policy.renewal, 'missing renewal receipt for an enrolled source')
  const reports = {}
  for (const variant of variants) reports[variant] = growth.loadReference(root, policy.anchors[variant], variant)
  const published = readReport(path.join(root, directory, 'assistant-off-published.json'))
  verifyHistory(root, policy, reports, published, now)
}

module.exports = { renewalReceipt, verifyHistory, verifyPair, verifyPortableRenewal }

'use strict'

const { spawnSync } = require('node:child_process')
const { createHash } = require('node:crypto')

const PUSH_REQUIRED_ENV = 'MT_PRE_PUSH_REQUIRED'
const PUSH_RANGES_ENV = 'MT_PRE_PUSH_RANGES'
const PREFLIGHT_IDENTITY_ENV = 'MT_PRE_PUSH_INITIAL_IDENTITY'
const localePath = (file) => /^i18n\/locales\//.test(file)
const unique = (files) => [...new Set(files)].sort()
const digest = (items) => createHash('sha256').update(items.join('\0')).digest('hex')
const shaPattern = /^[0-9a-f]{40,64}$/

function strictGit(args, { cwd = process.cwd(), run = spawnSync } = {}) {
  const result = run('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (result.status !== 0) throw new Error('mandatory related: git inspection failed: ' + args.join(' '))
  return String(result.stdout || '')
}

// Hook ranges are advertised remote SHA, actual merge-base and pushed source. Validate the
// exact file scope independently rather than trusting a user/session file.
function exactPushScope({ changedFiles, rangesText, git = strictGit }) {
  const rows = String(rangesText || '').trim().split('\n').filter(Boolean).map(line => line.trim().split(/\s+/))
  if (!rows.length || rows.some(row => row.length !== 3 || row.some(sha => !shaPattern.test(sha)))) {
    throw new Error('mandatory related: exact pushed base/source ranges unavailable')
  }
  const sources = unique(rows.map(row => row[2]))
  const head = git(['rev-parse', 'HEAD']).trim()
  if (sources.length !== 1 || sources[0] !== head) throw new Error('mandatory related: pushed source is not the checked-out HEAD; test that exact revision')
  const ranges = unique(rows.map(row => row.join(' '))).map(row => row.split(' '))
  const files = unique(ranges.flatMap(([advertised, base, source]) => {
    if (!/^0+$/.test(advertised) && advertised !== base) throw new Error('mandatory related: advertised remote commit differs from merge base')
    if (git(['merge-base', base, source]).trim() !== base) throw new Error('mandatory related: invalid pushed merge base')
    return git(['diff', '--name-only', '--no-renames', '-z', base, source, '--']).split('\0').filter(Boolean)
  }))
  if (JSON.stringify(files) !== JSON.stringify(unique(changedFiles))) {
    throw new Error('mandatory related: changed-file input differs from exact pushed diff')
  }
  return { sha: head, ranges, files }
}

function exactIdentity(scope, git = strictGit) {
  const sha = git(['rev-parse', 'HEAD']).trim()
  const tree = git(['rev-parse', 'HEAD^{tree}']).trim()
  if (sha !== scope.sha || !shaPattern.test(tree) || git(['status', '--porcelain=v1', '--untracked-files=all']).trim()) {
    throw new Error('mandatory related: exact release source is not clean/current; use isolated release checkout')
  }
  return { sha, tree, bases: unique(scope.ranges.map(row => row[1])), advertised: unique(scope.ranges.map(row => row[0])), scopeDigest: digest(scope.files) }
}

// Any removed old line under a locale conservatively includes edits/removals
// of existing strings. Exact additions-only changes need not expand the graph.
// When there is no trustworthy base, we cannot prove additions-only.
function localeRequiresFull(changedFiles, { scope, git = strictGit } = {}) {
  const locales = unique(changedFiles.filter(localePath))
  if (!locales.length) return false
  if (!scope) return true
  try {
    const seen = new Set()
    const required = scope.ranges.some(([, base, source]) => {
      // Raw object/mode transitions are independent of textconv, external
      // diff drivers and .gitattributes -diff. Literal pathspecs prevent
      // an unusual locale filename from selecting something else.
      const raw = git(['--literal-pathspecs', 'diff', '--raw', '--no-abbrev', '--no-renames', '-z', base, source, '--', ...locales])
      const fields = raw.split('\0').filter(Boolean)
      if (fields.length % 2 !== 0) return true
      for (let i = 0; i < fields.length; i += 2) {
        const match = fields[i].match(/^:([0-7]{6}) ([0-7]{6}) ([0-9a-f]{40,64}) ([0-9a-f]{40,64}) ([AMD])$/)
        const file = fields[i + 1]
        if (!match || !locales.includes(file)) return true
        seen.add(file)
        const [, oldMode, newMode, oldBlob, newBlob, status] = match
        if (!['100644', '100755'].includes(newMode)) return true
        if (status === 'A') {
          if (oldMode !== '000000' || !/^0+$/.test(oldBlob)) return true
          const text = git(['cat-file', 'blob', newBlob])
          if (/[\0\uFFFD]/.test(text)) return true
          continue
        }
        // Deleted, type/mode-only, nontext or unparseable old transitions are
        // never proof of additions-only. Expand the full graph conservatively.
        if (status !== 'M' || oldMode !== newMode || !['100644', '100755'].includes(oldMode)
            || oldBlob === newBlob) return true
        const oldText = git(['cat-file', 'blob', oldBlob])
        const newText = git(['cat-file', 'blob', newBlob])
        if (/[\0\uFFFD]/.test(oldText + newText)) return true
        const diff = git(['--literal-pathspecs', 'diff', '--text', '--no-ext-diff', '--no-textconv',
          '--no-color', '--no-renames', '--unified=0', base, source, '--', file])
        let hunk = false
        let addition = false
        for (const line of diff.split('\n')) {
          if (line.startsWith('@@ ')) hunk = true
          else if (hunk && line.startsWith('-')) return true
          else if (hunk && line.startsWith('+')) addition = true
        }
        if (!hunk || !addition) return true
      }
      return false
    })
    return required || locales.some(file => !seen.has(file))
  } catch {
    // Inspection failure is not proof of additions-only.
    return true
  }
}

// A real push cannot credit predicted test paths from other steps solely
// because their wrapper exited zero. Apply no exclusions before measuring
// the graph ceiling; otherwise predictions can suppress mandatory expansion.
const relatedExclusions = ({ pushRequired, predicted }) => pushRequired ? [] : predicted

function selectRequiredRelated({ changedFiles, full, relatedOnly, alreadyRun, select, localeFull }) {
  // Select once when the locale proof already requires full. Otherwise use
  // the existing capped planner solely to discover whether it omits tests.
  // Never run the capped test subset and then repeat it in the full selection.
  const reason = !relatedOnly && !full && localeFull ? 'existing/uncertain locale strings' : ''
  const firstFull = full || Boolean(reason)
  // Exit zero and a predicted test list from an earlier guard are NOT exact
  // suite evidence. A mandatory full selection must include all related
  // paths, including those earlier steps would have excluded.
  let selection = select({ changedFiles, full: firstFull, alreadyRun: firstFull ? [] : alreadyRun })
  let automatic = reason
  if (!relatedOnly && !selection.full && selection.notRun.length) {
    automatic = 'required graph/suite tests omitted by ceiling'
    selection = select({ changedFiles, full: true, alreadyRun: [] })
  }
  if (!relatedOnly && selection.notRun.length) throw new Error('mandatory related: mandatory selection still contains unexecuted tests')
  return { selection, automatic }
}

function receipt(identity, selected, alreadyRun, evidence, full = false) {
  return {
    ...identity,
    mode: full ? 'full' : 'related',
    selected: selected.length,
    selectedDigest: digest(unique(selected)),
    otherStepTests: unique(alreadyRun).length,
    otherStepDigest: digest(unique(alreadyRun)),
    execution: evidence,
  }
}

module.exports = {
  PUSH_REQUIRED_ENV, PUSH_RANGES_ENV, PREFLIGHT_IDENTITY_ENV, exactPushScope, exactIdentity, localeRequiresFull, relatedExclusions, selectRequiredRelated, receipt,
}

'use strict'

// This parser only consumes actual canonical wrapper logs in memory. It never
// copies, prints, or commits raw logs, local paths, or request details.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const MAX_LOG_BYTES = 16 * 1024 * 1024
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const assert = ok => { if (!ok) throw new Error('Unverified stable numeric publication') }
const hex = (value,n) => typeof value === 'string' && value.length === n && /^[a-f0-9]+$/.test(value)
const logNameValid = (name,sha) => hex(sha,40) && typeof name === 'string'
  && new RegExp(`^prod-${sha.slice(0,9)}-[0-9]{8}T[0-9]{6}Z\\.log$`).test(name)
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b)
function inspectPublicationPrefix(bytes,sourceSha,reportName) {
  assert(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= MAX_LOG_BYTES && hex(sourceSha,40))
  const short = sourceSha.slice(0,9)
  const lines = bytes.toString('utf8').split(/\r?\n/)
  assert(lines[0].startsWith(`🚀 Прод-выкат ${short} из `) && lines[0].endsWith(' (DEPLOY=1)'))
  assert(typeof reportName === 'string' && new RegExp(`^bundle-budget-v1-${sourceSha}-[0-9]{8}T[0-9]{9}Z-[a-f0-9]{16}\\.json$`).test(reportName))
  const one = (predicate,after = -1) => {
    const matches = lines.map((line,index) => predicate(line) ? index : -1).filter(index => index >= 0)
    assert(matches.length === 1 && matches[0] > after)
    return matches[0]
  }
  const hasJson = (line,predicate) => {
    if (!line.startsWith('{') || line.length > 4096) return false
    try { return predicate(JSON.parse(line)) } catch { return false }
  }
  const budgetLine = one(line => line.startsWith('📊 Bundle budget report: ')
    && path.basename(line.slice('📊 Bundle budget report: '.length)) === reportName)
  const stageLine = one(line => hasJson(line,value => value.ready === true && value.sha === sourceSha),budgetLine)
  assert(lines.slice(budgetLine+1,stageLine).filter(line => line === '✅ Stable numeric prepublication evidence verified').length === 1)
  const publicationPrefix = `🔖 Публикация ${short}: --publication-id `
  const publicationLine = one(line => line.startsWith(publicationPrefix),stageLine)
  const publicationId = lines[publicationLine].slice(publicationPrefix.length)
  assert(/^[A-Za-z0-9_-]{16,64}$/.test(publicationId))
  const receiptLine = one(line => hasJson(line,value => value.sha === sourceSha && value.publication === publicationId
    && value.receipt === `web-ssr/receipts/${sourceSha}.json`),publicationLine)
  const finalizedLine = one(line => hasJson(line,value => value.finalized === true && value.sha === sourceSha),receiptLine)
  const liveLine = one(line => line === `✅ Прод отдаёт /.build-source.json с sha ${short}`,finalizedLine)
  one(line => line === '✅ Смоук прода: /health, /, /api/travels/ — 200',liveLine)
  return publicationId
}
function buildPublicationProof({logPrefix,logName,context,reportName,reportSha256,prepublicationSha256,
  ledgerSha256,graphSha256,budgetSha256,markerSha256}) {
  assert(context && context.flags.EXPO_PUBLIC_AI_ASSISTANT !== '1' && hex(context.run_id,32)
    && logNameValid(logName,context.source_sha)
    && [reportSha256,prepublicationSha256,ledgerSha256,graphSha256,budgetSha256,markerSha256].every(value => hex(value,64)))
  const publicationId = inspectPublicationPrefix(logPrefix,context.source_sha,reportName)
  return { schema:'stable-numeric-accepted-publication-v1',source_sha:context.source_sha,run_id:context.run_id,
    variant:'assistant-off',log_name:logName,log_prefix:{ bytes:logPrefix.length,sha256:hash(logPrefix) },
    report_name:reportName,reportSha256,prepublicationSha256,ledgerSha256,graphSha256,budgetSha256,markerSha256,publicationId }
}
function verifyAcceptedPublication({canonicalRoot,manifest,context,descriptor,row,report,archivedMarker,observedMarker,
  requiresMachineProof}) {
  const logName = descriptor.published_log_name
  assert(logNameValid(logName,context.source_sha) && context.source_sha === descriptor.release_sha
    && context.run_id === row.build_run_id && manifest.original_exit_code === 0
    && archivedMarker.equals(observedMarker) && hash(observedMarker) === descriptor.published_marker_sha256
    && manifest.files['.build-source.json']?.sha256 === hash(archivedMarker))
  const local = path.join(canonicalRoot,'.codex-temp/deploy',logName)
  const stat = fs.lstatSync(local)
  assert(stat.isFile() && stat.size <= MAX_LOG_BYTES && fs.realpathSync(local) === path.resolve(local))
  const full = fs.readFileSync(local)
  assert(full.length === stat.size && Number.isSafeInteger(manifest.log_prefix?.bytes)
    && manifest.log_prefix.bytes > 0 && manifest.log_prefix.bytes < full.length)
  const prefix = full.subarray(0,manifest.log_prefix.bytes)
  assert(hash(prefix) === manifest.log_prefix.sha256)
  // The actual wrapper writes this final summary after archival and worktree cleanup.
  assert(/(?:^|\n)⏱ {2}Выкат целиком: [0-9]+ с, код выхода 0\n?$/.test(full.toString('utf8')))
  const timestamp = report.generated_at.replace(/[-:.]/g,'')
  const reportNames = [...prefix.toString('utf8').matchAll(/^📊 Bundle budget report: .*\/(bundle-budget-v1-[a-f0-9]{40}-[0-9]{8}T[0-9]{9}Z-[a-f0-9]{16}\.json)$/gm)].map(match => match[1])
  assert(reportNames.length === 1 && reportNames[0].startsWith(`bundle-budget-v1-${row.source_sha}-${timestamp}-`))
  const proof = buildPublicationProof({logPrefix:prefix,logName,context,reportName:reportNames[0],
    reportSha256:row.report_sha256,prepublicationSha256:row.prepublication_sha256,ledgerSha256:row.numeric_id_sha256,
    graphSha256:row.graph_sha256,budgetSha256:row.budget_sha256,markerSha256:hash(archivedMarker)})
  if (requiresMachineProof || manifest.stable_numeric_publication) assert(equal(manifest.stable_numeric_publication,proof))
  else {
    // The reviewed initial adoption predates machine receipt capture. Bind
    // the actual logged report to the archived report, never a dry report.
    const loggedReport = path.join(canonicalRoot,'.codex-temp/deploy',proof.report_name)
    const reportStat = fs.lstatSync(loggedReport)
    assert(reportStat.isFile() && reportStat.size <= 4*1024*1024 && fs.realpathSync(loggedReport) === path.resolve(loggedReport))
    assert(hash(fs.readFileSync(loggedReport)) === row.report_sha256)
  }
  return proof
}
module.exports = { logNameValid, inspectPublicationPrefix, buildPublicationProof, verifyAcceptedPublication }

#!/usr/bin/env node
'use strict'

// Read-only preparation of a reviewable receipt. Never writes policy or deploys.
const path = require('node:path')
const { parseCliArgs, runCli, UsageError, ExpectedFailureError } = require('./lib/cli-contract')
const { prepareReference } = require('./lib/bundleGrowthEnrollment')
const CLI_SPEC = {
  name: 'prepare-bundle-growth-reference',
  usage: 'node scripts/prepare-bundle-growth-reference.js --archive <path> --variant <assistant-off|assistant-on> --reviewer <name> [--published-marker <path> --published-report <path> --published-context <path> (required for assistant-off)] [--legacy-aggregate-bridge (initial assistant-on only)]',
  flags: {
    archive: { type:'string', required:true }, variant: { type:'string', required:true }, reviewer: { type:'string', required:true },
    'legacy-aggregate-bridge': {type:'boolean'}, 'published-marker': {type:'string'}, 'published-report': {type:'string'}, 'published-context': {type:'string'},
  },
}
function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  const { archive, variant, reviewer:reviewedBy, publishedMarker:liveMarkerFile, publishedReport:publishedReportFile, publishedContext:publishedContextFile, legacyAggregateBridge } = args
  if (!['assistant-off','assistant-on'].includes(variant) || (legacyAggregateBridge && variant !== 'assistant-on')
      || (variant === 'assistant-off' && (!liveMarkerFile || !publishedReportFile || !publishedContextFile))
      || (variant === 'assistant-on' && (liveMarkerFile || publishedReportFile || publishedContextFile))) throw new UsageError('Expected variant-specific publication evidence')
  try {
    const receipt = prepareReference({ root:path.resolve(__dirname,'..'), archive, variant, reviewedBy, liveMarkerFile, publishedReportFile, publishedContextFile, legacyAggregateBridge })
    console.log(JSON.stringify(receipt,null,2))
  } catch (error) {
    // Never print private context/manifest contents or file system paths on an
    // invalid artifact. Only explicit verification failures are operator-facing.
    throw new ExpectedFailureError(error.message.startsWith('Bundle growth ') ? error.message : 'Invalid or unavailable reference artifact')
  }
}
if (require.main === module) runCli(main, CLI_SPEC)

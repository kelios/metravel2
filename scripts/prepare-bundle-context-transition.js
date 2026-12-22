#!/usr/bin/env node
'use strict'

// Read-only preparation of reviewed context-transition receipts (#5300).
// Never writes the policy, never builds and never deploys.
const path = require('node:path')
const { parseCliArgs, runCli, UsageError, ExpectedFailureError } = require('./lib/cli-contract')
const { prepareContextTransitions } = require('./lib/bundleGrowthEnrollment')
const CLI_SPEC = {
  name: 'prepare-bundle-context-transition',
  usage: 'node scripts/prepare-bundle-context-transition.js --archive <path> --task <id> --owner <name> --reviewer <name> --reason <text> --base <sha> [--inputs <file,file>] [--env-names <NAME,NAME>]',
  flags: {
    archive: { type:'string', required:true }, task: { type:'int', required:true }, owner: { type:'string', required:true },
    reviewer: { type:'string', required:true }, reason: { type:'string', required:true }, base: { type:'string', required:true },
    inputs: { type:'string' }, 'env-names': { type:'string' },
  },
}
const list = (value) => (value ? String(value).split(',').map(item => item.trim()).filter(Boolean) : [])
function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  const { archive, task, owner, reviewer:reviewedBy, reason, base, inputs, envNames } = args
  if (!/^[a-f0-9]{40}$/.test(base) || owner === reviewedBy) throw new UsageError('Expected a full base commit and a reviewer other than the owner')
  try {
    const receipts = prepareContextTransitions({ root:path.resolve(__dirname,'..'), archive, task, owner, reviewedBy, reason, base, inputs:list(inputs), envNames:list(envNames) })
    console.log(JSON.stringify(receipts,null,2))
  } catch (error) {
    // Never print private context/manifest contents or file system paths on an
    // invalid artifact. Only explicit verification failures are operator-facing.
    throw new ExpectedFailureError(error.message.startsWith('Bundle growth ') ? error.message : 'Invalid or unavailable probe artifact')
  }
}
if (require.main === module) runCli(main, CLI_SPEC)

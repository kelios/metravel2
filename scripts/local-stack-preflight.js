#!/usr/bin/env node
// Готовность локального стека перед первой runtime-пробой (docs/WORKFLOW_OPERATIONS.md §3.0, #3846).
//   node scripts/local-stack-preflight.js                         # localhost:8000 + .env
//   node scripts/local-stack-preflight.js --api http://127.0.0.1:8010
const { inspectLocalStack } = require('./local-stack-preflight-lib')

const apiIndex = process.argv.indexOf('--api')
const apiUrl = apiIndex > 0 ? process.argv[apiIndex + 1] : undefined

inspectLocalStack({ apiUrl }).then(({ apiUrl: target, errors, notes }) => {
  for (const note of notes) console.log(`- ${note}`)
  if (errors.length > 0) {
    console.error(`Local stack preflight FAILED (${target}):`)
    for (const error of errors) console.error(`- ${error.code}: ${error.detail}`)
    process.exitCode = 1
    return
  }
  console.log(`Local stack preflight OK (${target})`)
}, error => {
  console.error(`Local stack preflight crashed: ${error.message}`)
  process.exitCode = 1
})

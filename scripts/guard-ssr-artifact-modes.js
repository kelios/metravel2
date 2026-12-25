#!/usr/bin/env node
'use strict'

const fs = require('node:fs')
const path = require('node:path')

// rsync -a preserves permissions. A locally readable candidate is not enough:
// the host serves it as different uids. Check only the fresh candidate, never
// chmod it or the existing immutable same-SHA release (which has its own seal).
function assertSsrArtifactModes(candidate) {
  function visit(file, relative) {
    const stat = fs.lstatSync(file)
    // The existing artifact/path validation governs symlinks. Their permission
    // bits do not determine access; the regular target is checked in this tree.
    if (stat.isSymbolicLink()) return
    const required = stat.isDirectory() ? 0o005 : stat.isFile() ? 0o004 : 0
    if (required && (stat.mode & required) !== required) {
      throw new Error(`SSR candidate is not accessible to serving uids: ${relative} (mode ${(stat.mode & 0o777).toString(8)})`)
    }
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(file)) visit(path.join(file, name), path.join(relative, name))
    }
  }
  visit(candidate, '.')
}

if (require.main === module) {
  try {
    assertSsrArtifactModes(process.argv[2])
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
module.exports = { assertSsrArtifactModes }

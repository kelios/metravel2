#!/usr/bin/env node
// #4518/#5368: exact isolated public receiver approved by the edge contract.
const fs = require('fs')
const path = require('path')
const { createHash } = require('crypto')

const RECEIVER = path.join('map-share-v2', 'receiver.html')
const EXPECTED_SHA256 = '8ab99328f182e016bae35c34baeaf591e4af328b458788af2240994db2ed240d'

function assertMapShareV2Artifact(distDir) {
  const root = fs.realpathSync(distDir)
  const target = path.join(root, RECEIVER)
  if (!fs.lstatSync(target).isFile() || fs.realpathSync(target) !== target) {
    throw new Error('Isolated v2 receiver is not a regular contained artifact')
  }
  const approved = fs.readFileSync(path.join(__dirname, '..', 'public', RECEIVER))
  const actual = fs.readFileSync(target)
  const hash = createHash('sha256').update(approved).digest('hex')
  if (hash !== EXPECTED_SHA256 || !approved.equals(actual)) {
    throw new Error('Isolated v2 receiver differs from the edge-pinned approved bytes')
  }
  return hash
}

if (require.main === module) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: guard-map-share-v2.js <dist>')
    console.log('Isolated v2 receiver verified:', assertMapShareV2Artifact(process.argv[2]))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

module.exports = { assertMapShareV2Artifact, EXPECTED_SHA256 }

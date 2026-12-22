'use strict'

const fs = require('fs')
const { spawn } = require('child_process')
const { constants } = require('os')

const reportPath = 'jest-results.json'
const logPath = 'jest-full.log'

async function main() {
  // A prior successful report must not conceal a failed or incomplete new run.
  fs.rmSync(reportPath, { force: true })
  const log = fs.openSync(logPath, 'w')
  let logError
  try {
    const child = spawn(process.execPath, [
      require.resolve('jest/bin/jest'),
      '--ci', '--runInBand', '--reporters=default', '--testLocationInResults',
      '--json', `--outputFile=${reportPath}`,
    ], { stdio: ['inherit', 'pipe', 'pipe'] })
    function relay(source, destination) {
      source.on('data', chunk => {
        if (!logError) {
          try {
            // Complete each write: a partial write must not lose log bytes.
            let offset = 0
            while (offset < chunk.length) {
              const length = fs.writeSync(log, chunk, offset, chunk.length - offset)
              if (!length) throw new Error('incomplete log write')
              offset += length
            }
          } catch (error) {
            logError = error
          }
        }
        if (!destination.write(chunk)) {
          source.pause()
          destination.once('drain', () => source.resume())
        }
      })
    }
    relay(child.stdout, process.stdout)
    relay(child.stderr, process.stderr)
    const { code, signal } = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (code, signal) => resolve({ code, signal }))
    })
    if (logError) console.error(`Cannot write ${logPath}: ${logError.message}`)
    if (signal) {
      console.error(`Jest terminated by ${signal}`)
      return 128 + (constants.signals[signal] || 1)
    }
    if (code !== 0) return code ?? 1
    if (logError) return 1
    const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
    if (report.success !== true) throw new Error('Jest report does not indicate success')
    return 0
  } finally {
    fs.closeSync(log)
  }
}

main().then(code => { process.exitCode = code }).catch(error => {
  console.error(`test:ci: ${error.message}`)
  process.exitCode = 1
})

'use strict'

const {
  acquireQualityGateLock,
  formatQualityGateSkipMessage,
  isQualityGateBusyError,
  resolveQualityGateBusyExitCode,
} = require('./quality-gate-lock')
const { scrubRepoLocationGitEnv } = require('./lib/scrubRepoLocationGitEnv')

module.exports = async function jestQualityGateSetup() {
  // До запуска воркеров: они и все дочерние процессы тестов наследуют это окружение (#3859).
  scrubRepoLocationGitEnv(process.env)
  try {
    const result = acquireQualityGateLock({ name: 'jest' })
    if (!result.reentrant) {
      console.log(`quality-gate-lock: acquired for direct Jest (pid=${process.pid})`)
    }
  } catch (error) {
    if (!isQualityGateBusyError(error)) throw error
    console.log(formatQualityGateSkipMessage(error))
    process.exit(resolveQualityGateBusyExitCode())
  }
}

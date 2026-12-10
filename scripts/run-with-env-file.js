#!/usr/bin/env node
'use strict'

/**
 * Runs a command with the values of a dotenv file in its process environment
 * instead of copying that file over the shared `.env` (#3857, #3849).
 *
 *     node scripts/run-with-env-file.js .env.dev -- npx expo export -p web
 *
 * The shared `.env` in the checkout root is read by every parallel session
 * (Metro, `local:preflight`, `run-backend`); a build that copies `.env.<env>`
 * over it and never restores it leaves the other environment to all of them.
 *
 * Precedence is dotenv's: a key already set in the environment wins over the
 * file, so explicit build settings (`NODE_ENV=dev …` before the command) keep
 * the meaning they had when Expo read the copied `.env`. `EXPO_NO_DOTENV=1`
 * stops Expo from also loading the shared `.env` or a developer's `.env.local`,
 * so the bundle is built from the named file alone, as `build-web-prod.js`
 * does for production.
 *
 * Signals are forwarded to the child, so a caller that stops this process by
 * PID (`build-dev.sh` ends an Expo export that hangs after finishing) stops
 * the command as before.
 */
const fs = require('node:fs')
const { spawn } = require('node:child_process')

const USAGE = 'Usage: node scripts/run-with-env-file.js <env-file> -- <command> [args...]'
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/

function parseEnvFile(filePath) {
  const vars = {}
  if (!fs.existsSync(filePath)) return vars
  const content = fs.readFileSync(filePath, 'utf8')
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key) vars[key] = value
  }
  return vars
}

function buildChildEnv(fileVars, baseEnv = process.env) {
  const env = { ...baseEnv }
  for (const [key, value] of Object.entries(fileVars)) {
    if (!ENV_KEY.test(key)) continue
    if (!Object.prototype.hasOwnProperty.call(env, key)) env[key] = value
  }
  env.EXPO_NO_DOTENV = '1'
  return env
}

function main(argv) {
  const separator = argv.indexOf('--')
  const envFile = argv[0]
  const command = separator === -1 ? [] : argv.slice(separator + 1)
  if (separator !== 1 || !envFile || command.length === 0) {
    console.error(USAGE)
    return process.exit(2)
  }
  if (!fs.existsSync(envFile)) {
    console.error(`run-with-env-file: ${envFile} not found`)
    return process.exit(1)
  }

  const child = spawn(command[0], command.slice(1), {
    stdio: 'inherit',
    env: buildChildEnv(parseEnvFile(envFile)),
  })
  const forward = (signal) => () => {
    if (child.exitCode === null && child.signalCode === null) child.kill(signal)
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, forward(signal))

  child.on('error', (error) => {
    console.error(`run-with-env-file: cannot start ${command[0]}: ${error.message}`)
    process.exit(127)
  })
  child.on('exit', (code, signal) => {
    if (signal) {
      process.removeAllListeners(signal)
      process.kill(process.pid, signal)
      return
    }
    process.exit(code === null ? 1 : code)
  })
}

if (require.main === module) main(process.argv.slice(2))

module.exports = { parseEnvFile, buildChildEnv }

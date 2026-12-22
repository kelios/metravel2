/** @jest-environment node */
import { spawnSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'

const source = path.resolve(__dirname, '../../scripts/run-jest-ci.js')
const fixtureRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ci-jest-status-'))
const roots: string[] = []
function run(childCode: string, prepare?: (root: string) => void) {
  const root = fixtureRoot()
  roots.push(root)
  const script = path.join(root, 'run-jest-ci.js')
  fs.copyFileSync(source, script)
  fs.mkdirSync(path.join(root, 'node_modules/jest/bin'), { recursive: true })
  fs.writeFileSync(path.join(root, 'node_modules/jest/bin/jest.js'), childCode)
  prepare?.(root)
  const result = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8' })
  return { root, ...result }
}
const report = "require('fs').writeFileSync('jest-results.json', JSON.stringify({success:true}))"
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true })
})

test('npm CI command preserves image guard and invokes status-aware runner', () => {
  const { scripts } = require('../../package.json')
  expect(scripts['test:ci']).toBe('npm run check:image-architecture && node scripts/run-jest-ci.js')
})
test('successful child preserves exact Jest args and both output channels', () => {
  const result = run(`console.log(JSON.stringify(process.argv.slice(2))); console.error('stderr-marker'); ${report}`)
  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout.trim())).toEqual(['--ci','--runInBand','--reporters=default','--testLocationInResults','--json','--outputFile=jest-results.json'])
  expect(result.stderr).toContain('stderr-marker')
  const log = fs.readFileSync(path.join(result.root, 'jest-full.log'), 'utf8')
  expect(log).toContain('stderr-marker')
  expect(log).toContain('--outputFile=jest-results.json')
})
test('assertion failure retains Jest exit and diagnostics', () => {
  const result = run("console.error('FAIL assertion'); require('fs').writeFileSync('jest-results.json','{\"success\":false}'); process.exitCode = 7")
  expect(result.status).toBe(7)
  expect(fs.readFileSync(path.join(result.root, 'jest-full.log'), 'utf8')).toContain('FAIL assertion')
  expect(JSON.parse(fs.readFileSync(path.join(result.root, 'jest-results.json'), 'utf8')).success).toBe(false)
})
test('child signal termination fails CI', () => {
  const result = run("process.kill(process.pid,'SIGTERM')")
  expect(result.status).toBe(143)
  expect(result.stderr).toContain('SIGTERM')
})
test('stale JSON cannot make missing fresh output pass', () => {
  const result = run("console.log('no report')", root => fs.writeFileSync(path.join(root, 'jest-results.json'), '{"success":true}'))
  expect(result.status).not.toBe(0)
  expect(fs.existsSync(path.join(result.root, 'jest-results.json'))).toBe(false)
})
test('malformed report cannot pass', () => {
  expect(run("require('fs').writeFileSync('jest-results.json','bad json')").status).not.toBe(0)
})
test('inaccessible log path fails before launching child', () => {
  const result = run(report, root => fs.mkdirSync(path.join(root, 'jest-full.log')))
  expect(result.status).not.toBe(0)
  expect(fs.existsSync(path.join(result.root, 'jest-results.json'))).toBe(false)
})

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { makeTempDir, removeDir, runNodeCli } from './cli-test-utils'

const guard = path.resolve('scripts/guard-bundle-budget.js')
const name = 'index:quests-country'
const filename = 'index-abcdef12.js'
const marker = 'quest-country-fixture'
const payload = createHash('shake256', { outputLength: 4000 }).update('named owner fixture').digest('base64')

function chunk(length: number, registrations: number, shuffled = false) {
  const modules = Array.from({ length: registrations }, (_, index) => {
    const id = shuffled ? (137 + index * 271) % 9000 + 1000 : 1000 + index
    const dependency = shuffled ? (166 + (index + 1) * 87) % 9000 + 1000 : 1001 + index
    return `__d(function(){},${id},[${dependency}]);`
  })
  return `globalThis.fixture='${marker}:${payload.slice(0, length)}';` + modules.join('')
}

function fixture() {
  const root = makeTempDir('bundle-named-jitter-')
  const js = path.join(root, 'js')
  const config = path.join(root, 'budget.json')
  const contract = path.join(root, 'contract.test.ts')
  const rows: Record<string, Record<string, unknown>> = {
    [name]: { marker, maxBrotliKB: 2.5, brotliJitterBytes: 32 },
  }
  const maxRequestsByRoute = { 'index.html': 1 }
  fs.mkdirSync(js)
  fs.writeFileSync(path.join(root, 'index.html'), `<script src="/_expo/static/js/web/${filename}"></script>`)
  fs.writeFileSync(contract, '// bundle-budget-sync:eager-requests:start\n// {"maxRequests":1,"maxRequestsByRoute":{"index.html":1}}\n// bundle-budget-sync:eager-requests:end\n')
  const write = (source: string) => fs.writeFileSync(path.join(js, filename), source)
  const run = (...args: string[]) => {
    fs.writeFileSync(config, JSON.stringify({
      tolerancePct: 5, chunks: rows, eager: { maxRequests: 1, maxRequestsByRoute, htmlRoutes: true },
    }))
    return runNodeCli([guard, ...args], {
      BUNDLE_BUDGET_JS_DIR: js,
      BUNDLE_BUDGET_HTML_DIR: root,
      BUNDLE_BUDGET_CONFIG: config,
      BUNDLE_BUDGET_CONTRACT_TEST: contract,
    })
  }
  return { config, root, rows, write, run }
}

describe('named Brotli allowance', () => {
  let f: ReturnType<typeof fixture>
  beforeEach(() => { f = fixture() })
  afterEach(() => { removeDir(f.root) })

  it('passes two files that differ only by Metro IDs and preserves the actual 20-byte difference', () => {
    const measurements = [false, true].map((shuffled) => {
      f.write(chunk(3440, 6, shuffled))
      const result = f.run('--fail', '--json')
      expect(result.status).toBe(0)
      const output = JSON.parse(result.stdout)
      expect(output.warnings ?? []).toEqual([])
      return output.diagnostic_report.measurements.named[name]
    })
    expect(measurements[0].raw).toBe(measurements[1].raw)
    expect(measurements.map(({ brotli }) => brotli)).toEqual([2694, 2714])

    delete f.rows[name].brotliJitterBytes
    const result = f.run('--fail', '--json')
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout).diagnostic_report.warnings).toEqual([
      expect.objectContaining({ label: `${name} (brotli)`, actual: 2714, limit: 2713, policy: 'rounded_kib_0.1' }),
    ])
  })

  it('allows 2745 bytes and warns at 2746 with the exact measured bytes and limit', () => {
    f.write(chunk(3448, 24))
    const atLimit = f.run('--fail', '--json')
    expect(atLimit.status).toBe(0)
    expect(JSON.parse(atLimit.stdout).warnings ?? []).toEqual([])
    f.write(chunk(3449, 24))
    const result = f.run('--fail', '--json')
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout).diagnostic_report.warnings).toEqual([{
      label: `${name} (brotli)`, actual: 2746, limit: 2745, unit: 'bytes',
      policy: 'exact_bytes', basis: 'configured_chunks_without_loader_metadata',
    }])
  })

  it.each([null, '32', 0, 2.5, 33])('rejects invalid allowance %p', (value) => {
    f.write(chunk(3440, 6))
    f.rows[name].brotliJitterBytes = value
    const result = f.run('--fail')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('brotliJitterBytes must be an integer from 1 to 32')
  })

  it('requires a marker-backed KiB row', () => {
    f.write(chunk(3440, 6))
    f.rows.entry = f.rows[name]
    delete f.rows[name]
    expect(f.run('--fail').stderr).toContain('requires a named owner with maxBrotliKB')
    f.rows[name] = { ...f.rows.entry, maxBrotliBytes: 2745 }
    delete f.rows.entry
    expect(f.run('--fail').stderr).toContain('requires a named owner with maxBrotliKB')
  })

  it('retains the KiB pin and allowance when updating and refuses to drop the owner', () => {
    f.write(chunk(3449, 24))
    const result = f.run('--update')
    expect(result.status).toBe(0)
    expect(JSON.parse(fs.readFileSync(f.config, 'utf8')).chunks[name]).toMatchObject({
      marker, maxBrotliKB: 2.5, brotliJitterBytes: 32,
    })
    f.write('globalThis.fixture=true;')
    const missing = f.run('--update')
    expect(missing.status).toBe(1)
    expect(missing.stderr).toContain(`named Brotli budget missing from build: ${name}`)
  })
})

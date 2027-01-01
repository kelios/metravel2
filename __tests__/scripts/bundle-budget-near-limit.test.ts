import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { makeTempDir, removeDir, runNodeCli } from './cli-test-utils'

/**
 * #4309: чанк сайдбара статьи стоял в 6 Б gzip от порога и покраснел на 1 Б от
 * чужого модуля — перенумерация ID Metro меняет сжатие того же кода. Страж
 * называет такие строки заранее, пока выкат зелёный; нарушением это не считает.
 */
const guard = path.resolve('scripts/guard-bundle-budget.js')
const name = 'index:near-limit-fixture'
const filename = 'index-abcdef12.js'
const marker = 'near-limit-fixture'
const payload = createHash('shake256', { outputLength: 4000 }).update('near limit fixture').digest('base64')
// maxGzipKB 1 при допуске 5 % проверяется как 1.1 KiB: проходят файлы до 1177 Б.
const LIMIT_BYTES = 1177

const source = (length: number) => `globalThis.fixture='${marker}:${payload.slice(0, length)}';__d(function(){},1000,[1001]);`
// Тот же уровень сжатия, что у стража (scripts/lib/compressedSizes: gzipSync по умолчанию).
const gzipOf = (length: number) => zlib.gzipSync(source(length)).length

function lengthWithBytesLeft(min: number, max: number) {
  for (let length = 900; length < 1700; length += 1) {
    const left = LIMIT_BYTES - gzipOf(length)
    if (left >= min && left <= max) return length
  }
  throw new Error(`no fixture length leaves ${min}–${max} B`)
}

function fixture() {
  const root = makeTempDir('bundle-near-limit-')
  const js = path.join(root, 'js')
  const config = path.join(root, 'budget.json')
  const contract = path.join(root, 'contract.test.ts')
  fs.mkdirSync(js)
  fs.writeFileSync(path.join(root, 'index.html'), `<script src="/_expo/static/js/web/${filename}"></script>`)
  fs.writeFileSync(contract, '// bundle-budget-sync:eager-requests:start\n// {"maxRequests":1,"maxRequestsByRoute":{"index.html":1}}\n// bundle-budget-sync:eager-requests:end\n')
  fs.writeFileSync(config, JSON.stringify({
    tolerancePct: 5,
    chunks: { [name]: { marker, maxGzipKB: 1 } },
    eager: { maxRequests: 1, maxRequestsByRoute: { 'index.html': 1 }, htmlRoutes: true },
  }))
  const write = (length: number) => fs.writeFileSync(path.join(js, filename), source(length))
  const run = (...args: string[]) => runNodeCli([guard, ...args], {
    BUNDLE_BUDGET_JS_DIR: js,
    BUNDLE_BUDGET_HTML_DIR: root,
    BUNDLE_BUDGET_CONFIG: config,
    BUNDLE_BUDGET_CONTRACT_TEST: contract,
  })
  const measuredGzip = () => JSON.parse(run('--fail', '--json').stdout).diagnostic_report.measurements.named[name].gzip as number
  return { root, write, run, measuredGzip }
}

describe('bundle budget: предупреждение о строке у порога', () => {
  let f: ReturnType<typeof fixture>
  beforeEach(() => { f = fixture() })
  afterEach(() => { removeDir(f.root) })

  it('зелёная строка с запасом меньше 32 Б названа с точным остатком и выкат не роняет', () => {
    f.write(lengthWithBytesLeft(4, 20))
    const left = LIMIT_BYTES - f.measuredGzip()
    expect(left).toBeGreaterThanOrEqual(0)
    expect(left).toBeLessThan(32)

    const result = f.run('--fail')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`⚠️ near limit: ${name} (gzip) — ${left} B left`)
    expect(result.stdout).toContain('✓ all budgeted chunks within limits')
  })

  it('различает достаточный запас и превышение порога', () => {
    f.write(lengthWithBytesLeft(40, 60))
    const roomy = f.run('--fail')
    expect(roomy.status).toBe(0)
    expect(roomy.stdout).not.toContain('near limit')
    expect(roomy.stdout).not.toContain('budget warning')

    f.write(lengthWithBytesLeft(-30, -5))
    const over = f.run('--fail')
    expect(over.status).toBe(0)
    expect(over.stdout).toContain(`budget warning — ${name} (gzip)`)
    expect(over.stdout).not.toContain('near limit')
    expect(over.stdout).not.toContain('all budgeted chunks within limits')
  })
})

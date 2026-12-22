import fs from 'fs'
import path from 'path'

import { makeTempDir, removeDir, runCli } from './cli-test-utils'
import { readCanonicalDeploy } from './remote-deploy-test-utils'

const helperPath = path.resolve(process.cwd(), 'scripts/deploy-expo-overlay.sh')

function makeFixture(): { root: string; fresh: string; previous: string } {
  const root = makeTempDir('metravel-expo-overlay-')
  const fresh = path.join(root, 'fresh')
  const previous = path.join(root, 'previous')
  fs.mkdirSync(fresh, { recursive: true })
  fs.mkdirSync(previous, { recursive: true })
  return { root, fresh, previous }
}

function writeFile(
  root: string,
  relativePath: string,
  content: string,
): string {
  const filePath = path.join(root, relativePath)
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content)
  return filePath
}

function ageFile(filePath: string, days: number): void {
  const timestamp = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
  fs.utimesSync(filePath, timestamp, timestamp)
}

// One deploy stamps its whole payload within a single touch pass, so
// `secondsAgo` places a file into the generation of the deploy that ran then.
function writeGenerationFile(
  root: string,
  relativePath: string,
  sizeKib: number,
  secondsAgo: number,
): string {
  const filePath = writeFile(root, relativePath, 'x'.repeat(sizeKib * 1024))
  const timestamp = new Date(Date.now() - secondsAgo * 1000)
  fs.utimesSync(filePath, timestamp, timestamp)
  return filePath
}

function listFiles(root: string, prefix = ''): string[] {
  return fs
    .readdirSync(path.join(root, prefix), { withFileTypes: true })
    .flatMap((entry) => {
      const relativePath = path.join(prefix, entry.name)
      return entry.isDirectory() ? listFiles(root, relativePath) : [relativePath]
    })
    .sort()
}

function runOverlay(
  fresh: string,
  previous: string,
  days = 14,
  budgetMb: number | '' = '',
): string {
  const result = runCli(
    'bash',
    [helperPath, fresh, previous, String(days), String(budgetMb)],
  )

  if (result.status !== 0) {
    throw new Error(
      `overlay helper failed (${result.status}): ${result.stderr || result.stdout}`,
    )
  }

  return result.stdout
}

// The live tree as the next deploy finds it: `shared.js` survives into the
// fresh payload, `replaced.js` is what the release being replaced leaves
// behind, and three older generations sit under it.
function makeGenerationFixture(): ReturnType<typeof makeFixture> {
  const fixture = makeFixture()
  writeGenerationFile(fixture.previous, 'js/web/shared.js', 1, 120)
  writeFile(fixture.fresh, 'js/web/shared.js', 'current release')
  writeGenerationFile(fixture.previous, 'js/web/replaced.js', 10, 120)
  writeGenerationFile(fixture.previous, 'js/web/hour-a.js', 300, 3600)
  writeGenerationFile(fixture.previous, 'css/hour-b.css', 300, 3605)
  writeGenerationFile(fixture.previous, 'js/web/two-hours.js', 600, 7200)
  writeGenerationFile(fixture.previous, 'js/web/three-hours.js', 10, 10800)
  return fixture
}

describe('normal deploy Expo overlay retention', () => {
  it('backfills recent JS/CSS but excludes expired and unrelated files', () => {
    const fixture = makeFixture()

    try {
      writeFile(fixture.previous, 'js/web/legacy.js', 'legacy js')
      writeFile(fixture.previous, 'css/legacy.css', 'legacy css')
      const expiredJs = writeFile(
        fixture.previous,
        'js/web/expired.js',
        'expired js',
      )
      const expiredCss = writeFile(
        fixture.previous,
        'css/expired.css',
        'expired css',
      )
      writeFile(fixture.previous, 'js/web/legacy.js.map', 'source map')
      const freshButOld = writeFile(
        fixture.fresh,
        'js/web/current-stale-mtime.js',
        'fresh payload',
      )
      ageFile(expiredJs, 16)
      ageFile(expiredCss, 16)
      ageFile(freshButOld, 16)

      runOverlay(fixture.fresh, fixture.previous)

      expect(
        fs.readFileSync(path.join(fixture.fresh, 'js/web/legacy.js'), 'utf8'),
      ).toBe('legacy js')
      expect(
        fs.readFileSync(path.join(fixture.fresh, 'css/legacy.css'), 'utf8'),
      ).toBe('legacy css')
      expect(fs.existsSync(path.join(fixture.fresh, 'js/web/expired.js'))).toBe(
        false,
      )
      expect(fs.existsSync(path.join(fixture.fresh, 'css/expired.css'))).toBe(
        false,
      )
      expect(
        fs.existsSync(path.join(fixture.fresh, 'js/web/legacy.js.map')),
      ).toBe(false)
      expect(fs.readFileSync(freshButOld, 'utf8')).toBe('fresh payload')
    } finally {
      removeDir(fixture.root)
    }
  })

  it('preserves nested paths with spaces and special characters', () => {
    const fixture = makeFixture()
    const jsPath = "js/web/nested dir/legacy [chunk] $value; #1's.js"
    const cssPath = 'css/themes/(old) theme + contrast & print.css'

    try {
      writeFile(fixture.previous, jsPath, 'nested js')
      writeFile(fixture.previous, cssPath, 'nested css')

      runOverlay(fixture.fresh, fixture.previous)

      expect(fs.readFileSync(path.join(fixture.fresh, jsPath), 'utf8')).toBe(
        'nested js',
      )
      expect(fs.readFileSync(path.join(fixture.fresh, cssPath), 'utf8')).toBe(
        'nested css',
      )
    } finally {
      removeDir(fixture.root)
    }
  })

  it('does not import empty previous-release directories', () => {
    const fixture = makeFixture()
    const oldEmptyDir = path.join(fixture.previous, 'js/web/empty old dir')
    const freshEmptyDir = path.join(fixture.fresh, 'css/empty fresh dir')

    try {
      fs.mkdirSync(oldEmptyDir, { recursive: true })
      fs.mkdirSync(freshEmptyDir, { recursive: true })

      runOverlay(fixture.fresh, fixture.previous)

      expect(
        fs.existsSync(path.join(fixture.fresh, 'js/web/empty old dir')),
      ).toBe(false)
      expect(fs.existsSync(freshEmptyDir)).toBe(true)
    } finally {
      removeDir(fixture.root)
    }
  })

  it('keeps the fresh payload on a path collision', () => {
    const fixture = makeFixture()
    const relativePath = 'js/web/index-collision.js'
    const freshFile = writeFile(fixture.fresh, relativePath, 'current release')

    try {
      writeFile(fixture.previous, relativePath, 'previous release')
      ageFile(freshFile, 16)

      runOverlay(fixture.fresh, fixture.previous)

      expect(fs.readFileSync(freshFile, 'utf8')).toBe('current release')
    } finally {
      removeDir(fixture.root)
    }
  })

  it('uses deployment time for fresh assets so the next deploy retains them', () => {
    const fixture = makeFixture()
    const firstRelease = path.join(fixture.root, 'first-release')
    const secondRelease = path.join(fixture.root, 'second-release')
    const cachedChunk = writeFile(
      firstRelease,
      'js/web/current-cached.js',
      'cached current release',
    )

    try {
      ageFile(cachedChunk, 16)

      runOverlay(firstRelease, fixture.previous)

      expect(fs.statSync(cachedChunk).mtimeMs).toBeGreaterThan(
        Date.now() - 60_000,
      )

      writeFile(secondRelease, 'js/web/next-release.js', 'next release')
      runOverlay(secondRelease, firstRelease)

      expect(
        fs.readFileSync(
          path.join(secondRelease, 'js/web/current-cached.js'),
          'utf8',
        ),
      ).toBe('cached current release')
    } finally {
      removeDir(fixture.root)
    }
  })

  // A warm Metro cache is safe only because every transform input outside
  // Metro's own key is in `cacheVersion` (scripts/lib/metroCacheInputs.js,
  // #2982). The warm cache is opt-in: only deploy-prod.sh, with its fixed
  // worktree path, names a persistent directory; any other prod build and the
  // fallback stay cold (#2013), and both exports share one flag source.
  it('exports cold unless the deploy names a persistent Metro cache', () => {
    const source = readCanonicalDeploy()
    const flags = '${METRO_CACHE_ARGS[@]+"${METRO_CACHE_ARGS[@]}"}'
    expect(source).toContain(`node scripts/build-web-safe.js -p web ${flags} 2>&1 | tee "$EXPORT_LOG"`)
    expect(source).toContain(`node scripts/build-web-safe.js -p web ${flags} --output-dir "$SSR_EXPORT_DIR"`)
    expect(source).not.toMatch(/build-web-safe\.js -p web -c/)
    const prepare = source.slice(source.indexOf('prepare_metro_cache() {'), source.indexOf('\nbuild_env() {'))
    expect(prepare).toMatch(/METRO_CACHE_ARGS=\(-c\)\n {2}if \[\[ -z "\$\{METRAVEL_METRO_CACHE_DIR:-\}" \]\]/)
    expect(prepare).toContain('export EXPO_METRO_CACHE_OUTPUT_DIR="$transform_dir"')
    expect(prepare).toContain('getToolchainRevision(process.cwd())')
    expect(source.indexOf('\n  prepare_metro_cache\n')).toBeLessThan(source.indexOf('METRO_CACHE_ARGS[@]+'))
    expect(fs.readFileSync(path.join(process.cwd(), 'scripts/deploy-prod.sh'), 'utf8'))
      .toContain('export METRAVEL_METRO_CACHE_DIR="$(dirname "$MT")/worktrees/deploy-prod-metro-cache"')
  })

  // The canonical deploy publishes only the SSR release pair (#2766); the
  // overlay of previous chunk generations ships inside the SSR release
  // (scripts/prepare-web-ssr.js) and runs at the backend `stage` step with the
  // limits scripts/web-ssr-publication.sh passes, not in a frontend remote payload.
  it('runs prod media checks from the export on and waits for them before publication', () => {
    const source = readCanonicalDeploy()
    // Prod media checks read the API and media routes, not the released HTML,
    // so they run in the background from the export on (#2013). Local steps after it
    // share the machine-wide budget (#5229), so only the publication waits for them.
    const mediaStart = source.indexOf('\n  start_prod_media_checks\n')
    expect(mediaStart).toBeGreaterThan(-1)
    expect(mediaStart).toBeLessThan(source.indexOf('\nbuild_env "$ENV"\n'))
    const mediaEnd = source.indexOf('\n  finish_prod_media_checks\n')
    expect(mediaEnd).toBeGreaterThan(source.indexOf('\nnode scripts/precompress-static-assets.js'))
    expect(mediaEnd).toBeLessThan(source.indexOf('deploy_prod "$ENV"'))
    // Release checks go ahead of background crawls; a refused check is not a clean one.
    expect(source.indexOf('export METRAVEL_PROD_LANE=deploy')).toBeLessThan(mediaStart)
    expect(source).toMatch(/report_prod_check\(\) \{\n {2}if \[\[ "\$1" == "75" \]\]/)
    expect(source.match(/\|\| report_prod_check "\$\?"/g)).toHaveLength(3)
    // The publication never hangs on them: the wait is bounded and an unfinished run is named.
    const finish = source.slice(source.indexOf('MEDIA_CHECKS_WAIT_SECONDS='), source.indexOf('\n# .env общий'))
    const run = runCli('bash', ['-c', `set -Eeuo pipefail; IFS=$'\\n\\t'
MEDIA_CHECKS_LOG="$(mktemp)"; MEDIA_CHECKS_WAIT_SECONDS=1
${finish}
( sleep 30 || true; echo second-check-started ) >"$MEDIA_CHECKS_LOG" 2>&1 &
MEDIA_CHECKS_PID=$!
finish_prod_media_checks
echo "pid=[$MEDIA_CHECKS_PID]"`], { timeoutMs: 15000 })
    expect(run.status).toBe(0)
    expect(run.stdout).toContain('НЕ ЗАКОНЧЕНЫ за 1 с')
    expect(run.stdout).not.toContain('second-check-started')
    expect(run.stdout).toContain('pid=[]')
    expect(source.indexOf('node scripts/post-deploy-seo-check.js')).toBeGreaterThan(
      source.indexOf('deploy_prod "$ENV"'),
    )
    expect(source).not.toContain('Жду перезапуск app/nginx')
  })
})

// The age window bounds the overlay in days, while its size follows the number
// of deploys inside the window: 97 deploys left 943 MB on a 15 GB disk (#2186).
describe('normal deploy Expo overlay byte budget', () => {
  it('carries whole generations newest first and stops at the first that does not fit', () => {
    const fixture = makeGenerationFixture()

    try {
      const report = runOverlay(fixture.fresh, fixture.previous, 14, 1)

      // 10 KiB + 600 KiB fit into 1 MB; the two-hour generation does not, and
      // the three-hour one stays out although it would fit on its own: a tab
      // of that release also needs the generation that was just refused.
      expect(listFiles(fixture.fresh)).toEqual([
        'css/hour-b.css',
        'js/web/hour-a.js',
        'js/web/replaced.js',
        'js/web/shared.js',
      ])
      expect(
        fs.readFileSync(path.join(fixture.fresh, 'js/web/shared.js'), 'utf8'),
      ).toBe('current release')
      expect(report).toContain('перенесено — поколений 2, файлов 3, 1 МБ')
      expect(report).toContain('отброшено — поколений 2, файлов 2, 1 МБ')
      expect(report).toContain('(предел 1 МБ, срок 14 дн.)')
    } finally {
      removeDir(fixture.root)
    }
  })

  it('always carries the release being replaced, even with a zero budget', () => {
    const fixture = makeGenerationFixture()

    try {
      const report = runOverlay(fixture.fresh, fixture.previous, 14, 0)

      expect(listFiles(fixture.fresh)).toEqual([
        'js/web/replaced.js',
        'js/web/shared.js',
      ])
      expect(report).toContain('перенесено — поколений 1, файлов 1, 0 МБ')
      expect(report).toContain('отброшено — поколений 3, файлов 4, 1 МБ')
    } finally {
      removeDir(fixture.root)
    }
  })

  it('never splits a generation across the budget', () => {
    const fixture = makeFixture()

    try {
      writeGenerationFile(fixture.previous, 'js/web/shared.js', 1, 120)
      writeFile(fixture.fresh, 'js/web/shared.js', 'current release')
      writeGenerationFile(fixture.previous, 'js/web/half-a.js', 600, 3600)
      writeGenerationFile(fixture.previous, 'js/web/half-b.js', 600, 3630)

      const report = runOverlay(fixture.fresh, fixture.previous, 14, 1)

      expect(listFiles(fixture.fresh)).toEqual(['js/web/shared.js'])
      expect(report).toContain('отброшено — поколений 1, файлов 2, 1 МБ')
    } finally {
      removeDir(fixture.root)
    }
  })

  it('keeps the age bound when the budget has room', () => {
    const fixture = makeFixture()

    try {
      writeFile(fixture.previous, 'js/web/recent.js', 'recent')
      ageFile(writeFile(fixture.previous, 'js/web/expired.js', 'expired'), 16)

      runOverlay(fixture.fresh, fixture.previous, 14, 512)

      expect(listFiles(fixture.fresh)).toEqual(['js/web/recent.js'])
    } finally {
      removeDir(fixture.root)
    }
  })

  // A release that stayed live for longer than the age window is still the
  // one open tabs run on until the swap; only what lay under it has expired.
  it('carries the release being replaced even when it is older than the age window', () => {
    const fixture = makeFixture()
    const day = 24 * 60 * 60

    try {
      writeGenerationFile(fixture.previous, 'js/web/live.js', 10, 20 * day)
      writeGenerationFile(fixture.previous, 'js/web/under.js', 10, 30 * day)

      const report = runOverlay(fixture.fresh, fixture.previous, 14, 256)

      expect(listFiles(fixture.fresh)).toEqual(['js/web/live.js'])
      expect(report).toContain('перенесено — поколений 1, файлов 1')
      expect(report).toContain('отброшено — поколений 1, файлов 1')
    } finally {
      removeDir(fixture.root)
    }
  })

  it('keeps every generation of the age window when no budget is given', () => {
    const fixture = makeGenerationFixture()

    try {
      const report = runOverlay(fixture.fresh, fixture.previous)

      expect(listFiles(fixture.fresh)).toEqual([
        'css/hour-b.css',
        'js/web/hour-a.js',
        'js/web/replaced.js',
        'js/web/shared.js',
        'js/web/three-hours.js',
        'js/web/two-hours.js',
      ])
      expect(report).toContain('перенесено — поколений 4, файлов 5, 1 МБ')
      expect(report).toContain('(предел не задан, срок 14 дн.)')
    } finally {
      removeDir(fixture.root)
    }
  })

  // Both bounds are counted from the mtime a chunk got when its release was
  // published. A carried chunk that came out with a fresh mtime would join the
  // generation of the release being replaced and escape both bounds for good.
  it('keeps the deploy stamp and inode of carried chunks', () => {
    const fixture = makeFixture()
    const second = path.join(fixture.root, 'second')
    const third = path.join(fixture.root, 'third')

    try {
      const old = writeGenerationFile(fixture.previous, 'js/web/old.js', 10, 3600)
      const oldStat = fs.statSync(old)
      writeGenerationFile(fixture.previous, 'js/web/live.js', 10, 120)

      writeFile(second, 'js/web/second.js', 'second release')
      runOverlay(second, fixture.previous, 14, 256)
      const carried = fs.statSync(path.join(second, 'js/web/old.js'))
      expect(carried.ino).toBe(oldStat.ino)
      expect(Math.floor(carried.mtimeMs / 1000)).toBe(
        Math.floor(oldStat.mtimeMs / 1000),
      )

      // Next deploy, nothing but the replaced release allowed: `old.js` and
      // `live.js` kept their stamps, so they are recognised as older and go.
      writeFile(third, 'js/web/third.js', 'third release')
      runOverlay(third, second, 14, 0)
      expect(listFiles(third)).toEqual(['js/web/second.js', 'js/web/third.js'])
    } finally {
      removeDir(fixture.root)
    }
  })

  // The SSR publisher runs the helper twice over one fresh root: against the
  // previous release and against the asset pointer (#2857). The second pass
  // must stamp nothing the first pass carried: those chunks share inodes with
  // the previous release, so a blanket touch collapsed every generation into
  // the replaced release's and backdated nothing — 538 MB carried past both
  // bounds on prod on 31.10.2026.
  it('does not restamp carried chunks or the previous release on a second pass', () => {
    const fixture = makeFixture()
    const assets = path.join(fixture.root, 'assets')
    const fresh = path.join(fixture.root, 'second')

    try {
      const old = writeGenerationFile(fixture.previous, 'js/web/old.js', 10, 5 * 86400)
      const live = writeGenerationFile(fixture.previous, 'js/web/live.js', 10, 120)
      const oldStamp = Math.floor(fs.statSync(old).mtimeMs / 1000)
      const liveStamp = Math.floor(fs.statSync(live).mtimeMs / 1000)
      writeGenerationFile(assets, 'js/web/asset-only.js', 10, 3 * 86400)
      const own = writeFile(fresh, 'js/web/second.js', 'second release')
      ageFile(own, 30)

      runOverlay(fresh, fixture.previous, 14, 256)
      runOverlay(fresh, assets, 14, 256)

      const stamp = (file: string) => Math.floor(fs.statSync(file).mtimeMs / 1000)
      expect(stamp(path.join(fresh, 'js/web/old.js'))).toBe(oldStamp)
      expect(stamp(path.join(fresh, 'js/web/live.js'))).toBe(liveStamp)
      expect(stamp(old)).toBe(oldStamp)
      expect(stamp(live)).toBe(liveStamp)
      // The payload itself is stamped at publish time, whatever its build mtime.
      expect(Date.now() - fs.statSync(own).mtimeMs).toBeLessThan(60 * 1000)
      expect(listFiles(fresh)).toEqual([
        'js/web/asset-only.js',
        'js/web/live.js',
        'js/web/old.js',
        'js/web/second.js',
      ])

      // The third deploy sees the true ages: only the replaced release stays
      // inside a zero budget.
      const third = path.join(fixture.root, 'third')
      writeFile(third, 'js/web/third.js', 'third release')
      runOverlay(third, fresh, 14, 0)
      expect(listFiles(third)).toEqual(['js/web/second.js', 'js/web/third.js'])
    } finally {
      removeDir(fixture.root)
    }
  })

  // In steady state both passes of the SSR publisher read the same previous
  // release (static/dist and assets-client point at it). The budget is spent
  // per fresh root: the second pass must not carry what the first one dropped.
  it('keeps one budget across two passes over the same previous release', () => {
    const fixture = makeFixture()
    const fresh = path.join(fixture.root, 'fresh-pass')

    try {
      writeGenerationFile(fixture.previous, 'js/web/replaced.js', 100, 60)
      for (let generation = 1; generation <= 6; generation += 1) {
        writeGenerationFile(fixture.previous, `js/web/gen-${generation}.js`, 1024, generation * 3600)
      }
      writeFile(fresh, 'js/web/fresh.js', 'fresh release')

      const first = runOverlay(fresh, fixture.previous, 14, 2)
      // 100 KiB of the replaced release + 1 MiB of gen-1 fit; gen-2 would exceed 2 MB.
      expect(first).toContain('перенесено — поколений 2, файлов 2, 1 МБ')
      const second = runOverlay(fresh, fixture.previous, 14, 2)
      expect(second).toContain('перенесено — поколений 0, файлов 0, 0 МБ')
      expect(second).toContain('ранее перенесено 1 МБ')
      expect(listFiles(fresh)).toEqual([
        'js/web/fresh.js',
        'js/web/gen-1.js',
        'js/web/replaced.js',
      ])
    } finally {
      removeDir(fixture.root)
    }
  })

  // The selection cannot run without perl. Carrying everything instead would
  // bring the unbounded growth back silently, so the helper stops the deploy.
  it('fails closed without perl', () => {
    const fixture = makeFixture()
    const toolBin = path.join(fixture.root, 'tool-bin')

    try {
      writeFile(fixture.previous, 'js/web/legacy.js', 'legacy')
      fs.mkdirSync(toolBin)
      for (const tool of ['bash', 'find', 'touch', 'mkdir', 'mktemp', 'rm', 'cat', 'cpio']) {
        const resolved = runCli('bash', ['-c', `command -v ${tool}`]).stdout.trim()
        fs.symlinkSync(resolved, path.join(toolBin, tool))
      }

      const result = runCli(
        'bash',
        [helperPath, fixture.fresh, fixture.previous, '14', '256'],
        { env: { PATH: toolBin } },
      )

      expect(result.status).toBe(1)
      expect(result.stderr).toContain('perl is required')
      expect(listFiles(fixture.fresh)).toEqual([])
    } finally {
      removeDir(fixture.root)
    }
  })

  it('rejects a budget that is not a whole number', () => {
    const fixture = makeFixture()

    try {
      const result = runCli('bash', [
        helperPath,
        fixture.fresh,
        fixture.previous,
        '14',
        '1.5',
      ])

      expect(result.status).toBe(2)
      expect(result.stderr).toContain('budget-mb must be a non-negative integer')
    } finally {
      removeDir(fixture.root)
    }
  })

  // Production shape: the helper arrives on bash stdin, so its own stdin
  // readers would swallow the rest of the program. The selection must take its
  // list from the pipe and still publish the summary line.
  it('applies the budget when the helper itself arrives on stdin', () => {
    const fixture = makeGenerationFixture()

    try {
      const result = runCli(
        'bash',
        ['-s', '--', fixture.fresh, fixture.previous, '14', '0'],
        { input: fs.readFileSync(helperPath, 'utf8') },
      )

      expect(result.status).toBe(0)
      expect(listFiles(fixture.fresh)).toEqual([
        'js/web/replaced.js',
        'js/web/shared.js',
      ])
      expect(result.stdout).toContain('📊 Overlay старых чанков: перенесено')
    } finally {
      removeDir(fixture.root)
    }
  })
})

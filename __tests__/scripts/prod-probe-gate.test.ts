/** @jest-environment node */
// #5278: временная проба с собственным браузером не запускается на прод.
const fs = require('fs')
const path = require('path')
const { makeTempDir, removeDir, runCli } = require('./cli-test-utils')
const { findRawProdProbe, launchesBrowser } = require('@/scripts/lib/rawBrowserLaunch')

const ROOT = process.cwd()
const RAW = "const { chromium } = require('playwright')\nchromium.launch().then((b) => b.newPage())\n"
const PROD = "const url = 'https://metravel.by/'\n"
let root: string
const put = (name: string, source: string) => {
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
  fs.writeFileSync(path.join(root, name), source)
}
const find = (command: string, cwd = root) => findRawProdProbe({ command, cwd })
beforeEach(() => {
  root = makeTempDir('prod-probe-gate-')
  put('scripts/guard-prod-load-gate.js', '')
})
afterEach(() => removeDir(root))

it('останавливает запуск пробы с собственным браузером на прод', () => {
  put('.codex-temp/raw.cjs', RAW + PROD)
  put('.codex-temp/arg.cjs', RAW)
  put('.codex-temp/lib/open.js', RAW + PROD)
  put('.codex-temp/entry.js', "require('./lib/open')\n")
  const raw = path.join(root, '.codex-temp/raw.cjs')
  expect(find('node .codex-temp/raw.cjs')).toBe(raw)
  expect(find('cd .codex-temp && timeout 60 node raw.cjs')).toBe(raw)
  expect(find('node .codex-temp/arg.cjs https://metravel.by/')).toBe(path.join(root, '.codex-temp/arg.cjs'))
  expect(find('node .codex-temp/entry.js')).toBe(path.join(root, '.codex-temp/lib/open.js'))
  expect(find(`cat > .codex-temp/new.cjs <<'E'\n${RAW}${PROD}E\nnode .codex-temp/new.cjs`)).toBe('команда')
  expect(find(`node - <<'E'\n${RAW}${PROD}E`)).toBe('команда')
  expect(find(`node -e "require('playwright').chromium.launch(); fetch('https://metravel.by')"`)).toBe('команда')
  expect(find('NODE_ENV=x npx tsx --tsconfig tsconfig.json .codex-temp/raw.cjs')).toBe(raw)
})

it('видит путь через переменную и внутри оболочного скрипта', () => {
  put('.codex-temp/x/raw.cjs', RAW + PROD)
  put('.codex-temp/x/local.cjs', RAW)
  put('.codex-temp/x/run.sh', 'set -e\ncd "$(dirname "$0")"\nnode raw.cjs\n')
  put('.codex-temp/x/safe.sh', 'node .codex-temp/x/local.cjs\n')
  put('.codex-temp/x/loop.sh', 'bash .codex-temp/x/loop.sh\n')
  const raw = path.join(root, '.codex-temp/x/raw.cjs')
  for (const command of ['D=.codex-temp/x; node $D/raw.cjs', 'D=.codex-temp/x; node "$D/raw.cjs"', 'D=".codex-temp/x"\nnode "${D}"/raw.cjs',
    'export D=.codex-temp/x && cd $D && node raw.cjs', 'T=.codex-temp; D=$T/x; node $D/raw.cjs', 'D=$(pwd)/.codex-temp/x; node $D/raw.cjs',
    'node $PWD/.codex-temp/x/raw.cjs', 'bash .codex-temp/x/run.sh', 'D=.codex-temp/x; $D/run.sh', 'sh -e ./.codex-temp/x/run.sh']) expect([command, find(command)]).toEqual([command, raw])
  // Значение берётся то, что действует к моменту запуска.
  expect(find('D=.codex-temp/x; node $D/raw.cjs; D=/nowhere')).toBe(raw)
  for (const command of ['D=/nowhere; node $D/raw.cjs', 'node $UNKNOWN_5278/raw.cjs', 'D=.codex-temp/x; cat $D/raw.cjs $D/run.sh',
    'bash .codex-temp/x/safe.sh', 'bash .codex-temp/x/loop.sh']) expect([command, find(command)]).toEqual([command, null])
})

it('пропускает помощник, локальный браузер, чтение файла и файлы репозитория', () => {
  put('.codex-temp/helper.js', "const { openProdProbe } = require('../e2e/prod-probe/prodProbe') // https://metravel.by, playwright\n")
  put('.codex-temp/local.js', `${RAW}const url = 'http://localhost:8085'\n`)
  put('.codex-temp/marked.js', `// browser-local: все запросы подменены\n${RAW}${PROD}`)
  put('.codex-temp/raw.cjs', RAW + PROD)
  put('scripts/tracked.js', RAW + PROD)
  // Правка файла скриптом: пробный код есть в тексте команды, но ничего его не запускает.
  const authoring = `cat > __tests__/x.test.ts <<'E'\n${RAW}${PROD}E\nnpx eslint __tests__/x.test.ts`
  const syntax = `cat > .codex-temp/new.cjs <<'E'\n${RAW}${PROD}E\nnode --check .codex-temp/new.cjs`
  for (const command of [authoring, syntax, 'node --check .codex-temp/raw.cjs', 'node -c .codex-temp/raw.cjs && grep launch .codex-temp/raw.cjs', 'node .codex-temp/helper.js', 'node .codex-temp/local.js', 'node .codex-temp/marked.js', 'cat .codex-temp/raw.cjs',
    'node scripts/tracked.js', 'node .codex-temp/missing.js', 'git status']) expect([command, find(command)]).toEqual([command, null])
})

it('скрипты репозитория из соседнего worktree проходят, его временные пробы — нет', () => {
  put('worktree/scripts/guard-prod-load-gate.js', '')
  put('worktree/scripts/lib/relay.js', RAW + PROD)
  put('worktree/e2e/prod-probe/smoke.js', "require('../../scripts/lib/relay')\n")
  put('worktree/.codex-temp/helper.js', "require('../e2e/prod-probe/smoke')\n")
  put('worktree/.codex-temp/raw.js', RAW + PROD)
  const session = path.join(root, 'main')
  const tree = path.join(root, 'worktree')
  expect(find(`cd ${tree} && node e2e/prod-probe/smoke.js`, session)).toBeNull()
  expect(find(`node ${tree}/.codex-temp/helper.js`, session)).toBeNull()
  expect(find(`node ${tree}/.codex-temp/raw.js`, session)).toBe(path.join(tree, '.codex-temp/raw.js'))
  // Сам помощник этого репозитория: сессия открыта в другом каталоге.
  expect(find(`node ${ROOT}/e2e/prod-probe/smoke.js`, session)).toBeNull()
})

it('слово launch в строке и комментарии запуском не считает', () => {
  expect(launchesBrowser('a.js', "// chromium.launch()\nconst note = 'playwright chromium.launch()'")).toBe(false)
  expect(launchesBrowser('a.js', "import { webkit } from 'playwright'\nawait webkit\n  .launch({})")).toBe(true)
  expect(launchesBrowser('a.py', 'from playwright.sync_api import sync_playwright\np.chromium.launch()')).toBe(true)
})

it.each(['.claude/settings.json', '.codex/hooks.json', '.grok/hooks/board-gates.json'])('хук подключён к командам оболочки в %s', (file) => {
  const entries = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8')).hooks.PreToolUse
  const shell = entries.filter((entry: any) => /^(?:Bash|run_terminal_command)$/.test(entry.matcher))
  expect(shell.some((entry: any) => entry.hooks.some((hook: any) => hook.command.includes('prod-probe-gate')))).toBe(true)
})

it('хук отвечает отказом, а на непонятный ввод молчит', () => {
  put('.codex-temp/raw.cjs', RAW + PROD)
  const run = (input: string, script = '.claude/hooks/prod-probe-gate.mjs', args: string[] = []) => runCli(process.execPath, [path.join(ROOT, script), ...args], {
    input, env: { CLAUDE_PROJECT_DIR: ROOT, GROK_WORKSPACE_ROOT: ROOT },
  })
  const event = JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', cwd: root, tool_input: { command: 'node .codex-temp/raw.cjs' } })
  const denied = run(event)
  expect(denied.status).toBe(0)
  expect(JSON.parse(denied.stdout).hookSpecificOutput).toMatchObject({ permissionDecision: 'deny', permissionDecisionReason: expect.stringContaining('openProdProbe') })
  expect(JSON.parse(run(event, '.grok/hooks/adapt-claude-hook.mjs', ['prod-probe-gate']).stdout).decision).toBe('deny')
  expect(run('не json')).toMatchObject({ status: 0, stdout: '' })
})

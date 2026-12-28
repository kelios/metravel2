/** @jest-environment node */
// #5265: после переключения #4318 `/api/quests/<pk>/` и `/api/quests/by-quest-id/<id>/`
// отвечают 426 клиенту без протокола. Читатель на любом языке скриптов обязан назвать
// протокол (сам или общим загрузчиком) либо стоять в списке ниже с причиной.
import fs from 'fs'
import path from 'path'
import { runCli } from './cli-test-utils'

const ROOT = process.cwd()
const SCRIPTS = path.join(ROOT, 'scripts')

/** Разовые скрипты, не готовые к переключению: docs/features/quests.md → «Не готовы к переключению #4318». */
const NOT_READY = [
  /^migrate-(?!quest-from-file).*\.js$/, /^add-quest-.*\.js$/, /^reorder-quest-.*\.js$/,
  /^(fix-polotsk-quest-points|fix-warsaw-cafe-point|update-warsaw-steps|upload-quest-media-prod)\.js$/,
  /^normalize_quest_covers_prod\.py$/,
]
/** Только PATCH: запись сервер по протоколу не проверяет. */
const WRITE_ONLY = new Set(['apply-quest-patches.js', 'upload-missing-quest-covers-prod.js'])

/** Адрес деталей в коде: подстановка id сразу после `/quests/`, дальше конец адреса или параметры. */
const DETAIL = /quests\/by-quest-id\/|(?:\/api|\bAPI\}|apiBase\}|apiOrigin\}|API_BASE\})\/quests\/(?:\$\{|\{)[^}\n]*\}\/(?=[?`'"])/
const PROTOCOL = /QUEST_PROTOCOL_HEADERS|X-MeTravel-Quest-Protocol|\bfrom export_corpus import\b/

const walk = (directory: string): string[] => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const target = path.join(directory, entry.name)
  if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(target)
  return /\.(js|cjs|mjs|ts|py)$/.test(entry.name) ? [target] : []
})
const withoutComments = (file: string) => {
  const source = fs.readFileSync(file, 'utf8')
  return file.endsWith('.py') ? source.replace(/^\s*#.*$/gm, '') : source.replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, '')
}
const readers = () => walk(SCRIPTS).map((file) => ({ name: path.relative(SCRIPTS, file), code: withoutComments(file) }))
  .filter(({ code }) => DETAIL.test(code))

it('каждый читатель деталей квеста называет протокол клиента', () => {
  const found = readers()
  // Поиск видит известных читателей на всех языках, а не пустой список.
  expect(found.map(({ name }) => name)).toEqual(expect.arrayContaining([
    'lib/questBundles.js', 'lib/questTranslation/api.js', 'ai-index/export.ts', 'books/collect-quest-book-sources.mjs',
    'books/quest-book-freshness.mjs', 'ai-train/export_corpus.py', 'ai-train/sources/site_translations.py',
  ]))
  const offenders = found
    .filter(({ name }) => !WRITE_ONLY.has(name) && !NOT_READY.some((rule) => rule.test(name)))
    .filter(({ code }) => !PROTOCOL.test(code)).map(({ name }) => name)
  expect(offenders).toEqual([])
})

it('выгрузка корпуса отправляет протокол в самом запросе', () => {
  const code = [
    'import io, json, sys',
    `sys.path.insert(0, ${JSON.stringify(path.join(SCRIPTS, 'ai-train'))})`,
    'import export_corpus as e',
    'seen = []',
    'def fake(req, timeout=0):',
    ' seen.append(dict(req.header_items())); return io.BytesIO(b"{}")',
    'e.urllib.request.urlopen = fake',
    'e.get("http://127.0.0.1:9/api/quests/7/?lang=ru", 0)',
    'print(json.dumps({k.lower(): v for k, v in seen[0].items()}))',
  ].join('\n')
  const result = runCli('python3', ['-I', '-c', code])
  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout)).toMatchObject({ 'x-metravel-quest-protocol': '2' })
})

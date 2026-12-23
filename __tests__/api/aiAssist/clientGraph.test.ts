/**
 * Страж состава сборки сайта: что из `api/aiAssist/` экран ассистента грузит в браузер (#4262).
 *
 * `api/aiAssist/` — общий код экрана и службы `/ai/ask`. Metro неиспользуемые экспорты не отбрасывает: модуль,
 * до которого дошёл импорт экрана, попадает в чанк целиком со всеми своими импортами. Так в сборку с
 * включённым ассистентом приехал служебный разбор: экран вызывал одну функцию `detectPlanIntent` и через неё
 * тянул условия подбора, газеттир стран, сводку посетителя, фильтр тем и справку о сайте — 15 модулей,
 * 106,8 КБ кода (39,0 КБ gzip) при превышении потолка TOTAL (gzip) на 51,5 КБ (замер на `444152f83`).
 *
 * Здесь граф импортов считается от кода приложения: какие модули `api/aiAssist/` достижимы из экрана. Список
 * разрешённых закрыт, список служебных — явный. Новый модуль зоны обязан встать в один из двух списков, а
 * служебный модуль в графе экрана — ошибка: правило выносится в узкий модуль (как `questionTime.ts`,
 * `ownPlacesIntent.ts`, `placePrepositions.ts`, `placeRegions.ts`), а не подключается целиком.
 *
 * Байты считает `npm run guard:bundle-budget:variants` (сборка с флагом и без); этот тест ловит причину до сборки.
 */
import fs from 'node:fs'
import path from 'node:path'

const repoRoot = path.resolve(__dirname, '../../..')
const ZONE = 'api/aiAssist'
/** Корни кода приложения — те же, что у сборочного контракта AI-фич (`aiFeatureBuildGate.test.ts`). */
const APP_ROOTS = ['app', 'components', 'screens', 'hooks', 'context', 'utils', 'stores', 'api', 'constants']

/**
 * Модули, которые экран грузит в браузер. Добавить сюда модуль — значит добавить его код в сборку сайта:
 * сначала замер `npm run guard:bundle-budget:variants`, потом строка здесь.
 */
const CLIENT_MODULES = [
  'askAuth', // токен вошедшего для `/ai/ask`
  'askProvider', // клиент `/ai/ask`
  'askStreamState', // проверяемый автомат состояния клиентского потока ответа
  'authorDraft', // клиент черновика автора (ленивый импорт под флагом)
  'linkKey', // ссылки ответа → карточки
  'ownPlacesIntent', // «мои планы», «из сохранённого» — такой вопрос не план по дням
  'placePrepositions', // слова с заглавной после предлога
  'placeRegions', // части света, «весь мир», уточнения
  'placeWords', // нижний слой разбора места: слова вопроса и закрытый список окончаний
  'planIntent', // «вопрос или план» — решает экран
  'planProvider', // клиент `/ai/plan`
  'policy', // лимиты и длины
  'questAudience', // аудитория квеста в карточке страницы
  'questionPlace', // место вопроса без карточек
  'questionTime', // число дней и месяц в вопросе
  'sourceCard', // карточка страницы (`?source=`)
  'sourceFacts', // запись и строка фактов карточки
  'sourceRef', // разбор `?source=type:id`
  'sse', // чтение потока ответа
  'trailFacts', // подписи маршрутов мира
  'types',
] as const

/** Служебные модули: их читает только служба `/ai/ask` (`scripts/ai-assist/`), в сборке сайта их быть не должно. */
const SERVICE_ONLY_MODULES = [
  'pageSources', // режим страницы: уводит ли вопрос со страницы, порядок карточек
  'placeAliases', // написания городов
  'placeContextWords', // слова вокруг названия в тексте карточки
  'placeCountries', // страны на пяти языках, части света по коду и по точке
  'promptPlace', // место против карточек и газеттира
  'questionConditions', // условия подбора и их сверка с фактами карточки
  'retrievalQuery', // запрос подбора и вид материала
  'serviceIntent', // вопросы о самом сайте
  'sourceSuperlative', // «самый короткий», «где меньше точек»
  'topicGate', // фильтр тем
  'visitorContext', // сводка вошедшего посетителя
] as const

const listSources = (dir: string): string[] => {
  const abs = path.join(repoRoot, dir)
  if (!fs.existsSync(abs)) return []
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((entry) => {
    const rel = path.posix.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listSources(rel)
    return /\.(?:tsx?|jsx?)$/.test(entry.name) && !/\.d\.ts$/.test(entry.name) ? [rel] : []
  })
}

/** Код без комментариев: имена модулей в описаниях — не импорт. */
const codeOf = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/**
 * Импорты значений файла: `import … from`, `export … from`, `import '…'`, `import()` и `require()`.
 * Импорт типов (`import type`, `export type`, все имена с `type`, `typeof import()`) в сборку не попадает.
 * Импорт без пометки `type` считается импортом значения — с запасом: Babel убрал бы имя, использованное
 * только как тип, но страж не должен зависеть от того, как имя использовано ниже по файлу. Совпадение не
 * переходит через следующее `import` или `export`: иначе `export type { A }` забирал бы импорт под собой и
 * помечал его типом.
 */
const valueImportsOf = (source: string): string[] => {
  const code = codeOf(source)
  const found: string[] = []
  for (const match of code.matchAll(/(?:^|[\n;])\s*(?:import|export)\s+(type\s+)?((?:(?!\b(?:import|export)\b)[^'";])*?)\s*from\s*['"]([^'"]+)['"]/g)) {
    if (match[1]) continue
    const braces = /^\{([\s\S]*)\}$/.exec(match[2].trim())
    const names = braces ? braces[1].split(',').map((name) => name.trim()).filter(Boolean) : []
    if (braces && names.length > 0 && names.every((name) => /^type\s/.test(name))) continue
    found.push(match[3])
  }
  for (const match of code.matchAll(/(?:^|[\n;])\s*import\s*['"]([^'"]+)['"]/g)) found.push(match[1])
  for (const match of code.matchAll(/(typeof\s+)?\b(?:import|require)\(\s*['"]([^'"]+)['"]\s*\)/g)) if (!match[1]) found.push(match[2])
  return found
}

/** Имя модуля зоны, на который указывает импорт из файла `from`; `null` — импорт ведёт не в `api/aiAssist/`. */
const zoneModuleOf = (from: string, specifier: string): string | null => {
  const target = specifier.startsWith('@/') ? specifier.slice(2) : specifier.startsWith('.') ? path.posix.join(path.posix.dirname(from), specifier) : null
  if (!target || path.posix.dirname(target) !== ZONE) return null
  return path.posix.basename(target).replace(/\.tsx?$/, '')
}

const zoneFiles = listSources(ZONE)
const zoneModules = zoneFiles.map((file) => path.posix.basename(file).replace(/\.tsx?$/, '')).sort()
const read = (file: string): string => fs.readFileSync(path.join(repoRoot, file), 'utf8')

/** Модули зоны, которые импортирует файл: модуль → откуда. */
const zoneImportsOf = (file: string): string[] => valueImportsOf(read(file)).flatMap((specifier) => zoneModuleOf(file, specifier) ?? [])

/** Граф экрана: модуль зоны → цепочка импортов от файла приложения до него. */
const clientGraph = (): Map<string, string[]> => {
  const reached = new Map<string, string[]>()
  const queue: Array<{ name: string; chain: string[] }> = []
  for (const file of APP_ROOTS.flatMap(listSources)) {
    if (file.startsWith(`${ZONE}/`)) continue
    for (const name of zoneImportsOf(file)) queue.push({ name, chain: [file] })
  }
  while (queue.length) {
    const { name, chain } = queue.shift()!
    if (reached.has(name)) continue
    const file = zoneFiles.find((candidate) => path.posix.basename(candidate).replace(/\.tsx?$/, '') === name)
    reached.set(name, [...chain, file ?? `${ZONE}/${name} (файла нет)`])
    if (!file) continue
    for (const next of zoneImportsOf(file)) queue.push({ name: next, chain: [...chain, file] })
  }
  return reached
}

describe('состав сборки сайта: экран ассистента не тянет служебные модули (#4262)', () => {
  const graph = clientGraph()

  it('обход не пустой: экран найден и доходит до своих модулей', () => {
    expect(graph.get('planIntent')).toEqual(['components/screens/assistant/useAssistantChat.ts', 'api/aiAssist/planIntent.ts'])
    expect(graph.get('sourceRef')?.[0]).toMatch(/^components\/screens\/assistant\//)
    // Модуль второго шага: место вопроса экран берёт не сам, а через `planIntent.ts`.
    expect(graph.get('questionPlace')).toEqual(['components/screens/assistant/useAssistantChat.ts', 'api/aiAssist/planIntent.ts', 'api/aiAssist/questionPlace.ts'])
    // Ленивый импорт под флагом — тоже ребро графа.
    expect(graph.get('authorDraft')?.[0]).toBe('components/travel/upsert/useAuthorDraft.ts')
  })

  it('каждый модуль зоны стоит ровно в одном списке: клиентский или служебный', () => {
    expect([...CLIENT_MODULES, ...SERVICE_ONLY_MODULES].sort()).toEqual(zoneModules)
    expect(CLIENT_MODULES.filter((name) => (SERVICE_ONLY_MODULES as readonly string[]).includes(name))).toEqual([])
  })

  it('служебных модулей в графе экрана нет', () => {
    // Цепочка импортов в сообщении показывает, какое ребро вернуло модуль в сборку.
    const leaked = SERVICE_ONLY_MODULES.filter((name) => graph.has(name)).map((name) => ({ module: name, chain: graph.get(name) }))
    expect(leaked).toEqual([])
  })

  it('граф экрана — ровно список клиентских модулей', () => {
    expect([...graph.keys()].sort()).toEqual([...CLIENT_MODULES].sort())
  })

  it('клиентский модуль зоны не импортирует значений из `scripts/` и служебных модулей напрямую', () => {
    const edges = CLIENT_MODULES.flatMap((name) => {
      const file = zoneFiles.find((candidate) => path.posix.basename(candidate).replace(/\.tsx?$/, '') === name)!
      const imports = valueImportsOf(read(file))
      const service = imports.flatMap((specifier) => zoneModuleOf(file, specifier) ?? []).filter((target) => (SERVICE_ONLY_MODULES as readonly string[]).includes(target))
      const scripts = imports.filter((specifier) => /(?:^@\/|\/)scripts\//.test(specifier))
      return [...service, ...scripts].map((target) => `${name} → ${target}`)
    })
    expect(edges).toEqual([])
  })

  it('разбор импортов видит значения и пропускает типы', () => {
    expect(valueImportsOf("import { a } from './x.ts'")).toEqual(['./x.ts'])
    expect(valueImportsOf("import { type A, b } from './x'")).toEqual(['./x'])
    expect(valueImportsOf("import Default, { a } from '@/api/aiAssist/x'")).toEqual(['@/api/aiAssist/x'])
    expect(valueImportsOf("import {\n  a,\n  b,\n} from './x.ts'")).toEqual(['./x.ts'])
    expect(valueImportsOf("export { a } from './x.ts'\nexport * from './y.ts'")).toEqual(['./x.ts', './y.ts'])
    expect(valueImportsOf("import './x.ts'")).toEqual(['./x.ts'])
    expect(valueImportsOf("const m = process.env.FLAG ? await import('@/api/aiAssist/x') : null")).toEqual(['@/api/aiAssist/x'])
    expect(valueImportsOf("const m = require('./x')")).toEqual(['./x'])
    expect(valueImportsOf("import type { A } from './x.ts'")).toEqual([])
    expect(valueImportsOf("import { type A, type B } from './x.ts'")).toEqual([])
    expect(valueImportsOf("export type { A } from './x.ts'")).toEqual([])
    expect(valueImportsOf("export type { A }\nexport { a } from './x.ts'")).toEqual(['./x.ts'])
    expect(valueImportsOf("export type A = number\nimport { a } from './x.ts'")).toEqual(['./x.ts'])
    expect(valueImportsOf("let m: typeof import('@/api/aiAssist/x') | null = null")).toEqual([])
    expect(valueImportsOf("// import { a } from './x.ts'\n/** import { b } from './y.ts' */")).toEqual([])
  })

  it('импорт находит модуль зоны по алиасу и по относительному пути', () => {
    expect(zoneModuleOf('components/screens/assistant/useAssistantChat.ts', '@/api/aiAssist/planIntent')).toBe('planIntent')
    expect(zoneModuleOf('api/aiAssist/planIntent.ts', './questionPlace.ts')).toBe('questionPlace')
    expect(zoneModuleOf('api/aiAssist/sourceCard.ts', './sourceFacts')).toBe('sourceFacts')
    expect(zoneModuleOf('api/aiPicks.ts', './aiAssist/policy')).toBe('policy')
    expect(zoneModuleOf('api/aiAssist/policy.ts', '../../constants/aiFormPolicy.ts')).toBeNull()
    expect(zoneModuleOf('api/aiAssist/sourceCard.ts', '@/api/quests')).toBeNull()
    expect(zoneModuleOf('components/Fixture.tsx', 'react')).toBeNull()
  })

  it('служебный модуль, подключённый к экрану, страж называет вместе с цепочкой', () => {
    // Прежняя связь (#4262): `planIntent.ts` читал число дней через разбор условий целиком.
    const before = "import { parseConditions } from './questionConditions.ts'\nimport { detectOwnPlacesQuestion } from './visitorContext.ts'"
    const targets = valueImportsOf(before).flatMap((specifier) => zoneModuleOf('api/aiAssist/planIntent.ts', specifier) ?? [])
    expect(targets).toEqual(['questionConditions', 'visitorContext'])
    expect(targets.every((target) => (SERVICE_ONLY_MODULES as readonly string[]).includes(target))).toBe(true)
  })
})

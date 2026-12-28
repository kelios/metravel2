/** @jest-environment node */
// #3800: перенос принятой правки русского текста в опубликованные переводы словарём фраз.
//
// Патч «нажми «Далее»» → «продолжай маршрут» на 365 точках по желанию делает
// устаревшими ~1100 пар «шаг + локаль». `fix-phrases` меняет фразу перевода по
// словарю локали и публикует без смысловой проверки только при гейте а–д; любое
// нарушение отправляет пару обычным путём (prepare → переводчик → проверяющий).
import { makeTempDir, removeDir } from './cli-test-utils'
import { TOWER_ID, makeBundle, makePolishTranslation, publicBundle, staffStepsPage } from './questTranslate.fixtures'

const fs = require('fs')
const path = require('path')

const { collectUiLabels, sourceFromBundle } = require('@/scripts/lib/questTranslation/task')
const {
  buttonMentions,
  compilePhraseDict,
  indexAcceptedPatch,
  planPhraseFix,
  pythonDumps,
  rawPatternCandidates,
  rawSourceSteps,
  stepSourceHash,
  verifyPhraseFixGate,
} = require('@/scripts/lib/questTranslation/phraseFixes')
const { parseArgs, run } = require('@/scripts/quest-translate')

type Json = Record<string, any>

const CAFE_ID = 73
const PATTERN = { type: 'any', value: '' }
const RU_BEFORE = 'Точка по желанию: передохни в кафе на углу. Когда будешь готов, нажми «Далее».'
const RU_AFTER = 'Точка по желанию: передохни в кафе на углу. Когда будешь готов, продолжай маршрут.'
const PL_BEFORE = 'Punkt opcjonalny: odpocznij w kawiarni na rogu. Gdy będziesz gotowy, naciśnij „Następny”.'
const PL_AFTER = 'Punkt opcjonalny: odpocznij w kawiarni na rogu. Gdy będziesz gotowy, kontynuuj trasę.'

const dictFile = path.join(__dirname, '..', '..', 'scripts', 'lib', 'questTranslation', 'phrase-fixes', '3800.pl.json')
const plDict = compilePhraseDict(JSON.parse(fs.readFileSync(dictFile, 'utf8')))

const cafeStep = (task: string) => ({
  id: CAFE_ID,
  step_id: '3-cafe',
  is_intro: false,
  order: 3,
  title: 'Кафе на углу',
  location: 'Rynek Główny 1',
  story: 'Здесь пьют кофе с XIX века.',
  task,
  hint: null,
  answer_pattern: PATTERN,
  point_role: 'optional',
  poi_info: null,
})

/** Опубликованный русский бандл: демо-квест и точка по желанию с текстом `task`. */
const bundleWith = (task: string) => {
  const bundle = makeBundle() as Json
  return { ...bundle, steps: [...bundle.steps, cafeStep(task)] }
}

const patchEntries = () => [{ quest_id: 'demo-quest', step_db_id: CAFE_ID, step_id: '3-cafe', changes: { task: RU_AFTER }, before: { task: RU_BEFORE } }]

/** Хеш источника, с которого сделан перевод шага: так его считает бэкенд при записи. */
const hashOf = (step: Json) => stepSourceHash(step, rawPatternCandidates(step.answer_pattern)[0])

/** Опубликованный PL-перевод, сделанный с русского текста `madeFrom` (по умолчанию — до патча). */
const acceptedFrom = (bundle: Json, { cafeTask = PL_BEFORE, madeFrom = RU_BEFORE, origin = 'machine' } = {}) => {
  const raw = rawSourceSteps(bundle)
  const translation = makePolishTranslation() as Json
  const steps = translation.steps.map((step: Json) => ({ ...step, source_hash: hashOf(raw.get(step.step_id)) }))
  steps.push({
    step_id: CAFE_ID,
    title: 'Kawiarnia na rogu',
    location: 'Rynek Główny 1',
    story: 'Tu pije się kawę od XIX wieku.',
    task: cafeTask,
    hint: '',
    answer_variants: [],
    poi_opening_hours: '',
    poi_ticket_price: '',
    origin,
    source_hash: hashOf({ ...raw.get(CAFE_ID), task: madeFrom }),
  })
  return { ...translation, status: 'published', steps }
}

const runGate = ({
  bundle = bundleWith(RU_AFTER),
  accepted = acceptedFrom(bundleWith(RU_AFTER)),
  stale = [CAFE_ID],
  dict = plDict,
  mutate = (plan: Json) => plan,
}: Json = {}) => {
  const patchSteps = indexAcceptedPatch(patchEntries()).get('demo-quest')
  const source = sourceFromBundle(bundle)
  const plan = mutate(planPhraseFix({ accepted, patchSteps, dict }))
  const problems = verifyPhraseFixGate({
    locale: 'pl',
    rawSteps: rawSourceSteps(bundle),
    source,
    statusRow: { quest_id: 'demo-quest', state: 'published', missing_step_ids: [], stale_step_ids: stale },
    accepted,
    patchSteps,
    dict,
    plan,
    button: dict.button,
    uiLabels: collectUiLabels({ source, sourceLocale: 'ru', locale: 'pl' }),
  })
  return { plan, problems }
}
const conditions = (problems: string[]) => [...new Set(problems.map((problem) => problem.split(':')[0]))].sort()

describe('хеш источника шага = step_source_hash бэкенда', () => {
  it('json.dumps Python: разделители «, » и «: », кириллица как есть', () => {
    expect(pythonDumps({ type: 'any', value: '' })).toBe('{"type": "any", "value": ""}')
    expect(pythonDumps({ type: 'range', value: { min: 6 } }, true)).toBe('{"type":"range","value":{"min":6}}')
  })

  it('sha256 списка полей совпадает с эталоном, посчитанным Python', () => {
    const step = { title: 'Кафе «Ёж»', location: 'Rynek 1', story: 'История.\nВторая строка', task: 'Точка по желанию: нажми «Далее».', hint: null }
    expect(stepSourceHash(step, '{"type": "any", "value": ""}')).toBe('858bd3ce55e1654794ddb0d73a0c7041eb9825db8068aca63b15555e147d1d78')
  })
})

describe('гейт fix-phrases: публикация без смысловой проверки', () => {
  it('все условия выполнены — гейт пуст, фраза заменена словарём, остальное байт в байт', () => {
    const { plan, problems } = runGate()
    expect(problems).toEqual([])
    const cafe = plan.translation.steps.find((step: Json) => step.step_id === CAFE_ID)
    expect(cafe.task).toBe(PL_AFTER)
    expect(plan.replacements).toEqual([expect.objectContaining({ step_id: CAFE_ID, field: 'task', from: 'naciśnij „Następny”', to: 'kontynuuj trasę' })])
    const untouched = plan.translation.steps.filter((step: Json) => step.step_id !== CAFE_ID)
    expect(untouched).toEqual(acceptedFrom(bundleWith(RU_AFTER)).steps.filter((step: Json) => step.step_id !== CAFE_ID))
  })

  it('а: русский текст шага не равен принятому патчу — обычный путь', () => {
    const edited = bundleWith('Точка по желанию: отдохни. Когда будешь готов, иди дальше.')
    expect(conditions(runGate({ bundle: edited, accepted: acceptedFrom(edited) }).problems)).toEqual(['а'])
  })

  it('а: перевод сделан не с текста before патча (источник менялся ещё чем-то) — обычный путь', () => {
    const accepted = acceptedFrom(bundleWith(RU_AFTER), { madeFrom: 'Точка по желанию. Нажми «Далее».' })
    expect(conditions(runGate({ accepted }).problems)).toEqual(['а'])
  })

  it('б: устаревших шагов больше, чем шагов патча — обычный путь', () => {
    expect(conditions(runGate({ stale: [CAFE_ID, TOWER_ID] }).problems)).toEqual(['б'])
  })

  it('б: шаг патча не устарел — сервер считает пару иной, чем ждёт патч', () => {
    expect(conditions(runGate({ stale: [] }).problems)).toEqual(['б'])
  })

  it('в: фразы нет в словаре — замен 0 при одной убранной кнопке, кнопка осталась (д)', () => {
    const accepted = acceptedFrom(bundleWith(RU_AFTER), { cafeTask: 'Punkt opcjonalny: odpocznij w kawiarni na rogu, a „Następny” wciśnij później.' })
    expect(conditions(runGate({ accepted }).problems)).toEqual(['в', 'д'])
  })

  it('в: замена не на месте записи словаря — подделанный diff не проходит', () => {
    const mutate = (plan: Json) => {
      const cafe = plan.translation.steps.find((step: Json) => step.step_id === CAFE_ID)
      cafe.task = cafe.task.replace('odpocznij', 'zjedz coś')
      return plan
    }
    const { problems } = runGate({ mutate })
    expect(conditions(problems)).toEqual(['в'])
    expect(problems.join('\n')).toContain('обратной подстановки')
  })

  it('в: ручной перевод (origin: human) не трогается — обычный путь', () => {
    const accepted = acceptedFrom(bundleWith(RU_AFTER), { origin: 'human' })
    const { plan, problems } = runGate({ accepted })
    expect(plan.replacements).toEqual([])
    expect(conditions(problems)).toEqual(['в', 'д'])
  })

  it('г: замена добавила структурный отказ (кириллица в польском тексте)', () => {
    const dict = compilePhraseDict({ ...plDict, entries: [{ from: 'naciśnij „Następny”', to: 'продолжай маршрут' }] })
    expect(conditions(runGate({ dict }).problems)).toEqual(['г'])
  })

  it('д: после замены в поле осталась кнопка «Далее» локали', () => {
    const dict = compilePhraseDict({ ...plDict, entries: [{ from: 'naciśnij „Następny”', to: 'kliknij „Następny”' }] })
    expect(conditions(runGate({ dict }).problems)).toEqual(['д'])
  })
})

describe('словари #3800', () => {
  it.each(['be', 'uk', 'pl', 'en'])('%s: записи компилируются, ни одна не зовёт кнопку «Далее»', (locale) => {
    const dict = compilePhraseDict(JSON.parse(fs.readFileSync(dictFile.replace('.pl.', `.${locale}.`), 'utf8')))
    expect(dict.locale).toBe(locale)
    // Патч лежит в репозитории рядом со словарём: .codex-temp чистится, а гейт (а) без него не работает.
    expect(dict.patch).toBe('scripts/lib/questTranslation/phrase-fixes/3800.patch.json')
    expect(fs.existsSync(path.join(process.cwd(), dict.patch))).toBe(true)
    for (const entry of dict.entries) expect(buttonMentions(entry.to, dict.button)).toEqual([])
  })

  it('EN: «tap “Next” and head east» → «head east», «Tap “Next” when you are ready to go on» → «When you are ready, go on»', () => {
    const dict = compilePhraseDict(JSON.parse(fs.readFileSync(dictFile.replace('.pl.', '.en.'), 'utf8')))
    const fix = (text: string) => {
      const accepted = { steps: [{ step_id: 1, origin: 'machine', task: text }] }
      const patchSteps = new Map([[1, { step_id: 's', fields: { task: { before: 'нажми «Далее»', after: '' } } }]])
      return planPhraseFix({ accepted, patchSteps, dict }).translation.steps[0].task
    }
    expect(fix('Then tap “Next” and head east.')).toBe('Then head east.')
    expect(fix('Tap “Next” when you are ready to go on.')).toBe('When you are ready, go on.')
    expect(fix('If you do not want to stop, just press “Next”.')).toBe('If you do not want to stop, just continue along the route.')
  })
})

describe('вызов fix-phrases', () => {
  const cli = (tokens: string[]) => run(parseArgs([...tokens, '--api-url', 'http://127.0.0.1:9', '--token', 'stub']))

  it.each([
    [['fix-phrases', '--locale', 'pl'], 'нужен --dict'],
    [['fix-phrases', '--locale', 'pl', '--dict', 'x.json', '--apply', '--emulate-patch'], '--emulate-patch только для dry-run'],
    [['fix-ui-labels', '--locale', 'pl', '--dict', 'x.json'], '--dict не относится к fix-ui-labels'],
  ])('%j — ошибка вызова', async (tokens, message) => {
    await expect(cli(tokens)).rejects.toThrow(message)
  })
})


describe('fix-phrases #5331 против стаба API', () => {
  const ORIGIN = 'https://stub.test'
  let workDir: string
  let stored: Json
  let gets: number
  let puts: Json[]
  let output: string[]
  let change: string

  const fetchImpl = async (url: string, init: Json = {}) => {
    const { pathname } = new URL(url)
    const respond = (body: unknown) => ({ status: 200, json: async () => body, text: async () => JSON.stringify(body) })
    if (pathname === '/api/user/me/') return respond({ id: 104 })
    if (pathname === '/api/quests/by-quest-id/demo-quest/') return respond(publicBundle(bundleWith(RU_AFTER)))
    if (pathname === '/api/quest-steps/') return respond(staffStepsPage(bundleWith(RU_AFTER)))
    if (pathname === '/api/quests/translations/status/') {
      return respond([{ id: 7, quest_id: 'demo-quest', locale: 'pl', state: 'published', finale: 'ok', missing_step_ids: [], stale_step_ids: [CAFE_ID] }])
    }
    if (pathname !== '/api/quests/7/translations/pl/') throw new Error(`стаб не знает ${pathname}`)
    if (init.method === 'PUT') {
      stored = JSON.parse(String(init.body))
      puts.push(stored)
    } else {
      ++gets
      if ((change === 'stale-before-plan' && gets === 1) || (change === 'stale-before-put' && gets === 2)) {
        stored.steps.find((step: Json) => step.step_id === TOWER_ID).stale = true
      }
      if (change === 'text' && gets === 2) stored.title = 'Nowa nazwa'
    }
    return respond(JSON.parse(JSON.stringify(stored)))
  }

  beforeEach(() => {
    workDir = makeTempDir('phrase-freshness-')
    const patch = path.join(workDir, 'patch.json')
    fs.writeFileSync(patch, JSON.stringify(patchEntries()))
    fs.writeFileSync(path.join(workDir, 'dict.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(dictFile, 'utf8')), patch }))
    stored = acceptedFrom(bundleWith(RU_AFTER))
    gets = 0
    puts = []
    output = []
    change = ''
    jest.spyOn(process.stdout, 'write').mockImplementation((chunk: any) => Boolean(output.push(String(chunk))))
  })
  afterEach(() => {
    jest.restoreAllMocks()
    removeDir(workDir)
  })
  const fix = async () => {
    await run(parseArgs([
      'fix-phrases', '--locale', 'pl', '--dict', path.join(workDir, 'dict.json'), '--apply', '--json',
      '--api-url', ORIGIN, '--token', 'stub', '--work-dir', workDir,
    ]), { testFixture: { origin: ORIGIN, homeDir: workDir, fetchImpl }, tokenSources: { env: {}, homeDir: workDir } })
    return JSON.parse(output.join('')).pairs[0]
  }
  it('публикует только исправленный патч при неизменном переводе', async () => {
    expect(await fix()).toMatchObject({ status: 'fixed' })
    expect(puts).toHaveLength(1)
    expect(puts[0].steps.find((step: Json) => step.step_id === CAFE_ID).task).toBe(PL_AFTER)
  })
  it.each(['stale-before-plan', 'stale-before-put', 'text'])('не пишет при %s', async (scenario) => {
    change = scenario
    expect(await fix()).toMatchObject({ status: 'manual' })
    expect(puts).toEqual([])
  })
})

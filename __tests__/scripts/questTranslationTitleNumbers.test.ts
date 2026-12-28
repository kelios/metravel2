/** @jest-environment node */
// #5271: номер точки рисует интерфейс, из русских названий он убран патчем
// «2. Башня — 82 метра» → «Башня — 82 метра». `fix-title-numbers` срезает тот же
// префикс в названии перевода и публикует пару без смысловой проверки только
// при гейте а–д; любое нарушение отправляет пару обычным путём.
import { makeTempDir, removeDir } from './cli-test-utils'
import { GATE_ID, INTRO_ID, TOWER_ID, makeBundle, makePolishTranslation, publicBundle, staffStepsPage } from './questTranslate.fixtures'

const fs = require('fs')
const path = require('path')

const { runStructuralChecks } = require('@/scripts/lib/questTranslation/checks')
const { collectUiLabels, sourceFromBundle } = require('@/scripts/lib/questTranslation/task')
const { rawPatternCandidates, rawSourceSteps, stepSourceHash } = require('@/scripts/lib/questTranslation/phraseFixes')
const {
  indexTitlePatch,
  loadTitlePatch,
  planTitleNumberFix,
  revertTitleNumbers,
  verifyTitleNumberGate,
} = require('@/scripts/lib/questTranslation/titleNumbers')
const { parseArgs, run } = require('@/scripts/quest-translate')

type Json = Record<string, any>

const RU_GATE = 'Флорианские ворота — страж на рубеже'
const RU_TOWER = 'Башня — 82 метра'
const PL_GATE = 'Brama Floriańska — strażnik na rubieży'
const PL_TOWER = 'Wieża — 82 metry'

/** Опубликованный русский бандл с названиями точек `gate` и `tower`. */
const bundleWith = ({ gate = RU_GATE, tower = RU_TOWER } = {}) => {
  const bundle = makeBundle() as Json
  return {
    ...bundle,
    steps: bundle.steps.map((step: Json) => ({ ...step, title: step.id === GATE_ID ? gate : step.id === TOWER_ID ? tower : step.title })),
  }
}
const NUMBERED = bundleWith({ gate: `1. ${RU_GATE}`, tower: `2. ${RU_TOWER}` })
const STRIPPED = bundleWith()

const patchEntries = () => [
  { quest_id: 'demo-quest', step_db_id: GATE_ID, step_id: '1-gate', before: { title: `1. ${RU_GATE}` }, changes: { title: RU_GATE } },
  { quest_id: 'demo-quest', step_db_id: TOWER_ID, step_id: '2-tower', before: { title: `2. ${RU_TOWER}` }, changes: { title: RU_TOWER } },
]

/** Хеш источника, с которого сделан перевод шага: так его считает бэкенд при записи. */
const hashOf = (step: Json) => stepSourceHash(step, rawPatternCandidates(step.answer_pattern)[0])

/** Опубликованный PL-перевод, сделанный с пронумерованного источника (`madeFrom`). */
const acceptedWith = ({ gate = `1. ${PL_GATE}`, tower = `2. ${PL_TOWER}`, origin = 'machine', madeFrom = NUMBERED }: Json = {}) => {
  const raw = rawSourceSteps(madeFrom)
  const translation = makePolishTranslation() as Json
  const steps = translation.steps.map((step: Json) => ({
    ...step,
    title: step.step_id === GATE_ID ? gate : step.step_id === TOWER_ID ? tower : step.title,
    origin: step.step_id === GATE_ID ? origin : step.origin,
    source_hash: hashOf(raw.get(step.step_id)),
  }))
  return { ...translation, status: 'published', steps }
}

const runGate = ({
  bundle = STRIPPED,
  accepted = acceptedWith(),
  stale = [GATE_ID, TOWER_ID],
  finale = 'ok',
  mutate = (plan: Json) => plan,
}: Json = {}) => {
  const patchSteps = indexTitlePatch(patchEntries()).get('demo-quest')
  const source = sourceFromBundle(bundle)
  const plan = mutate(planTitleNumberFix({ accepted, patchSteps }))
  const problems = verifyTitleNumberGate({
    locale: 'pl',
    rawSteps: rawSourceSteps(bundle),
    source,
    statusRow: { quest_id: 'demo-quest', state: 'published', missing_step_ids: [], stale_step_ids: stale, finale },
    accepted,
    patchSteps,
    plan,
    uiLabels: collectUiLabels({ source, sourceLocale: 'ru', locale: 'pl' }),
  })
  return { plan, problems }
}
const conditions = (problems: string[]) => [...new Set(problems.map((problem) => problem.split(':')[0]))].sort()
const titleOf = (translation: Json, id: number) => translation.steps.find((step: Json) => step.step_id === id).title

describe('русский патч названий', () => {
  it('принимает только срез порядкового префикса', () => {
    const patch = indexTitlePatch(patchEntries()).get('demo-quest')
    expect(patch.get(TOWER_ID)).toEqual({ step_id: '2-tower', before: `2. ${RU_TOWER}`, after: RU_TOWER, number: 2 })
  })

  it.each([
    [{ before: { title: '2. Башня' }, changes: { title: 'Башня над площадью' } }, 'не срез порядкового префикса'],
    [{ before: { title: '1812 год' }, changes: { title: 'год' } }, 'не срез порядкового префикса'],
    [{ before: { title: '2. Башня' }, changes: { title: 'Башня', task: 'Сосчитай' } }, 'меняет только title'],
    [{ changes: { title: 'Башня' } }, 'нет before.title'],
  ])('%j — ошибка файла', (over, message) => {
    expect(() => indexTitlePatch([{ quest_id: 'demo-quest', step_db_id: TOWER_ID, step_id: '2-tower', ...over }])).toThrow(message)
  })

  it('отсутствующий файл патча — ошибка, а не пустой патч', () => {
    expect(() => loadTitlePatch('.codex-temp/нет-такого-патча.json')).toThrow('не найден')
  })
})

describe('гейт fix-title-numbers: публикация без смысловой проверки', () => {
  it('все условия выполнены — гейт пуст, срезан только префикс, остальное байт в байт', () => {
    const accepted = acceptedWith()
    const { plan, problems } = runGate({ accepted })
    expect(problems).toEqual([])
    expect(titleOf(plan.translation, GATE_ID)).toBe(PL_GATE)
    expect(titleOf(plan.translation, TOWER_ID)).toBe(PL_TOWER)
    expect(plan.replacements).toEqual([
      { step_id: GATE_ID, field: 'title', offset: 0, from: '1. ', to: '' },
      { step_id: TOWER_ID, field: 'title', offset: 0, from: '2. ', to: '' },
    ])
    expect(revertTitleNumbers(plan.translation, plan.replacements)).toEqual(accepted)
  })

  it('название, которое по смыслу начинается с числа, срез не трогает', () => {
    const accepted = acceptedWith({ tower: '2. 82 metry nad rynkiem' })
    const { plan, problems } = runGate({ accepted })
    expect(problems).toEqual([])
    expect(titleOf(plan.translation, TOWER_ID)).toBe('82 metry nad rynkiem')
  })

  it('переводчик не перенёс номер — название остаётся, пара проходит', () => {
    const { plan, problems } = runGate({ accepted: acceptedWith({ tower: PL_TOWER }) })
    expect(problems).toEqual([])
    expect(plan.kept).toEqual([TOWER_ID])
    expect(plan.replacements.map((edit: Json) => edit.step_id)).toEqual([GATE_ID])
  })

  it('а: русское название не равно принятому патчу — обычный путь', () => {
    const edited = bundleWith({ tower: 'Башня над рынком — 82 метра' })
    expect(conditions(runGate({ bundle: edited }).problems)).toEqual(['а'])
  })

  it('а: перевод сделан не с названия before патча (источник менялся ещё чем-то)', () => {
    const accepted = acceptedWith({ madeFrom: bundleWith({ gate: `1. ${RU_GATE}`, tower: '2. Башня' }) })
    expect(conditions(runGate({ accepted }).problems)).toEqual(['а'])
  })

  it('б: устаревших шагов больше, чем шагов патча — запись отметила бы их актуальными', () => {
    expect(conditions(runGate({ stale: [GATE_ID, TOWER_ID, 70] }).problems)).toEqual(['б'])
  })

  it('б: шаг патча не устарел — сервер считает пару иной, чем ждёт патч', () => {
    expect(conditions(runGate({ stale: [GATE_ID] }).problems)).toEqual(['б'])
  })

  it('б: финал перевода устарел', () => {
    expect(conditions(runGate({ finale: 'stale' }).problems)).toEqual(['б'])
  })

  it('б: шаг вне патча устарел уже после чтения сводки статуса', () => {
    const accepted = acceptedWith()
    accepted.steps = accepted.steps.map((step: Json) => ({ ...step, stale: step.step_id !== TOWER_ID }))
    expect(conditions(runGate({ accepted }).problems)).toEqual(['б'])
  })

  it('б: финал устарел уже после чтения сводки статуса', () => {
    const accepted = acceptedWith()
    accepted.finale = { ...accepted.finale, stale: true }
    expect(conditions(runGate({ accepted }).problems)).toEqual(['б'])
  })

  it('в: в переводе другой номер, чем убран из источника — не срезается', () => {
    const { plan, problems } = runGate({ accepted: acceptedWith({ tower: `3. ${PL_TOWER}` }) })
    expect(titleOf(plan.translation, TOWER_ID)).toBe(`3. ${PL_TOWER}`)
    expect(conditions(problems)).toEqual(['в', 'г', 'д'])
  })

  it('в: ручной перевод (origin: human) с номером не трогается — обычный путь', () => {
    const { plan, problems } = runGate({ accepted: acceptedWith({ origin: 'human' }) })
    expect(titleOf(plan.translation, GATE_ID)).toBe(`1. ${PL_GATE}`)
    expect(conditions(problems)).toEqual(['в', 'г', 'д'])
  })

  it('в: правка шире префикса — подделанный diff не проходит', () => {
    const mutate = (plan: Json) => {
      const tower = plan.translation.steps.find((step: Json) => step.step_id === TOWER_ID)
      tower.title = 'Wieża Mariacka'
      return plan
    }
    const { problems } = runGate({ mutate })
    expect(conditions(problems)).toEqual(['в'])
    expect(problems.join('\n')).toContain('возврата префиксов')
  })
})

describe('структурная проверка перевода: номер в названии', () => {
  const check = (sourceTitle: string, translatedTitle: string) => {
    const source = sourceFromBundle(bundleWith({ tower: sourceTitle }))
    const translation = acceptedWith({ gate: PL_GATE, tower: translatedTitle })
    const rows = runStructuralChecks({
      task: { locale: 'pl', source, translate_step_ids: [], existing: translation },
      translation,
      uiLabels: collectUiLabels({ source, sourceLocale: 'ru', locale: 'pl' }),
    })
    return rows.find((row: Json) => row.check === 'title_number' && row.step_id === TOWER_ID)
  }

  it('номер в названии перевода при источнике без номера — отказ', () => {
    const row = check(RU_TOWER, `2. ${PL_TOWER}`)
    expect(row.ok).toBe(false)
    expect(row.detail).toContain('номер точки рисует интерфейс')
  })

  it('без номера — зелёный', () => {
    expect(check(RU_TOWER, PL_TOWER).ok).toBe(true)
  })

  it('число по смыслу («82 metry nad rynkiem») — не номер', () => {
    expect(check('82 метра над рынком', '82 metry nad rynkiem').ok).toBe(true)
  })

  it('пока номер стоит в источнике, перевод с номером не отказ: срез идёт парой', () => {
    expect(check(`2. ${RU_TOWER}`, `2. ${PL_TOWER}`).ok).toBe(true)
  })
})

describe('вызов fix-title-numbers', () => {
  const cli = (tokens: string[]) => run(parseArgs([...tokens, '--api-url', 'http://127.0.0.1:9', '--token', 'stub']))

  it.each([
    [['fix-title-numbers', '--locale', 'pl'], 'нужен --patch'],
    [['fix-title-numbers', '--locale', 'pl', '--patch', 'x.json', '--apply', '--emulate-patch'], '--emulate-patch только для dry-run'],
    [['fix-ui-labels', '--locale', 'pl', '--patch', 'x.json'], '--patch не относится к fix-ui-labels'],
  ])('%j — ошибка вызова', async (tokens, message) => {
    await expect(cli(tokens)).rejects.toThrow(message)
  })
})

describe('прогон fix-title-numbers против стаба API', () => {
  const ORIGIN = 'https://stub.test'
  let workDir = ''
  let bundle: Json
  let stored: Json
  let statusStale: number[]
  let beforeGet: ((count: number) => void) | null
  let gets: number
  let puts: Json[]
  let output: string[]

  /** Стаб admin-API: источник, сводка статуса и перевод, который заменяет PUT. */
  const fetchImpl = async (url: string, init: Json = {}) => {
    const { pathname } = new URL(url)
    const respond = (body: unknown) => ({ status: 200, json: async () => body, text: async () => JSON.stringify(body) })
    if (pathname === '/api/user/me/') return respond({ id: 104 })
    if (pathname === '/api/quests/by-quest-id/demo-quest/') return respond(publicBundle(bundle))
    if (pathname === '/api/quest-steps/') return respond(staffStepsPage(bundle))
    if (pathname === '/api/quests/translations/status/') {
      return respond([{ id: 7, quest_id: 'demo-quest', locale: 'pl', state: 'published', finale: 'ok', missing_step_ids: [], stale_step_ids: statusStale }])
    }
    if (pathname !== '/api/quests/7/translations/pl/') throw new Error(`стаб не знает ${pathname}`)
    if (init.method === 'PUT') {
      stored = JSON.parse(String(init.body))
      puts.push(stored)
    }
    if (init.method !== 'PUT') beforeGet?.(++gets)
    return respond(JSON.parse(JSON.stringify(stored)))
  }

  beforeEach(() => {
    workDir = makeTempDir('title-numbers-')
    fs.writeFileSync(path.join(workDir, 'patch.json'), JSON.stringify(patchEntries()))
    bundle = STRIPPED
    stored = acceptedWith()
    statusStale = [GATE_ID, TOWER_ID]
    beforeGet = null
    gets = 0
    puts = []
    output = []
    jest.spyOn(process.stdout, 'write').mockImplementation((chunk: any) => Boolean(output.push(String(chunk))))
  })

  afterEach(() => {
    jest.restoreAllMocks()
    removeDir(workDir)
  })

  const fix = async (...flags: string[]) => {
    output = []
    await run(parseArgs([
      'fix-title-numbers', '--locale', 'pl', '--patch', path.join(workDir, 'patch.json'), '--json', ...flags,
      '--api-url', ORIGIN, '--token', 'stub', '--work-dir', workDir,
    ]), { testFixture: { origin: ORIGIN, homeDir: workDir, fetchImpl }, tokenSources: { env: {}, homeDir: workDir } })
    return JSON.parse(output.join('')).pairs[0]
  }

  it('--emulate-patch до публикации русского патча: пара исправима, записи нет', async () => {
    bundle = NUMBERED
    statusStale = []
    expect((await fix('--emulate-patch')).status).toBe('fixable')
    expect(puts).toEqual([])
  })

  it('--apply публикует перевод без номеров, повторный прогон — clean без записи', async () => {
    expect((await fix('--apply')).status).toBe('fixed')
    expect(puts).toHaveLength(1)
    expect(puts[0].status).toBe('published')
    expect(titleOf(puts[0], GATE_ID)).toBe(PL_GATE)
    expect(titleOf(puts[0], TOWER_ID)).toBe(PL_TOWER)

    statusStale = []
    expect((await fix('--apply')).status).toBe('clean')
    expect(puts).toHaveLength(1)
  })

  it.each(['text', 'stale', 'finale'])('--apply отказывает, если после плана изменился %s', async (change) => {
    beforeGet = (count) => {
      if (count !== 2) return
      if (change === 'text') stored.title = 'Nowa nazwa'
      if (change === 'stale') stored.steps[0].stale = true
      if (change === 'finale') stored.finale.stale = true
    }
    expect(await fix('--apply')).toMatchObject({ status: 'manual', details: [expect.stringContaining('перевод изменился перед записью')] })
    expect(puts).toEqual([])
  })

  it('--apply не пишет пару, где устарел шаг вне патча', async () => {
    stored.steps = stored.steps.map((step: Json) => ({ ...step, stale: step.step_id === INTRO_ID }))
    expect((await fix('--apply')).status).toBe('manual')
    expect(puts).toEqual([])
  })
})

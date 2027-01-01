import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { makeTempDir } from './cli-test-utils'

jest.mock('@/scripts/lib/questEditorBundles', () => ({
  ...jest.requireActual('@/scripts/lib/questEditorBundles'),
  fetchEditorQuestBundles: jest.fn(),
}))
const { fetchEditorQuestBundles } = require('@/scripts/lib/questEditorBundles')
const { buildCommands, parseArgs } = require('@/scripts/quest-gates')
const { preparePrepublish, verifyDrift, verifyPublishedIdentity } = require('@/scripts/lib/questPrepublish')
const { UsageError } = require('@/scripts/lib/cli-contract')

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const api = 'https://catalog.invalid'
const row = { quest_id: 'town-clock', id: 21, city_id: '13', city_name: 'Город', city_alias: 'town', tags: ['walk'] }
const sibling = { ...row, quest_id: 'town-bridge', id: 22 }
const original = {
  quest_id: row.quest_id, city: { name: row.city_name }, meta: { tags: ['walk'] },
  intro: { step_id: 'intro', story: 'Начало' },
  steps: [
    { step_id: 'tower', story: 'До', hint: 'Ключ', poi_info: { fee: 0 }, answer_pattern: { value: 'камень' } },
    { step_id: 'square', story: 'Площадь' },
  ],
  finale: { text: 'Конец' },
}
const bundle = {
  id: 21, quest_id: row.quest_id, city: { id: 13 }, city_alias: 'town', source_locale: 'ru', content_locale: 'ru',
  intro: { ...original.intro, id: 50, is_intro: true },
  finale: { text: 'Конец' },
  steps: [{ id: 51, step_id: 'tower', story: 'До', poi_info: { fee: 0 } }, { id: 52, step_id: 'square', story: 'Площадь' }],
}
const edits = [
  { step_id: 'tower', step_db_id: 51, field: 'story', old: 'До', new: 'После' },
  { step_id: 'tower', step_db_id: 51, field: 'poi_info', old: { fee: 0 }, new: { fee: 1 } },
  { step_id: 'square', step_db_id: 52, field: 'story', old: 'Площадь', new: 'Часы' },
  { step_id: 'finale', step_db_id: null, field: 'text', old: 'Конец', new: 'Финал' },
]
const initial = [original, { ...original, quest_id: sibling.quest_id }]
const candidate = () => [
  { ...original, steps: [{ ...original.steps[0], story: 'После', poi_info: { fee: 1 } }, original.steps[1]].map(
    (step, i) => i ? { ...step, story: 'Часы' } : step,
  ), finale: { text: 'Финал' } },
  initial[1],
]
const temp = path.join(process.cwd(), '.codex-temp')
let dir: string
beforeEach(() => {
  fetchEditorQuestBundles.mockReset()
  dir = makeTempDir('gate-3975-', { root: temp })
})
afterEach(() => fs.rmSync(dir, { recursive: true }))

function fixtures(next: unknown = candidate(), overrides: Record<string, unknown> = {}, previous: unknown = initial) {
  function write(name: string, text: string) {
    fs.writeFileSync(path.join(dir, name), text)
    return hash(text)
  }
  const plan = {
    quest_id: row.quest_id, pk: row.id, locale: 'ru', changes: edits,
    source_sha256: write('original.js', '// comment\nmodule.exports = ' + JSON.stringify(previous) + ';\n'),
    proposed_sha256: write('draft.cjs', 'module.exports = ' + JSON.stringify(next) + '\n'),
    ...overrides,
  }
  const digest = write('plan.json', JSON.stringify(plan))
  const argv = [
    '--source=' + path.join(dir, 'draft.cjs'), '--prepublish-baseline=' + path.join(dir, 'original.js'),
    '--prepublish-plan=' + path.join(dir, 'plan.json'), '--prepublish-plan-sha256=' + digest,
    '--prepublish-city-id=13', '--prepublish-alias=town', '--api-url=' + api,
  ]
  return { argv, args: parseArgs(argv) }
}

describe('предпубликация редактуры', () => {
  it('требует все параметры вместе, корректный digest и один адрес без offline', () => {
    const { argv } = fixtures()
    for (let i = 0; i < 6; i++) expect(() => parseArgs(argv.filter((_, n) => n !== i))).toThrow(UsageError)
    expect(() => parseArgs([...argv, '--offline'])).toThrow(UsageError)
    expect(() => parseArgs(argv.map(s => s.replace(/sha256=.*/, 'sha256=123')))).toThrow(UsageError)
    expect(() => parseArgs(argv.map(s => s.replace(api, api + '/other')))).toThrow(UsageError)
    expect(() => parseArgs(['--audit-published-distance', '--prepublish-alias=town'])).toThrow(UsageError)
  })

  it('не выводит фрагмент ошибочного JSON плана вместе с ответами', () => {
    const { args } = fixtures()
    const invalid = '{"value":"вариант"oops}'
    fs.writeFileSync(args.prepublishPlan, invalid)
    const run = () => preparePrepublish({ ...args, prepublishPlanSha256: hash(invalid) })
    expect(run).toThrow(/^предпубликация: неверный JSON плана$/)
  })

  it('скрывает локальные ответы и вывод дочерних сканов в предпубликации, оставляя вердикты', () => {
    const { printGateResult } = require('@/scripts/quest-gates')
    const log = jest.spyOn(console, 'log').mockImplementation(() => {})
    try {
      printGateResult('шаг 1', false, 'ответ в подсказке', true)
      printGateResult('скан', false, 'exit=1', true, 'вариант')
      printGateResult('скан', true, 'вариант', true)
      expect(log.mock.calls).toEqual([['FAIL :: шаг 1'], ['FAIL :: скан'], ['ok   :: скан']])
      log.mockClear()
      printGateResult('скан', false, 'exit=1', false, 'подробности')
      expect(log.mock.calls).toEqual([['FAIL :: скан :: exit=1'], ['      подробности']])
    } finally { log.mockRestore() }
  })

  it('только prod-drift получает исходник, после публикации весь набор проверяет новую версию', () => {
    const { args } = fixtures()
    const prepublish = preparePrepublish(args)
    expect(prepublish.quests).toEqual(candidate())
    const commands = buildCommands(args.source, { prepublish })
    const plain = buildCommands(args.source)
    expect(commands).toHaveLength(plain.length)
    expect(commands.filter((cmd: { parse?: string }) => cmd.parse === 'baseline-drift')).toHaveLength(1)
    commands.forEach((cmd: { parse?: string, args: string[] }, i: number) => {
      if (cmd.parse === 'baseline-drift') {
        expect(cmd.args).toEqual(['scripts/scan-quest-prod-drift.js', '--source=' + path.relative(process.cwd(), args.prepublishBaseline), '--api-url=' + api, '--json', '--prepublish-sections'])
        expect(plain[i].args).toContain('--source=' + args.source)
      } else {
        expect(cmd).toEqual(plain[i])
        expect(cmd.args.join(' ')).toContain(args.source)
      }
    })
    expect(() => buildCommands(args.source, { prepublish, offline: true })).toThrow()
    expect(() => buildCommands(args.source, { prepublish, scanFiles: [] })).toThrow()
  })

  it.each(['original.js', 'draft.cjs', 'plan.json'])('замена байта в %s до или во время проверки', name => {
    const { args } = fixtures()
    const pre = preparePrepublish(args)
    fs.appendFileSync(path.join(dir, name), ' ')
    expect(() => pre.verify()).toThrow(/SHA-256/)
    expect(() => preparePrepublish(args)).toThrow(/SHA-256/)
  })
  it.each([
    { locale: 'pl' }, { changes: [] }, { changes: edits.slice(1) }, { changes: [...edits, edits[0]] },
    { changes: [{ ...edits[0], old: 'Чужой текст' }, ...edits.slice(1)] },
    { changes: [{ ...edits[0], step_db_id: 53 }, ...edits.slice(1)] },
    { changes: [{ ...edits[0], step_id: 'missing' }, ...edits.slice(1)] },
    { changes: [{ ...edits[0], field: 'answer_pattern' }, ...edits.slice(1)] },
    { changes: [{ ...edits[0], new: edits[0].old }, ...edits.slice(1)] },
    { changes: [...edits.slice(0, 3), { ...edits[3], step_db_id: 54 }] },
  ])('не применяет некорректный план %# даже при верном SHA', plan => {
    expect(() => preparePrepublish(fixtures(candidate(), plan).args)).toThrow()
  })

  it('сверяет весь файл, в том числе соседний квест, порядок, ответ, город и мету', () => {
    const [edited, other] = candidate()
    const variants = [
      [edited], [other, edited], [edited, { ...other, city: { name: 'Чужой' } }],
      [{ ...edited, steps: [...edited.steps].reverse() }, other],
      [{ ...edited, meta: { tags: [] } }, other],
      [{ ...edited, steps: [{ ...edited.steps[0], answer_pattern: {} }, edited.steps[1]] }, other],
    ]
    for (const data of variants) expect(() => preparePrepublish(fixtures(data).args)).toThrow(/весь кандидат/)
    expect(() => preparePrepublish(fixtures(candidate(), {}, [original, original]).args)).toThrow()
  })

  it('отказывает на неполной сверке даже при коде 0', () => {
    const clean = { files: 1, compared: 2, checkedSections: [row.quest_id, sibling.quest_id], rows: [], metaDrift: [], metaKnown: [], staleBaseline: [] }
    const verify = (overrides = {}, status = 0) => verifyDrift({ status, stdout: JSON.stringify({ ...clean, ...overrides }) }, initial)
    expect(() => verify()).not.toThrow()
    expect(() => verify({}, 1)).toThrow()
    expect(() => verifyDrift({ status: 0, stdout: 'broken' }, initial)).toThrow()
    for (const data of [
      { checkedSections: undefined }, { checkedSections: [row.quest_id] },
      { checkedSections: [row.quest_id, row.quest_id] }, { files: 0 }, { compared: 1 }, { rows: null }, { rows: [{ missingOnProd: true }] },
      { rows: [{ onlyLocal: ['step'] }] }, { rows: [{ onlyProd: ['step'] }] },
      { rows: [{ metaUnchecked: true }] }, { rows: [{ drifted: true }] },
      { staleBaseline: [{}] }, { metaDrift: [{}] }, { metaKnown: [{}] }, { metaKnown: undefined },
    ]) expect(() => verify(data)).toThrow()
  })

  it('сверяет story и ID вступления по исходнику даже при правке обычных шагов', async () => {
    const intro = { ...original.intro, story: 'Новый рассказ' }
    const next = [{ ...candidate()[0], intro }, initial[1]]
    const change = { step_id: 'intro', step_db_id: 50, field: 'story', old: original.intro.story, new: intro.story }
    const prepare = (patch = {}) => preparePrepublish(fixtures(next, { changes: [{ ...change, ...patch }, ...edits] }).args)
    const pre = prepare()
    expect(pre.baselineSections.intro).toEqual(original.intro)
    const verify = (published: unknown) => verifyPublishedIdentity(pre, [row, sibling], new Set(['town']), 'test',
      async () => ({ ...bundle, intro: published }))
    await expect(verify(bundle.intro)).resolves.toBeUndefined()
    for (const patch of [{ id: 60 }, { id: 51 }, { story: intro.story }, { step_id: 'other' }]) {
      await expect(verify({ ...bundle.intro, ...patch })).rejects.toThrow()
    }
    for (const patch of [{ step_db_id: 51 }, { step_db_id: 0 }, { field: 'hint' }, { old: 'Чужой текст' }]) {
      expect(() => prepare(patch)).toThrow()
    }
    const extra = [{ ...next[0], intro: { ...intro, hint: 'Лишняя правка' } }, initial[1]]
    expect(() => preparePrepublish(fixtures(extra, { changes: [change, ...edits] }).args)).toThrow()
  })

  it('отказывает, если обычный шаг занимает ключ вступления', () => {
    const collision = { ...original, steps: [{ ...original.steps[0], step_id: 'intro' }] }
    const changes = [{ step_id: 'intro', step_db_id: 51, field: 'story', old: 'До', new: 'После' }]
    const next = { ...collision, steps: [{ ...collision.steps[0], story: 'После' }] }
    expect(() => preparePrepublish(fixtures([next], { changes }, [collision]).args)).toThrow(/step_id/)
  })

  it('требует финал и при правке только шагов', async () => {
    const [edited, other] = candidate()
    const pre = preparePrepublish(fixtures([{ ...edited, finale: original.finale }, other], { changes: edits.slice(0, 3) }).args)
    const verify = (finale: unknown) => verifyPublishedIdentity(pre, [row, sibling], new Set(['town']), 'test',
      async () => ({ ...bundle, finale }))
    await expect(verify(bundle.finale)).resolves.toBeUndefined()
    await expect(verify(null)).rejects.toThrow()
    await expect(verify({})).rejects.toThrow()
  })

  it('отказывает, если в публичном вступлении появилось значение вместо null или наоборот', async () => {
    for (const [before, after] of [['X', null], [null, 'X']]) {
      const intro = { ...original.intro, hint: before }
      const baseline = [{ ...original, intro }, initial[1]]
      const next = [{ ...candidate()[0], intro }, initial[1]]
      const pre = preparePrepublish(fixtures(next, {}, baseline).args)
      await expect(verifyPublishedIdentity(pre, [row, sibling], new Set(['town']), 'test',
        async () => ({ ...bundle, intro: { ...bundle.intro, hint: after } }))).rejects.toThrow(/hint/)
    }
  })

  it('требует текущие ID и alias в каталоге, sitemap и русском бандле', async () => {
    const pre = preparePrepublish(fixtures().args)
    const verify = (data = {}, catalog = [row, sibling], aliases = ['town']) =>
      verifyPublishedIdentity(pre, catalog, new Set(aliases), 'test', async (url: string) => {
        expect(url).toBe(api + '/api/quests/by-quest-id/town-clock/?lang=ru')
        return { ...bundle, ...data }
      })
    await expect(verify()).resolves.toBeUndefined()
    expect(fetchEditorQuestBundles).not.toHaveBeenCalled()
    await expect(verify({}, [row])).rejects.toThrow()
    await expect(verify({}, [row, { ...sibling, tags: [] }])).rejects.toThrow()
    await expect(verify({}, [row, sibling], [])).rejects.toThrow()
    await expect(verify({}, [{ ...row, city_id: '22' }, sibling])).rejects.toThrow()
    await expect(verify({}, [{ ...row, city_alias: 'other' }, sibling])).rejects.toThrow()
    for (const data of [
      { intro: null }, { intro: { ...bundle.intro, step_id: 'other' } },
      { intro: { ...bundle.intro, id: bundle.steps[0].id } },
      { finale: null }, { finale: { text: 'Иная версия' } },
      { steps: [{ ...bundle.steps[0], story: 'Другая версия' }, bundle.steps[1]] },
      { id: 33 }, { city: { id: 99 } }, { city_alias: 'other' }, { content_locale: 'pl' },
      { steps: [...bundle.steps].reverse() }, { steps: bundle.steps.slice(1) },
      { steps: [{ ...bundle.steps[0], id: 61 }, bundle.steps[1]] },
    ]) await expect(verify(data)).rejects.toThrow()
  })
})

describe('предпубликация правила обычного шага', () => {
  const variants = { type: 'exact_any', value: '["камень"]' }
  const free = { type: 'any_text', value: '{"min_length":4}' }
  const change = { step_id: 'tower', step_db_id: 51, field: 'answer_pattern', old: variants, new: free }
  const publicSteps = bundle.steps.map(step => ({ ...step, is_intro: false }))
  const editor = { ...bundle, steps: publicSteps.map((step, i) => ({ ...step, answer_pattern: i ? free : variants })) }

  function prepare(old: unknown = variants, next: unknown = free) {
    const source = (answer_pattern: unknown) => ({
      ...original, steps: [{ ...original.steps[0], answer_pattern }, original.steps[1]],
    })
    return preparePrepublish(fixtures(source(next), { changes: [{ ...change, old, new: next }] }, source(old)).args)
  }

  const verify = (steps: unknown = publicSteps) => verifyPublishedIdentity(
    prepare(), [row], new Set(['town']), 'test', async () => ({ ...bundle, steps }),
  )

  it('проверяет обе замены по одному подтверждённому редакторскому бандлу и текст по публичному', async () => {
    const steps = original.steps.map((step, i) => ({ ...step, answer_pattern: i ? free : variants }))
    const next = [{ ...steps[0], story: 'После', answer_pattern: free }, { ...steps[1], answer_pattern: variants }]
    const changes = [edits[0], change, { ...change, step_id: 'square', step_db_id: 52, old: free, new: variants }]
    const pre = preparePrepublish(fixtures({ ...original, steps: next }, { changes }, { ...original, steps }).args)
    const run = () => verifyPublishedIdentity(pre, [row], new Set(['town']), 'test', async () => ({ ...bundle, steps: publicSteps }))
    fetchEditorQuestBundles.mockResolvedValueOnce([editor])
    await expect(run()).resolves.toBeUndefined()
    expect(fetchEditorQuestBundles).toHaveBeenCalledTimes(1)
    expect(fetchEditorQuestBundles).toHaveBeenCalledWith(api, row.quest_id, { confirm: true })
    fetchEditorQuestBundles.mockResolvedValueOnce([{ ...editor, steps: [editor.steps[0], { ...editor.steps[1], answer_pattern: variants }] }])
    await expect(run()).rejects.toThrow(/old/)
  })

  it('принимает изменение словаря и отклоняет неразрешённые правила с обеих сторон', () => {
    expect(() => prepare(variants, { ...variants, value: '["стена"]' })).not.toThrow()
    for (const bad of [
      null, JSON.stringify(variants), { ...variants, values: ['стена'] }, { ...variants, type: 'any' },
      { ...variants, value: ['стена'] }, { ...variants, value: '[1]' }, { ...variants, value: '[]' },
      { ...variants, value: '[""]' }, { ...variants, value: '["..."]' }, { ...free, value: 'ошибка' },
      { ...free, value: '' }, { ...free, value: '{}' }, { ...free, value: '{"min_length":"4"}' },
      { ...free, value: '{"min_length":3}' }, { ...free, value: '{"min_length":11}' },
      { ...free, value: '{"min_length":4,"extra":1}' },
    ]) {
      expect(() => prepare(bad, free)).toThrow()
      expect(() => prepare(variants, bad)).toThrow()
    }
  })

  it('отказывает на замене правила вступления даже при совпадении исходного значения', () => {
    const source = (answer_pattern: unknown) => ({ ...original, intro: { ...original.intro, answer_pattern } })
    const changes = [{ ...change, step_id: 'intro', step_db_id: 50 }]
    expect(() => preparePrepublish(fixtures(source(free), { changes }, source(variants)).args)).toThrow(/история вступления/)
  })

  it('не читает ключ из публичных данных при отказе редактора или пропуске правила', async () => {
    fetchEditorQuestBundles.mockRejectedValueOnce(new Error('нет прав'))
    await expect(verify(editor.steps)).rejects.toThrow('нет прав')
    for (const result of [[], [editor, editor]]) {
      fetchEditorQuestBundles.mockResolvedValueOnce(result)
      await expect(verify(editor.steps)).rejects.toThrow(/один редакторский бандл/)
    }
    for (const answer_pattern of [undefined, null, JSON.stringify(variants), { ...variants, value: '[ "камень" ]' }]) {
      fetchEditorQuestBundles.mockResolvedValueOnce([{ ...editor, steps: [{ ...editor.steps[0], answer_pattern }, editor.steps[1]] }])
      await expect(verify(editor.steps)).rejects.toThrow(/^предпубликация: поле old изменилось в редакторском правиле$/)
    }
  })

  it('отказывает на расхождении источников даже при том же правиле', async () => {
    const [first, second] = editor.steps
    for (const patch of [
      { id: 22 }, { quest_id: sibling.quest_id }, { city: { id: 22 } }, { city_alias: 'else' },
      { source_locale: 'pl' }, { content_locale: 'pl' }, { steps: [first] }, { steps: [second, first] },
      ...[{ id: 61 }, { step_id: 'other' }, { story: 'Иная версия' }, { is_intro: true }].map(
        data => ({ steps: [{ ...first, ...data }, second] })),
    ]) {
      fetchEditorQuestBundles.mockResolvedValueOnce([{ ...editor, ...patch }])
      await expect(verify()).rejects.toThrow()
    }
    const invalid = { ...first, is_intro: true }
    fetchEditorQuestBundles.mockResolvedValueOnce([{ ...editor, steps: [invalid, second] }])
    await expect(verify([invalid, second])).rejects.toThrow()
  })
})

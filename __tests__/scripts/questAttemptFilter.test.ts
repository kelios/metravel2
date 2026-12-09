// #3834: отчёт трения считает только попытки игроков по актуальной формулировке.
//
// Ложная находка #3802: poznan-goats/katedra «лев/меч/мак» и
// luxembourg-melusina/13-neumunster «с короной» оказались ответами на прежние
// вопросы шагов (сменились 14.11) из QA-сессий. Тест держит три границы:
// попытка до смены вопроса отброшена, тестовая сессия отброшена целиком, а
// агрегат из оставшихся попыток собран по правилам бэкенда answer-stats.
import fs from 'fs'
import { makeTempDir, removeDir } from './cli-test-utils'
import path from 'path'

const {
  DROP_REASON,
  STUB_INPUT_PATTERN_SOURCE,
  SERVICE_ACCOUNT_USER_IDS,
  TEST_ACCOUNT_USER_IDS,
  aggregateAttempts,
  buildAttemptsSql,
  canonicalPattern,
  continuousMedian,
  createGitRevisionResolver,
  filterAttempts,
  isStubInput,
  parseFollowLog,
  parseSinceDays,
  rankTopRejected,
  revisionsFromVersions,
  roundHalfEven,
} = require('@/scripts/lib/questAttemptFilter')
const { EXCLUDED_USER_IDS } = require('@/scripts/quest-funnel')
const {
  buildFilteredInsights,
  parseArgs,
} = require('@/scripts/quest-answer-insights')

const REWRITE_AT = '2026-11-14T19:57:24.000Z'

const attempt = (overrides: Record<string, unknown>) => ({
  quest_id: 19,
  step_key: 'katedra',
  session_key: 'player-1',
  verdict: 'rejected',
  raw_answer: null,
  hint_shown: false,
  elapsed_ms: 1000,
  occurred_at: '2026-11-20T10:00:00Z',
  test_account: false,
  stub_session: false,
  ...overrides,
})

describe('isStubInput — вводы-заглушки QA-прогона', () => {
  it('узнаёт wrong*, test* в любом регистре', () => {
    for (const value of [
      'wrong',
      'wrong2',
      'Wrong 3',
      ' test ',
      'test1',
      'TEST 12',
      'неверный-ответ-2043',
      'Неверный тестовый ответ',
    ]) {
      expect(isStubInput(value)).toBe(true)
    }
  })

  it('не трогает честные ответы, похожие на заглушку', () => {
    for (const value of [
      'тест',
      'testament',
      'wrongful',
      'неверный',
      'ответ',
      'лев',
      '2',
      '',
      null,
    ]) {
      expect(isStubInput(value)).toBe(false)
    }
  })
})

describe('filterAttempts', () => {
  const revisions = { katedra: { at: REWRITE_AT, source: 'git' } }

  it('РЕГРЕССИЯ #3802: попытка до смены вопроса отброшена, после — учтена', () => {
    const before = attempt({
      raw_answer: 'лев',
      occurred_at: '2026-08-22T11:25:41Z',
    })
    const after = attempt({
      raw_answer: '6',
      occurred_at: '2026-11-20T10:00:00Z',
    })
    const { kept, dropped, droppedByStep } = filterAttempts([before, after], {
      revisions,
    })
    expect(kept).toEqual([after])
    expect(dropped[DROP_REASON.STALE_REVISION]).toBe(1)
    expect(droppedByStep.katedra[DROP_REASON.STALE_REVISION]).toBe(1)
  })

  it('шаг без даты смены формулировку не фильтрует', () => {
    const old = attempt({
      step_key: 'zamek',
      occurred_at: '2026-09-01T10:00:00Z',
    })
    expect(filterAttempts([old], { revisions }).kept).toEqual([old])
  })

  it('сессия с заглушкой отброшена целиком, включая осмысленные ответы', () => {
    const qa = [
      attempt({ step_key: 'zamek', session_key: 'qa', raw_answer: 'wrong2' }),
      attempt({ session_key: 'qa', raw_answer: 'меч' }),
      attempt({ session_key: 'qa', verdict: 'accepted', raw_answer: '7' }),
    ]
    const player = attempt({ session_key: 'player-1', raw_answer: '6' })
    const { kept, dropped } = filterAttempts([...qa, player])
    expect(kept).toEqual([player])
    expect(dropped[DROP_REASON.STUB_SESSION]).toBe(3)
  })

  it('пометки базы: сессия служебного аккаунта и заглушка на другом квесте', () => {
    const staffDevice = attempt({ session_key: 'device', test_account: true })
    const stubElsewhere = attempt({
      session_key: 'stub',
      stub_session: true,
      raw_answer: 'лев',
    })
    const { kept, dropped } = filterAttempts([staffDevice, stubElsewhere])
    expect(kept).toEqual([])
    expect(dropped[DROP_REASON.TEST_ACCOUNT]).toBe(1)
    expect(dropped[DROP_REASON.STUB_SESSION]).toBe(1)
  })

  it('e2e-аккаунт узнаётся и по user_id без пометок базы; аккаунт важнее заглушки', () => {
    const rows = [
      attempt({ session_key: 'e2e', user_id: 104, raw_answer: 'wrong' }),
      attempt({ session_key: 'e2e', raw_answer: 'лев' }),
    ]
    const { dropped } = filterAttempts(rows)
    expect(dropped[DROP_REASON.TEST_ACCOUNT]).toBe(2)
    expect(dropped[DROP_REASON.STUB_SESSION]).toBe(0)
  })

  it('причина одна: старая формулировка важнее пометки сессии, клиент разработки — всего', () => {
    const rows = [
      attempt({
        session_key: 'qa',
        raw_answer: 'wrong',
        occurred_at: '2026-08-22T11:00:00Z',
      }),
      attempt({ session_key: 'dev', occurred_at: '2026-08-06T08:00:00Z' }),
    ]
    const { dropped, droppedTotal } = filterAttempts(rows, { revisions })
    expect(dropped[DROP_REASON.STALE_REVISION]).toBe(1)
    expect(dropped[DROP_REASON.DEV_TELEMETRY]).toBe(1)
    expect(droppedTotal).toBe(2)
  })
})

describe('aggregateAttempts — форма и правила answer-stats бэкенда', () => {
  it('игрок — session_key, топ отказов только у закрытых типов, сироты в конце', () => {
    const rows = [
      attempt({ session_key: 'a', raw_answer: 'лев' }),
      attempt({ session_key: 'a', raw_answer: 'лев' }),
      attempt({ session_key: 'b', raw_answer: 'лев', hint_shown: true }),
      attempt({
        session_key: 'b',
        verdict: 'accepted',
        raw_answer: '7',
        elapsed_ms: 3000,
      }),
      attempt({
        step_key: 'cafe',
        session_key: 'a',
        verdict: 'rejected',
        raw_answer: null,
      }),
      attempt({ step_key: 'gone', session_key: 'a', verdict: 'accepted' }),
    ]
    const steps = aggregateAttempts(rows, {
      stepKeys: ['intro', 'cafe', 'katedra'],
      answerTypeByStep: { intro: 'any', cafe: 'any', katedra: 'exact' },
    })
    expect(steps.map((step: { step_key: string }) => step.step_key)).toEqual([
      'intro',
      'cafe',
      'katedra',
      'gone',
    ])
    const katedra = steps[2]
    expect(katedra).toMatchObject({
      players_reached: 2,
      players_solved: 1,
      rejected_total: 3,
      rejected_per_solver: 1.5,
      hint_open_rate: 0.5,
      abandon_rate: 0.5,
      median_time_ms: 1000,
      top_rejected: [{ value: 'лев', count: 3, players: 2 }],
    })
    expect(steps[1].top_rejected).toEqual([])
    expect(steps[0]).toMatchObject({
      players_reached: 0,
      rejected_per_solver: 0,
      median_time_ms: null,
    })
  })

  it('округление и медиана как у Python/Postgres', () => {
    expect(roundHalfEven(0.125, 2)).toBe(0.12)
    expect(roundHalfEven(0.135, 2)).toBe(0.14)
    expect(roundHalfEven(74280.5)).toBe(74280)
    expect(continuousMedian([1000, 2001])).toBe(1500)
    expect(continuousMedian([])).toBeNull()
  })

  it('десятку отбирает сортировка базы, порядок внутри — кодовые точки', () => {
    const entries = [
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
      'h',
      'łacina',
      'muszlq',
    ].map((value) => ({
      value,
      count: 1,
      players: 1,
    }))
    const top = rankTopRejected([
      { value: 'krzyż', count: 6, players: 6 },
      ...entries,
    ])
    const values = top.map((entry: { value: string }) => entry.value)
    expect(values).toContain('łacina')
    expect(values).not.toContain('muszlq')
    expect(values[values.length - 1]).toBe('łacina')
  })
})

describe('дата смены шага по git', () => {
  const file = (body: string) => `module.exports = [${body}]`
  const quest = (steps: string) =>
    `{ quest_id: 'poznan-goats', intro: { step_id: 'intro', task: 'Начни', answer_pattern: { type: 'any', value: '' } }, steps: [${steps}] }`
  const katedra = (task: string, pattern: string, story = 'x') =>
    `{ step_id: 'katedra', story: '${story}', task: '${task}', answer_pattern: ${pattern} }`
  const version = (commit: string, at: string, code: string) => ({
    commit,
    at,
    code,
    filename: '/repo/scripts/x.js',
  })

  it('дата — последняя смена задания или эталона; история и формат записи не в счёт', () => {
    const { revisions, unreadable } = revisionsFromVersions(
      [
        version(
          'c1',
          '2026-07-14T07:00:00.000Z',
          file(
            quest(katedra('Сколько башен?', `{ type: 'exact', value: '2' }`)),
          ),
        ),
        version(
          'c2',
          '2026-10-11T06:00:00.000Z',
          file(
            quest(
              katedra(
                'Сколько башен?',
                `'{"type":"exact","value":"2"}'`,
                'новая история',
              ),
            ),
          ),
        ),
        version(
          'c3',
          '2026-11-14T19:57:24.000Z',
          file(
            quest(katedra('Сколько копыт?', `{ type: 'exact', value: '7' }`)),
          ),
        ),
        version('c4', '2026-11-20T10:00:00.000Z', 'module.exports = [ {'),
      ],
      'poznan-goats',
    )
    expect(revisions.katedra).toEqual({
      at: REWRITE_AT,
      commit: 'c3',
      source: 'git',
    })
    expect(revisions.intro.commit).toBe('c1')
    expect(unreadable).toEqual(['c4'])
  })

  it('canonicalPattern не различает строку JSON и объект', () => {
    expect(
      canonicalPattern('{"type":"exact_any","value":"[\\"a\\",\\"b\\"]"}'),
    ).toBe(canonicalPattern({ type: 'exact_any', value: ['a', 'b'] }))
    expect(canonicalPattern({ type: 'exact', value: '7' })).not.toBe(
      canonicalPattern({ type: 'exact', value: '2' }),
    )
  })

  it('разбирает git log --follow --name-only', () => {
    const log =
      '\x01aaa\t2026-11-14T20:57:24+01:00\n\nscripts/poznan-goats-quest-data.js\n\x01bbb\t2026-07-14T09:26:35+02:00\n\nscripts/old-name.js\n'
    expect(parseFollowLog(log)).toEqual([
      {
        commit: 'aaa',
        at: REWRITE_AT,
        path: 'scripts/poznan-goats-quest-data.js',
      },
      {
        commit: 'bbb',
        at: '2026-07-14T07:26:35.000Z',
        path: 'scripts/old-name.js',
      },
    ])
  })

  it('резолвер находит data-файл квеста и честно говорит, когда его нет', () => {
    const root = makeTempDir('quest-attempt-filter-')
    try {
      fs.mkdirSync(path.join(root, 'scripts'))
      const current = file(
        quest(katedra('Сколько копыт?', `{ type: 'exact', value: '7' }`)),
      )
      fs.writeFileSync(
        path.join(root, 'scripts', 'poznan-goats-quest-data.js'),
        current,
      )
      const history: Record<string, string> = {
        'c3:scripts/poznan-goats-quest-data.js': current,
        'c1:scripts/poznan-goats-quest-data.js': file(
          quest(katedra('Сколько башен?', `{ type: 'exact', value: '2' }`)),
        ),
      }
      const git = (_cwd: string, args: string[]) =>
        args[0] === 'log'
          ? '\x01c3\t2026-11-14T20:57:24+01:00\n\nscripts/poznan-goats-quest-data.js\n\x01c1\t2026-07-14T09:00:00+02:00\n\nscripts/poznan-goats-quest-data.js\n'
          : history[args[1]]
      const resolve = createGitRevisionResolver({ rootDir: root, git })
      const found = resolve('poznan-goats')
      expect(found).toMatchObject({
        source: 'git',
        file: 'scripts/poznan-goats-quest-data.js',
      })
      expect(found.revisions.katedra.at).toBe(REWRITE_AT)
      expect(resolve('luxembourg-melusina')).toMatchObject({
        source: 'none',
        reason: 'no-data-file',
        revisions: {},
      })
    } finally {
      removeDir(root)
    }
  })
})

describe('buildAttemptsSql', () => {
  it('помечает сессии служебных аккаунтов и заглушек по всей таблице', () => {
    const sql = buildAttemptsSql({ sinceDays: 365, questIds: [19, 149] })
    expect(sql).toContain('is_staff OR is_superuser')
    expect(sql).toContain(`id IN (${TEST_ACCOUNT_USER_IDS.join(', ')})`)
    expect(sql).toContain(`~ '${STUB_INPUT_PATTERN_SOURCE}'`)
    expect(sql).toContain("interval '365 days'")
    expect(sql).toContain('a.quest_id IN (19, 149)')
    expect(buildAttemptsSql({ sinceDays: 30 })).not.toContain('a.quest_id IN')
  })

  it('не пропускает в SQL непроверенный ввод', () => {
    expect(() => buildAttemptsSql({ sinceDays: 0 })).toThrow()
    expect(() =>
      buildAttemptsSql({ sinceDays: 30, questIds: ['19; DROP TABLE users'] }),
    ).toThrow()
    expect(() => parseSinceDays('2026-11-14')).toThrow()
    expect(parseSinceDays('365d')).toBe(365)
  })

  it('служебные аккаунты воронки — подмножество отсеянных в попытках, e2e только в попытках', () => {
    expect(EXCLUDED_USER_IDS).toBe(SERVICE_ACCOUNT_USER_IDS)
    expect(TEST_ACCOUNT_USER_IDS).toEqual(expect.arrayContaining([...SERVICE_ACCOUNT_USER_IDS, 104]))
    expect(EXCLUDED_USER_IDS).not.toContain(104)
  })
})

describe('quest:insights по сырым попыткам', () => {
  const QUEST = {
    id: 19,
    quest_id: 'poznan-goats',
    intro: { step_id: 'intro', answer_pattern: { type: 'any', value: '' } },
    steps: [
      {
        step_id: 'katedra',
        title: 'Нашлись!',
        task: 'Сколько копыт?',
        answer_pattern: { type: 'exact', value: '7' },
      },
    ],
  }

  it('РЕГРЕССИЯ #3802: отказы на прежний вопрос не становятся кандидатами, но видны в сводке', () => {
    const report = buildFilteredInsights({
      quest: QUEST,
      attempts: ['лев', 'меч', 'мак'].map((raw) =>
        attempt({
          session_key: `p-${raw}`,
          raw_answer: raw,
          occurred_at: '2026-08-22T11:25:41Z',
        }),
      ),
      revisionInfo: {
        source: 'git',
        file: 'scripts/poznan-goats-quest-data.js',
        revisions: { katedra: { at: REWRITE_AT, source: 'git' } },
      },
      minCount: 1,
    })
    expect(report.hasData).toBe(true)
    expect(report.filter).toMatchObject({
      totalAttempts: 3,
      keptAttempts: 0,
      droppedTotal: 3,
      revisionSource: 'git',
    })
    expect(report.filter.dropped[DROP_REASON.STALE_REVISION]).toBe(3)
    const katedra = report.steps.find(
      (step: { stepKey: string }) => step.stepKey === 'katedra',
    )
    expect(katedra.candidates).toEqual([])
    expect(katedra.rejectedTotal).toBe(0)
  })

  it('по умолчанию источник — база с фильтром', () => {
    expect(parseArgs(['--quest', 'poznan-goats'])).toMatchObject({
      source: 'db',
    })
    expect(parseArgs(['--quest', '19', '--source', 'api'])).toMatchObject({
      source: 'api',
    })
  })
})

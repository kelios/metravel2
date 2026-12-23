import {
  hasQuestProgressStarted,
  isQuestProgressCoveredBy,
  isQuestProgressRunEnded,
  mergeQuestProgress,
  normalizeQuestProgressSnapshot,
  resumeQuestProgress,
  snapshotFromServerProgress,
  toQuestProgressServerPayload,
  type QuestProgressSnapshot,
} from '@/utils/questProgressMerge'

const T0 = 1_785_000_000_000

const snapshot = (patch: Partial<QuestProgressSnapshot> = {}): QuestProgressSnapshot =>
  normalizeQuestProgressSnapshot({
    currentIndex: 0,
    unlockedIndex: 0,
    answers: {},
    attempts: {},
    hints: {},
    showMap: true,
    completed: false,
    updatedAt: 0,
    answeredAt: {},
    ...patch,
  })

describe('mergeQuestProgress', () => {
  it('keeps bounded strings by step_id and excludes old boolean markers from uploads', () => {
    const max = '🙂'.repeat(512)
    const raw = { valid: max, boolean: true, tooLong: max + 'x', blank: '  ' } as unknown as Record<string, string>
    const normalized = snapshot({ answers: raw, earlyFinish: true, skipped: { last: true } })
    expect(normalized.answers).toEqual({ valid: max })
    expect(toQuestProgressServerPayload({ ...normalized, answers: raw })).toMatchObject({
      answers: { valid: max }, early_finish: true, skipped: { last: true },
    })
  })

  it('a rejected finish covers only the delivered answers and skips', () => {
    const claim = snapshot({ answers: { first: '7' }, completed: true })
    const rejected = snapshotFromServerProgress({
      ...toQuestProgressServerPayload(claim), completed: false, completionRejected: true, id: 8,
    })
    expect(isQuestProgressCoveredBy(claim, rejected)).toBe(true)
    expect(isQuestProgressCoveredBy({ ...claim, answers: { first: '7', second: '8' } }, rejected)).toBe(false)
    expect(isQuestProgressCoveredBy({ ...claim, skipped: { second: true } }, rejected)).toBe(false)
    expect(isQuestProgressCoveredBy(claim, { ...rejected, completionRejected: false })).toBe(false)
  })

  it('объединяет ответы двух устройств без потерь', () => {
    // Телефон A прошёл офлайн 1,2,3; телефон B онлайн записал 1,4,5.
    const local = snapshot({
      currentIndex: 3,
      unlockedIndex: 3,
      answers: { 'step-1': 'a1', 'step-2': 'a2', 'step-3': 'a3' },
      updatedAt: T0 + 5_000,
      answeredAt: { 'step-1': T0 + 1_000, 'step-2': T0 + 3_000, 'step-3': T0 + 5_000 },
    })
    const server = snapshot({
      currentIndex: 5,
      unlockedIndex: 5,
      answers: { 'step-1': 'a1', 'step-4': 'a4', 'step-5': 'a5' },
      updatedAt: T0 + 2_000,
    })

    const { merged, localChanged, serverNeedsPush } = mergeQuestProgress(local, server)

    expect(merged.answers).toEqual({
      'step-1': 'a1',
      'step-2': 'a2',
      'step-3': 'a3',
      'step-4': 'a4',
      'step-5': 'a5',
    })
    expect(localChanged).toBe(true)
    expect(serverNeedsPush).toBe(true)
  })

  it('берёт max по attempts и ИЛИ по hints', () => {
    const local = snapshot({
      attempts: { 'step-1': 3, 'step-2': 1 },
      hints: { 'step-1': true, 'step-2': false },
    })
    const server = snapshot({
      attempts: { 'step-1': 1, 'step-3': 4 },
      hints: { 'step-2': true, 'step-3': false },
    })

    const { merged } = mergeQuestProgress(local, server)

    expect(merged.attempts).toEqual({ 'step-1': 3, 'step-2': 1, 'step-3': 4 })
    expect(merged.hints).toEqual({ 'step-1': true, 'step-2': true, 'step-3': false })
  })

  it('берёт max по unlockedIndex и ИЛИ по completed', () => {
    const { merged } = mergeQuestProgress(
      snapshot({ unlockedIndex: 2, completed: false }),
      snapshot({ unlockedIndex: 7, completed: true }),
    )

    expect(merged.unlockedIndex).toBe(7)
    expect(merged.completed).toBe(true)
  })

  it('currentIndex и showMap решаются по времени (last-writer-wins)', () => {
    const stale = snapshot({ currentIndex: 2, showMap: true, updatedAt: T0 })
    const fresh = snapshot({ currentIndex: 6, showMap: false, updatedAt: T0 + 60_000 })

    expect(mergeQuestProgress(stale, fresh).merged.currentIndex).toBe(6)
    expect(mergeQuestProgress(stale, fresh).merged.showMap).toBe(false)
    expect(mergeQuestProgress(fresh, stale).merged.currentIndex).toBe(6)
    expect(mergeQuestProgress(fresh, stale).merged.showMap).toBe(false)
  })

  it('коллизия одного шага решается по времени ответа', () => {
    const local = snapshot({
      answers: { 'step-1': 'локальный' },
      updatedAt: T0 + 10_000,
      answeredAt: { 'step-1': T0 + 10_000 },
    })
    const server = snapshot({
      answers: { 'step-1': 'серверный' },
      updatedAt: T0 + 20_000,
    })

    expect(mergeQuestProgress(local, server).merged.answers['step-1']).toBe('серверный')

    const laterLocal = snapshot({
      answers: { 'step-1': 'локальный' },
      updatedAt: T0 + 30_000,
      answeredAt: { 'step-1': T0 + 30_000 },
    })
    expect(mergeQuestProgress(laterLocal, server).merged.answers['step-1']).toBe('локальный')
  })

  it('непустой ответ всегда побеждает пустой, даже если пустой свежее', () => {
    const local = snapshot({
      answers: { 'step-1': 'ответ' },
      updatedAt: T0,
      answeredAt: { 'step-1': T0 },
    })
    const server = snapshot({ answers: { 'step-1': '' }, updatedAt: T0 + 90_000 })

    expect(mergeQuestProgress(local, server).merged.answers['step-1']).toBe('ответ')
  })

  it('новая пустая запись не возвращает игрока на старт при переносе из очереди', () => {
    const local = snapshot({
      currentIndex: 2,
      unlockedIndex: 2,
      answers: { 'step-1': 'скамейка', 'step-2': '1747' },
      updatedAt: T0,
    })
    const server = snapshot({ serverId: 42, updatedAt: T0 + 1000 })

    const { merged, serverNeedsPush } = mergeQuestProgress(local, server)

    expect(merged.currentIndex).toBe(2)
    expect(merged.serverId).toBe(42)
    expect(serverNeedsPush).toBe(true)
  })

  it('пустой сервер + полный локальный: локальные ответы сохранены и уходят на сервер', () => {
    // Ровно баг sasino-stilo: на сервере остался только intro.
    const local = snapshot({
      currentIndex: 4,
      unlockedIndex: 4,
      answers: { intro: 'start', 'step-1': 'a1', 'step-2': 'a2', 'step-3': 'a3' },
      updatedAt: T0 + 5_000,
    })
    const server = snapshot({ answers: { intro: 'start' }, updatedAt: T0 })

    const { merged, localChanged, serverNeedsPush } = mergeQuestProgress(local, server)

    expect(merged.answers).toEqual(local.answers)
    expect(merged.currentIndex).toBe(4)
    expect(localChanged).toBe(false)
    expect(serverNeedsPush).toBe(true)
  })

  it('полный сервер + пустой локальный: серверные ответы сохранены', () => {
    const server = snapshot({
      currentIndex: 3,
      unlockedIndex: 3,
      answers: { intro: 'start', 'step-1': 'a1', 'step-2': 'a2' },
      updatedAt: T0 + 5_000,
    })

    const { merged, localChanged, serverNeedsPush } = mergeQuestProgress(snapshot(), server)

    expect(merged.answers).toEqual(server.answers)
    expect(merged.currentIndex).toBe(3)
    expect(localChanged).toBe(true)
    expect(serverNeedsPush).toBe(false)
  })

  it('легаси-запись без updatedAt не теряет курсор в пользу более бедного сервера', () => {
    // Все существующие установки после обновления приложения имеют записи без времени.
    const legacyLocal = snapshot({
      currentIndex: 5,
      unlockedIndex: 5,
      answers: { intro: 'start', 'step-1': 'a1', 'step-2': 'a2' },
      updatedAt: 0,
    })
    const server = snapshot({
      currentIndex: 0,
      answers: { intro: 'start' },
      updatedAt: T0 + 999_000,
    })

    const { merged } = mergeQuestProgress(legacyLocal, server)

    expect(merged.currentIndex).toBe(5)
    expect(merged.answers).toEqual(legacyLocal.answers)
  })

  it('согласованные стороны не дают ни локальных изменений, ни push', () => {
    const same = snapshot({
      currentIndex: 2,
      unlockedIndex: 2,
      answers: { 'step-1': 'a1' },
      attempts: { 'step-1': 1 },
      updatedAt: T0,
      answeredAt: { 'step-1': T0 },
    })
    const server = snapshot({
      currentIndex: 2,
      unlockedIndex: 2,
      answers: { 'step-1': 'a1' },
      attempts: { 'step-1': 1 },
      updatedAt: T0,
      answeredAt: { 'step-1': T0 },
    })

    const { localChanged, serverNeedsPush } = mergeQuestProgress(same, server)

    expect(localChanged).toBe(false)
    expect(serverNeedsPush).toBe(false)
  })

  it('снапшот с сервера проставляет answeredAt из updated_at записи', () => {
    const snap = snapshotFromServerProgress({
      current_index: 2,
      unlocked_index: 3,
      answers: { 'step-1': 'a1', 'step-2': '' },
      attempts: { 'step-1': 2 },
      hints: {},
      show_map: false,
      completed: false,
      updated_at: new Date(T0).toISOString(),
    })

    expect(snap.updatedAt).toBe(T0)
    expect(snap.answeredAt).toEqual({ 'step-1': T0 })
    expect(snap.showMap).toBe(false)
    expect(toQuestProgressServerPayload(snap)).toEqual({
      current_index: 2,
      unlocked_index: 3,
      answers: { 'step-1': 'a1', 'step-2': '' },
      attempts: { 'step-1': 2 },
      hints: {},
      show_map: false,
      completed: false,
      skipped: {},
      early_finish: false,
    })
  })

  it('отправляет skipped и early_finish на сервер (#1632)', () => {
    // Бэкенд принимает оба поля с #1454. Пока клиент их не слал, официальный
    // пропуск далёкой точки жил только в AsyncStorage: на проде 0 из 33 строк
    // прогресса содержали хоть один пропуск.
    const snap = snapshot({
      answers: { 'step-1': 'a1' },
      skipped: { 'step-9': true },
      earlyFinish: true,
    })

    const payload = toQuestProgressServerPayload(snap)

    expect(payload.skipped).toEqual({ 'step-9': true })
    expect(payload.early_finish).toBe(true)
  })

  it('читает skipped и early_finish из ответа сервера (#1632)', () => {
    const server = snapshotFromServerProgress({
      current_index: 2,
      unlocked_index: 2,
      answers: { 'step-1': 'a1' },
      attempts: {},
      hints: {},
      show_map: false,
      completed: true,
      skipped: { 'step-9': true },
      early_finish: true,
      updated_at: new Date(T0).toISOString(),
    })

    expect(server.skipped).toEqual({ 'step-9': true })
    expect(server.earlyFinish).toBe(true)
  })

  it('сервер без полей #1454 читается как «пропусков нет», а не падает', () => {
    const server = snapshotFromServerProgress({
      current_index: 1,
      unlocked_index: 1,
      answers: {},
      attempts: {},
      hints: {},
      show_map: false,
      completed: false,
      updated_at: new Date(T0).toISOString(),
    })

    expect(server.skipped).toEqual({})
    expect(server.earlyFinish).toBe(false)
  })

  it('пропуск с устройства A доезжает до устройства B (#1632)', () => {
    // Устройство A официально пропустило далёкую точку и закончило квест на
    // месте; сервер эти поля уже хранит. Устройство B открывает тот же квест с
    // чистым локальным состоянием и обязано увидеть тот же пропуск.
    const deviceA = snapshot({
      answers: { 'step-1': 'a1' },
      skipped: { 'step-9': true },
      earlyFinish: true,
      completed: true,
      updatedAt: T0 + 10_000,
    })
    const server = snapshotFromServerProgress({
      ...toQuestProgressServerPayload(deviceA),
      updated_at: new Date(T0 + 10_000).toISOString(),
    })

    const { merged } = mergeQuestProgress(null, server)

    expect(merged.skipped).toEqual({ 'step-9': true })
    expect(merged.earlyFinish).toBe(true)
    expect(merged.completed).toBe(true)
  })

  it('изменение одного лишь skipped поднимает serverNeedsPush (#1632)', () => {
    // Раньше `skipped` не входил в отпечаток сервера, поэтому пропуск точки не
    // порождал PATCH вообще — даже если бы payload его нёс.
    const base = { answers: { 'step-1': 'a1' }, updatedAt: T0 }
    const server = snapshot(base)
    const local = snapshot({ ...base, skipped: { 'step-9': true }, updatedAt: T0 + 1000 })

    const { serverNeedsPush } = mergeQuestProgress(local, server)

    expect(serverNeedsPush).toBe(true)
  })

  it('не отправляет completed:false поверх серверного completed:true (#1451)', () => {
    // Устройство B получило легаси-запись без официального пропуска девятой
    // точки и пересчитывает прохождение как незаконченное. Payload обязан
    // остаться `completed: true`: иначе у игрока молча пропадает «Пройден» и
    // единица из счётчика прохождений квеста.
    const deviceB = snapshot({
      answers: { 'step-1': 'a1', 'step-2': 'a2' },
      completed: false,
      updatedAt: T0 + 10_000,
    })
    const server = snapshotFromServerProgress({
      current_index: 2,
      unlocked_index: 2,
      answers: { 'step-1': 'a1', 'step-2': 'a2' },
      attempts: {},
      hints: {},
      show_map: true,
      completed: true,
      updated_at: new Date(T0).toISOString(),
    })

    const { merged } = mergeQuestProgress(deviceB, server)

    expect(merged.completed).toBe(true)
    expect(toQuestProgressServerPayload(merged).completed).toBe(true)
  })

  it('переживает битые/частичные данные без исключений', () => {
    const { merged } = mergeQuestProgress(
      { answers: null as never, currentIndex: NaN as never },
      { unlockedIndex: '4' as never, hints: undefined },
    )

    expect(merged.answers).toEqual({})
    expect(merged.currentIndex).toBe(0)
    expect(merged.unlockedIndex).toBe(4)
  })
})

// Признак «прохождение начато»: до #1803 строка на сервере появлялась от одного
// открытия экрана, и восемь записей прода из сорока восьми были просмотрами.
describe('hasQuestProgressStarted', () => {
  it('does not treat a confirmed missing server row as a started playthrough', () => {
    expect(hasQuestProgressStarted({ serverId: null })).toBe(false)
    expect(normalizeQuestProgressSnapshot({ serverId: null }).serverId).toBe(0)
  })

  it('preserves answers and started state when the bootstrap server identity is null', () => {
    const initial = { serverId: null, answers: { intro: 'start', 'step-1': 'answer' } }
    expect(normalizeQuestProgressSnapshot(initial).answers).toEqual(initial.answers)
    expect(hasQuestProgressStarted(initial)).toBe(true)
  })

  const UNTOUCHED = {
    currentIndex: 0,
    unlockedIndex: 0,
    answers: {},
    attempts: {},
    hints: {},
    showMap: true,
  }

  it('не считает стартом пустой снапшот только что открытого экрана', () => {
    expect(hasQuestProgressStarted(UNTOUCHED)).toBe(false)
    expect(hasQuestProgressStarted(undefined)).toBe(false)
    expect(hasQuestProgressStarted(null)).toBe(false)
  })

  it('не считает стартом переключение карты: она видна по умолчанию', () => {
    expect(hasQuestProgressStarted({ ...UNTOUCHED, showMap: false })).toBe(false)
  })

  it('считает стартом ответ на intro — это нажатие «Начать квест»', () => {
    expect(hasQuestProgressStarted({ ...UNTOUCHED, answers: { intro: 'start' } })).toBe(true)
  })

  it('не считает стартом пустое значение ответа', () => {
    expect(hasQuestProgressStarted({ ...UNTOUCHED, answers: { intro: '' } })).toBe(false)
  })

  it('считает стартом любой другой след действия игрока', () => {
    expect(hasQuestProgressStarted({ ...UNTOUCHED, attempts: { 'step-1': 1 } })).toBe(true)
    expect(hasQuestProgressStarted({ ...UNTOUCHED, hints: { 'step-1': true } })).toBe(true)
    expect(hasQuestProgressStarted({ ...UNTOUCHED, skipped: { 'step-1': true } })).toBe(true)
    expect(hasQuestProgressStarted({ ...UNTOUCHED, currentIndex: 1 })).toBe(true)
    expect(hasQuestProgressStarted({ ...UNTOUCHED, unlockedIndex: 1 })).toBe(true)
    expect(hasQuestProgressStarted({ ...UNTOUCHED, earlyFinish: true })).toBe(true)
    expect(hasQuestProgressStarted({ ...UNTOUCHED, completed: true })).toBe(true)
  })

  it('не считает стартом словари с выключенными значениями', () => {
    expect(hasQuestProgressStarted({ ...UNTOUCHED, hints: { 'step-1': false } })).toBe(false)
    expect(hasQuestProgressStarted({ ...UNTOUCHED, skipped: { 'step-1': false } })).toBe(false)
  })
})

describe('поколение прохождения (#2033)', () => {
  const finishedRun = snapshot({
    serverId: 100,
    currentIndex: 5,
    unlockedIndex: 5,
    answers: { intro: 'started', 'step-1': 'a1', 'step-2': 'a2' },
    completed: true,
    skipped: { 'step-3': true },
    earlyFinish: true,
    updatedAt: T0 + 9_000,
  })
  const restartedRun = snapshot({
    serverId: 105,
    currentIndex: 1,
    unlockedIndex: 1,
    answers: { intro: 'started' },
    updatedAt: T0 + 1_000,
  })

  it('снапшот с сервера несёт id строки, а payload его не отправляет', () => {
    const snap = snapshotFromServerProgress({
      id: 42,
      current_index: 0,
      unlocked_index: 0,
      answers: {},
      attempts: {},
      hints: {},
      show_map: true,
      completed: false,
    })

    expect(snap.serverId).toBe(42)
    expect(toQuestProgressServerPayload(snap)).not.toHaveProperty('serverId')
  })

  it('копия сброшенного прохождения не дарит новому ни ответов, ни «Пройден»', () => {
    const { merged, localChanged, serverNeedsPush } = mergeQuestProgress(finishedRun, restartedRun)

    expect(merged).toEqual(restartedRun)
    expect(merged.completed).toBe(false)
    expect(localChanged).toBe(true)
    expect(serverNeedsPush).toBe(false)
  })

  it('побеждает более новое поколение независимо от порядка аргументов', () => {
    expect(mergeQuestProgress(restartedRun, finishedRun).merged).toEqual(restartedRun)
  })

  it('копия без поколения сливается по-старому и узнаёт id строки (#1803)', () => {
    const offline = snapshot({ answers: { intro: 'started', 'step-1': 'a1' }, updatedAt: T0 + 2_000 })

    const { merged, localChanged, serverNeedsPush } = mergeQuestProgress(offline, restartedRun)

    expect(merged.serverId).toBe(105)
    expect(merged.answers).toEqual({ intro: 'started', 'step-1': 'a1' })
    expect(localChanged).toBe(true)
    expect(serverNeedsPush).toBe(true)
  })

  it('одно лишь поколение меняет локальную копию, но не требует PATCH', () => {
    const { serverId: _serverId, ...sameData } = restartedRun

    const adopted = mergeQuestProgress({ ...sameData, serverId: 0 }, restartedRun)
    expect(adopted.localChanged).toBe(true)
    expect(adopted.serverNeedsPush).toBe(false)

    const settled = mergeQuestProgress(restartedRun, restartedRun)
    expect(settled.localChanged).toBe(false)
    expect(settled.serverNeedsPush).toBe(false)
  })

  it('прохождение закончено, только если сервер подтвердил другую строку или её отсутствие', () => {
    expect(isQuestProgressRunEnded(finishedRun, null)).toBe(true)
    expect(isQuestProgressRunEnded(finishedRun, 105)).toBe(true)
    expect(isQuestProgressRunEnded(finishedRun, 100)).toBe(false)
    // 0 — сервер ничего не подтвердил: упавшее чтение копию не приговаривает.
    expect(isQuestProgressRunEnded(finishedRun, 0)).toBe(false)
    // Копия без поколения сервера не встречала — это офлайн-прохождение (#1803).
    expect(isQuestProgressRunEnded(snapshot({ completed: true }), null)).toBe(false)
  })

  it('битое поколение читается как «неизвестно»', () => {
    expect(normalizeQuestProgressSnapshot({ serverId: Number.NaN }).serverId).toBe(0)
    expect(normalizeQuestProgressSnapshot({ serverId: -3 }).serverId).toBe(0)
    expect(normalizeQuestProgressSnapshot(null).serverId).toBe(0)
  })
})

describe('resumeQuestProgress (#5329)', () => {
  const steps = ['intro', 'one', 'two', 'three'].map(id => ({ id }))
  it('reopens the first reachable unresolved point, not the last viewed one', () => {
    const progress = snapshot({ currentIndex: 1, unlockedIndex: 3, answers: { intro: 'start', one: 'ok' }, skipped: { two: true } })
    expect(resumeQuestProgress(progress, steps)).toEqual({ ...progress, currentIndex: 3 })
  })
  it('does not open a locked point or move a finished early route', () => {
    const progress = snapshot({ currentIndex: 1, unlockedIndex: 1, answers: { intro: 'start', one: 'ok' } })
    expect(resumeQuestProgress(progress, steps)).toBe(progress)
    const finished = { ...progress, unlockedIndex: 3, earlyFinish: true }
    expect(resumeQuestProgress(finished, steps)).toBe(finished)
  })
  it('does not redirect a fully completed route to an unanswered optional point', () => {
    const completed = snapshot({
      currentIndex: 1, unlockedIndex: 3, completed: true,
      answers: { intro: 'start', one: 'ok', three: 'final' },
    })
    expect(resumeQuestProgress(completed, steps)).toBe(completed)
  })
})

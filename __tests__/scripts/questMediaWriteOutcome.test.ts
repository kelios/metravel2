/** @jest-environment node */
// #5266/#5302: PATCH отправляется ровно один раз. Без подтверждённого ответа
// контрольное чтение адресов остаётся наблюдением, не доказательством записи
// наших байтов или разрешением повторить загрузку.
import fs from 'node:fs'
import path from 'node:path'

import { makeTempDir, removeDir } from './cli-test-utils'

const {
  compareMediaState,
  defaultConfirmDelayMs,
  describeWriteOutcome,
  isWriteTimeout,
  writeMediaWithOutcome,
} = require('@/scripts/lib/questMediaWriteOutcome')
const { TokenError } = require('@/scripts/lib/metravel-token')

const OLD = { video_url: '/old.mp4', poster_url: '/old.jpg' }
const NEW = { video_url: '/new.mp4', poster_url: '/new.jpg' }
const FIELDS = ['video_url', 'poster_url']
const timeout = () => new TokenError('timeout')

/** Сервер-подмена: `accepts` решает, сохраняет ли он тело запроса, на который не ответил. */
function fakeServer({ accepts, answers }: { accepts: boolean; answers: boolean }) {
  let state: Record<string, string> = { ...OLD }
  const read = jest.fn(async () => ({ ...state }))
  const write = jest.fn(async () => {
    if (accepts) state = { ...NEW }
    if (!answers) throw timeout()
    return { ok: true }
  })
  const sleep = jest.fn(async () => undefined)
  return { read, write, sleep }
}

describe('writeMediaWithOutcome', () => {
  it('таймаут, все адреса сменились: исход неизвестен, PATCH один, лишних чтений нет', async () => {
    const { read, write, sleep } = fakeServer({ accepts: true, answers: false })
    const outcome = await writeMediaWithOutcome({ readState: read, write, fields: FIELDS, sleep })

    expect(outcome).toMatchObject({ outcome: 'unknown', timedOut: true, changed: FIELDS, unchanged: [], reads: 1 })
    expect(write).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledTimes(2)
    expect(sleep).not.toHaveBeenCalled()
    expect(describeWriteOutcome(outcome)).toContain('исход неизвестен')
    expect(describeWriteOutcome(outcome)).toContain('Повторно не загружать')
  })

  it('таймаут, адреса прежние: исход неизвестен после всех контрольных чтений, PATCH один', async () => {
    const { read, write, sleep } = fakeServer({ accepts: false, answers: false })
    const outcome = await writeMediaWithOutcome({ readState: read, write, fields: FIELDS, sleep, confirmDelayMs: 7 })

    expect(outcome).toMatchObject({ outcome: 'unknown', timedOut: true, changed: [], unchanged: FIELDS, reads: 3 })
    expect(write).toHaveBeenCalledTimes(1)
    expect(sleep.mock.calls).toEqual([[7], [7]])
    expect(describeWriteOutcome(outcome)).toContain('исход неизвестен')
    expect(describeWriteOutcome(outcome)).not.toContain('Загрузку можно повторить')
    expect(describeWriteOutcome(outcome)).toContain('Повторно не загружать')
  })

  it('таймаут, позднее изменение: второе чтение остаётся наблюдением', async () => {
    let reads = 0
    const read = jest.fn(async () => (++reads >= 3 ? { ...NEW } : { ...OLD }))
    const write = jest.fn(async () => { throw timeout() })
    const outcome = await writeMediaWithOutcome({ readState: read, write, fields: FIELDS, sleep: async () => undefined })

    expect(outcome).toMatchObject({ outcome: 'unknown', timedOut: true, changed: FIELDS, reads: 2 })
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('старый адрес — не подтверждение: сменилось одно поле из двух, исход неизвестен', async () => {
    let written = false
    const read = jest.fn(async () => (written ? { video_url: '/new.mp4', poster_url: '/old.jpg' } : { ...OLD }))
    const write = jest.fn(async () => { written = true; throw timeout() })
    const outcome = await writeMediaWithOutcome({ readState: read, write, fields: FIELDS, sleep: async () => undefined })

    expect(outcome).toMatchObject({ outcome: 'unknown', changed: ['video_url'], unchanged: ['poster_url'] })
    expect(describeWriteOutcome(outcome)).toContain('наблюдалась смена адресов (video_url)')
    expect(describeWriteOutcome(outcome)).toContain('исход неизвестен')
  })

  it.each([
    new TokenError('network'),
    new TokenError('response', { status: 502 }),
    new TokenError('response', { status: 504 }),
  ])('неоднозначный отказ и чужая смена адреса не доказывают нашу запись (%j)', async error => {
    const otherAuthor = { video_url: '/other.mp4', poster_url: '/other.jpg' }
    const read = jest.fn().mockResolvedValueOnce({ ...OLD }).mockResolvedValueOnce(otherAuthor)
    const write = jest.fn(async () => { throw error })
    const sleep = jest.fn(async () => undefined)
    const outcome = await writeMediaWithOutcome({ readState: read, write, fields: FIELDS, sleep })
    expect(outcome).toMatchObject({ outcome: 'unknown', timedOut: true, changed: FIELDS, reads: 1 })
    expect(write).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledTimes(2)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('старые записи о таймауте не меняются, но их описание не обещает успех или повтор', () => {
    for (const outcome of ['written', 'partial', 'not_written', 'unknown']) {
      const historical = Object.freeze({ outcome, timedOut: true, changed: [], unchanged: FIELDS, reads: 3 })
      const before = JSON.stringify(historical)
      expect(describeWriteOutcome(historical)).toContain('исход неизвестен')
      expect(describeWriteOutcome(historical)).toContain('Повторно не загружать')
      expect(describeWriteOutcome(historical)).not.toContain('Загрузку можно повторить')
      expect(JSON.stringify(historical)).toBe(before)
    }
  })

  it('контрольное чтение не удалось: исход неизвестен, а не «записано» и не «не записано»', async () => {
    let wrote = false
    const read = jest.fn(async () => { if (wrote) throw new Error('503'); return { ...OLD } })
    const write = jest.fn(async () => { wrote = true; throw timeout() })
    const outcome = await writeMediaWithOutcome({ readState: read, write, fields: FIELDS, sleep: async () => undefined })

    expect(outcome).toMatchObject({ outcome: 'unknown', timedOut: true, reads: 3 })
    expect(write).toHaveBeenCalledTimes(1)
    expect(describeWriteOutcome(outcome)).toContain('исход неизвестен')
  })

  it('нет чтения до записи: сравнивать не с чем — исход неизвестен, запись всё равно одна', async () => {
    const read = jest.fn(async () => null)
    const write = jest.fn(async () => ({ ok: true }))
    const outcome = await writeMediaWithOutcome({ readState: read, write, fields: FIELDS })

    expect(outcome).toMatchObject({ outcome: 'unknown', timedOut: false, reads: 0 })
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('ответ пришёл: одно контрольное чтение; прежний адрес при HTTP 200 не подтверждает результат', async () => {
    const accepted = fakeServer({ accepts: true, answers: true })
    await expect(writeMediaWithOutcome({ readState: accepted.read, write: accepted.write, fields: FIELDS }))
      .resolves.toMatchObject({ outcome: 'written', timedOut: false, reads: 1, result: { ok: true } })

    const ignored = fakeServer({ accepts: false, answers: true })
    const outcome = await writeMediaWithOutcome({ readState: ignored.read, write: ignored.write, fields: FIELDS, sleep: ignored.sleep })
    expect(outcome).toMatchObject({ outcome: 'not_written', timedOut: false, reads: 1 })
    expect(ignored.sleep).not.toHaveBeenCalled()
    expect(describeWriteOutcome(outcome)).toContain('сервер ответил, но адреса файлов прежние')
    expect(describeWriteOutcome(outcome)).toContain('Повторно не загружать')
  })

  it('адреса до записи от вызывающего: лишнего чтения нет', async () => {
    const { read, write } = fakeServer({ accepts: true, answers: true })
    const outcome = await writeMediaWithOutcome({ before: OLD, readState: read, write, fields: FIELDS })

    expect(outcome.outcome).toBe('written')
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('ошибка, которая не таймаут, пробрасывается без контрольных чтений', async () => {
    const read = jest.fn(async () => ({ ...OLD }))
    const refused = new TokenError('response', { status: 400 })
    await expect(writeMediaWithOutcome({ readState: read, write: async () => { throw refused }, fields: FIELDS })).rejects.toBe(refused)
    expect(read).toHaveBeenCalledTimes(1)
  })
})

describe('isWriteTimeout / compareMediaState / пауза', () => {
  it.each(['cover_url', 'video_url', 'poster_url'])('пробелы в %s не подтверждают смену файла', (field) => {
    const result = compareMediaState({ [field]: ' /old.webp' }, { [field]: '/old.webp ' }, [field])
    expect(result).toEqual({ changed: [], unchanged: [field] })
  })

  it('узнаёт таймаут общего клиента, AbortSignal.timeout и undici', () => {
    expect(isWriteTimeout(new TokenError('timeout'))).toBe(true)
    expect(isWriteTimeout(Object.assign(new Error('t'), { name: 'TimeoutError' }))).toBe(true)
    expect(isWriteTimeout(Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_HEADERS_TIMEOUT' } }))).toBe(true)
    // Прокси прода обрывает на 60 с раньше клиентского предела: файл мог быть принят.
    expect(isWriteTimeout(new TokenError('response', { status: 504 }))).toBe(true)
    expect(isWriteTimeout(new TokenError('response', { status: 502 }))).toBe(true)
    // Обрыв соединения: тело могло уйти до сброса — тоже нужен контрольный GET.
    expect(isWriteTimeout(new TokenError('network'))).toBe(true)
    expect(isWriteTimeout(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }))).toBe(true)
    expect(isWriteTimeout(new TokenError('response', { status: 500 }))).toBe(false)
    expect(isWriteTimeout(new TokenError('authentication', { status: 401 }))).toBe(false)
    expect(isWriteTimeout(new Error('HTTP 400'))).toBe(false)
    expect(isWriteTimeout(null)).toBe(false)
  })

  it('пустой адрес после записи не считается записью', () => {
    expect(compareMediaState({ cover_url: '/old.webp' }, { cover_url: '' }, ['cover_url'])).toEqual({ changed: [], unchanged: ['cover_url'] })
    expect(compareMediaState({ cover_url: null }, { cover_url: '/new.webp' }, ['cover_url'])).toEqual({ changed: ['cover_url'], unchanged: [] })
  })

  it('пауза между чтениями: 5 секунд, оператор меняет её переменной окружения', () => {
    expect(defaultConfirmDelayMs({})).toBe(5000)
    expect(defaultConfirmDelayMs({ QUEST_MEDIA_CONFIRM_DELAY_MS: '15000' })).toBe(15000)
    expect(defaultConfirmDelayMs({ QUEST_MEDIA_CONFIRM_DELAY_MS: 'x' })).toBe(5000)
  })
})

describe('загрузчик финалов (`scripts/upload-quest-finales.js`)', () => {
  let dir: string
  beforeEach(() => { dir = makeTempDir('quest-finale-outcome-') })
  afterEach(() => { removeDir(dir) })

  const { uploadFinale } = require('@/scripts/upload-quest-finales')
  const quest = { questId: 'brest-kids-garden-song', finaleId: 102 }

  const files = () => {
    const video = path.join(dir, 'finale.mp4')
    const poster = path.join(dir, 'poster.jpg')
    fs.writeFileSync(video, 'fixture-video')
    fs.writeFileSync(poster, 'fixture-poster')
    return { video, poster }
  }

  it('таймаут PATCH, адреса сменились: исход неизвестен, второй PATCH не отправлен', async () => {
    let state = { ...OLD }
    const patch = jest.fn(async () => { state = { ...NEW }; throw timeout() })
    const read = jest.fn(async () => ({ ...state }))
    const outcome = await uploadFinale(quest, files(), { patch, read, sleep: async () => undefined })

    expect(outcome).toMatchObject({ outcome: 'unknown', timedOut: true, changed: ['video_url', 'poster_url'] })
    expect(patch).toHaveBeenCalledTimes(1)
    expect(patch).toHaveBeenCalledWith(102, expect.objectContaining({ video: expect.any(String), poster: expect.any(String) }))
    expect(read).toHaveBeenCalledWith('brest-kids-garden-song')
  })

  it('таймаут PATCH, адреса прежние: исход неизвестен, второй PATCH не отправлен', async () => {
    const patch = jest.fn(async () => { throw timeout() })
    const read = jest.fn(async () => ({ ...OLD }))
    const outcome = await uploadFinale(quest, files(), { patch, read, sleep: async () => undefined })

    expect(outcome).toMatchObject({ outcome: 'unknown', timedOut: true, unchanged: ['video_url', 'poster_url'] })
    expect(patch).toHaveBeenCalledTimes(1)
  })

  it('загружен только постер: исход судится по постеру, прежнее видео не мешает', async () => {
    let state = { ...OLD }
    const patch = jest.fn(async () => { state = { ...state, poster_url: '/new.jpg' }; return {} })
    const outcome = await uploadFinale(quest, { poster: files().poster }, { patch, read: async () => ({ ...state }) })

    expect(outcome).toMatchObject({ outcome: 'written', changed: ['poster_url'], unchanged: [] })
  })
})

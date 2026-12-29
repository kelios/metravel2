import fs from 'fs'
import http from 'http'
import type { AddressInfo } from 'net'
import path from 'path'

import { makeTempDir, removeDir } from './cli-test-utils'

const safety = require('../../scripts/lib/articleLinkSafety')
const { createLinkGuard } = require('../../scripts/lib/metravel-tool-session')
const { buildReport, indexArticles, readArticles, renderReport, runAll } = require('../../scripts/article-links-check')
const { buildUpsertPayload } = require('../../scripts/seo-edit')

type Reply = { status?: number; html?: string; location?: string; error?: string; partial?: boolean }

/** Подставной интернет: чего нет в списке, то исправная страница. */
const web = (replies: Record<string, Reply> = {}) => jest.fn(async (url: string) => {
  const reply = replies[url] || {}
  if (reply.error) throw Object.assign(new Error(reply.error), { code: reply.error })
  return { status: 200, html: '<title>Музей</title><p>Часы работы</p>', ...reply }
})

const verdictOf = async (url: string, replies: Record<string, Reply>) => (await safety.checkUrls([url], { request: web(replies) }))[0]
const page = (body: string, title = 'Музей') => ({ html: `<title>${title}</title>${body}` })
const U = 'https://museum.example/hours'

describe('внешние ссылки текста', () => {
  it('находит адреса в атрибутах и в тексте, пропускает свои', () => {
    expect(safety.extractExternalUrls(
      '<a href="https://a.example/x?p=1&amp;q=2#top">a</a> (https://b.example/y). <a href=\'//c.example/z\'>c</a>' +
      '<img src="https://metravel.by/i.jpg"><img src="https://metravelprod.s3.eu-north-1.amazonaws.com/i.jpg"> 10//20',
    )).toEqual(['https://a.example/x?p=1&q=2', 'https://b.example/y', 'https://c.example/z'])
  })

  it('сохраняет скобки внутри адреса', () => {
    expect(safety.extractExternalUrls('(см. https://pl.example/Zamek_(Ojców))')).toEqual([new URL('https://pl.example/Zamek_(Ojców)').href])
  })

  it('берёт адрес с апострофом целиком и снимает пунктуацию текста вместе со скобкой', () => {
    expect(safety.extractExternalUrls(`<a href="https://fr.example/l&#39;abbaye">x</a> (см. https://a.example/x.)`))
      .toEqual(["https://fr.example/l'abbaye", 'https://a.example/x'])
  })
})

describe('вердикт по сайту', () => {
  it.each([
    ['ссылка на казино', page('<a href="https://vavadapoland.pl/">vavada</a>'), 'spam-link'],
    ['спам в заголовке', page('<p>x</p>', 'Казино онлайн'), 'spam-title'],
    ['спам-бренд в тексте', page('<p>Лучшие слоты Vavada тут</p>'), 'spam-text'],
    ['взлом', page('<h1>PWNED</h1>'), 'defaced'],
    ['тайский и китайский спам без пробелов', page('<p>เว็บสล็อตเว็บตรง 在线博彩公司</p>'), 'spam-text'],
    ['ссылка на поддельные лекарства', page('<a href="https://buycialis.example/">x</a>'), 'spam-link'],
    ['домен продаётся', page('<p>This domain is for sale</p>'), 'parked'],
    ['скрытая пачка чужих ссылок', page('<div style="position:absolute;left:-9999px"><a href="https://a.test/">1</a><a href="https://b.test/">2</a><a href="https://c.test/">3</a></div>'), 'hidden-links'],
  ])('%s — опасно', async (_name, reply, signal) => {
    expect(await verdictOf(U, { [U]: reply })).toMatchObject({ verdict: 'danger', signals: expect.arrayContaining([signal]) })
  })

  it('видит взлом на главной, когда внутренняя страница чистая или закрыта', async () => {
    const home = { 'https://museum.example/': page('<a href="https://best-casino.test/">x</a>') }
    expect((await verdictOf(U, home)).verdict).toBe('danger')
    expect((await verdictOf(U, { ...home, [U]: { status: 403 } })).verdict).toBe('danger')
  })

  it.each([
    ['магазин Casino', '<li>Casino</li><li>Caterina</li>'],
    ['зал дворца', '<a href="https://museum.example/glienicke-casino">Casino</a>'],
    ['specialised, бесспорно, hazardous, Казиново', '<p>specialised бесспорно hazardous Казиново</p>'],
    ['time slot online', '<p>Book a time slot online.</p>'],
    ['горнолыжная slotwiny', '<a href="https://slotwinyarena.pl/">x</a>'],
    ['одна ссылка для скринридера за краем экрана', '<a style="left:-9999px" href="https://a.test/">skip</a>'],
    ['адреса specialist, socialist, Порник', '<a href="https://specialist.example/">x</a><a href="https://socialist.example/">x</a><a href="https://www.pornic.example/">x</a>'],
    ['иконки соцсетей со спрятанной подписью', ['facebook.com', 'instagram.com', 'youtube.com', 'x.com'].map((host) => `<a style="text-indent:-9999px" href="https://${host}/m">x</a>`).join('')],
  ])('не ругается: %s', async (_name, body) => {
    expect((await verdictOf(U, { [U]: page(body) })).verdict).toBe('ok')
  })

  it.each(['Tickets and time slots', 'Kronborg Slot'])('не ругается на заголовок «%s»', async (title) => {
    expect((await verdictOf(U, { [U]: page('', title) })).verdict).toBe('ok')
  })

  it.each(['<', '<a ', '<script ', '<title>', '<meta ', '<!--', '<noscript>'])('битая разметка «%s» на 1,5 МБ разбирается быстро', async (unit) => {
    const started = Date.now()
    await verdictOf(U, { [U]: { html: unit.repeat(1500000 / unit.length) } })
    expect(Date.now() - started).toBeLessThan(5000)
  })

  it('различает пропавшие, переехавшие и непрочитанные', async () => {
    expect((await verdictOf(U, { [U]: { status: 404 } })).verdict).toBe('dead')
    expect((await verdictOf(U, { [U]: { error: 'ENOTFOUND' } })).verdict).toBe('dead')
    expect((await verdictOf(U, { [U]: { status: 403 } })).verdict).toBe('unreadable')
    expect((await verdictOf(U, { [U]: { error: 'ETIMEDOUT' } })).verdict).toBe('unreadable')
    expect((await verdictOf(U, { [U]: { status: 301, location: 'https://host.test/' } })).verdict).toBe('moved')
    expect((await verdictOf(U, { [U]: { html: '<meta http-equiv="refresh" content="0; url=https://host.test/">' } })).verdict).toBe('moved')
    expect((await verdictOf(U, { [U]: { html: '<script>window.location.href="https://host.test/"</script>' } })).verdict).toBe('moved')
    expect((await verdictOf(U, { [U]: { status: 301, location: 'https://www.museum.example/en' } })).verdict).toBe('ok')
  })

  it('ловит спам по пути перенаправления и петлю', async () => {
    expect((await verdictOf(U, { [U]: { status: 302, location: 'https://1xbet.test/' } })).verdict).toBe('danger')
    expect((await verdictOf(U, { [U]: { status: 302, location: U } })).verdict).toBe('unreadable')
  })

  it('битый адрес перенаправления не роняет проверку', async () => {
    expect((await verdictOf(U, { [U]: { status: 302, location: 'http://' } })).verdict).toBe('unreadable')
  })

  it('не идёт по перенаправлению для старого IE и для браузера без скриптов', async () => {
    const refresh = '<meta http-equiv="refresh" content="0; url=https://host.test/">'
    expect((await verdictOf(U, { [U]: page(`<!--[if lt IE 9]>${refresh}<![endif]--><noscript>${refresh}</noscript>`) })).verdict).toBe('ok')
  })

  it('домен из списка запрета опасен без запроса, площадка не открывается', async () => {
    const request = web()
    const results = await safety.checkUrls(['http://www.rik.by/news', 'https://pl.wikipedia.org/wiki/X'], { request })
    expect(results.map((r: { verdict: string }) => r.verdict)).toEqual(['danger', 'ok'])
    expect(request).not.toHaveBeenCalled()
  })

  it('чужой адрес под именем площадки проверяется', async () => {
    const url = 'https://www.google.com/url?q=https://1xbet.test/'
    expect((await verdictOf(url, { [url]: { status: 302, location: 'https://1xbet.test/' } })).verdict).toBe('danger')
  })

  it('не ходит во внутреннюю сеть', async () => {
    expect(['127.0.0.1', '192.168.50.36', '10.0.0.1', '::1', 'fd00::1', 'fe80::1%en0', '::ffff:10.0.0.1', '[::ffff:7f00:1]'].map(safety.isPrivateAddress)).toEqual(Array(8).fill(true))
    expect(safety.isPrivateAddress('93.184.216.34')).toBe(false)
    expect((await safety.checkUrls(['http://127.0.0.1:9/']))[0]).toMatchObject({ verdict: 'danger', signals: ['private'] })
  })

  it('держит не больше четырёх запросов к одному сайту', async () => {
    let active = 0
    let peak = 0
    const request = async () => {
      peak = Math.max(peak, ++active)
      await new Promise((resolve) => setImmediate(resolve))
      active--
      return { status: 200, html: '' }
    }
    await safety.checkUrls(Array.from({ length: 12 }, (_, i) => `https://museum.example/${i}`), { request })
    expect(peak).toBe(4)
  })
})

describe('отказ при записи', () => {
  const bad = { [U]: page('<h1>hacked by x</h1>') }
  const link = (url: string) => `<p><a href="${url}">сайт</a></p>`

  it('отклоняет новую опасную ссылку в любом поле и пропускает уже стоявшую', async () => {
    await expect(safety.assertSafeArticleWrite({ after: { recommendation: link(U) } }, { request: web(bad) })).rejects.toThrow('ссылки не прошли проверку')
    const request = web(bad)
    await safety.assertSafeArticleWrite({ before: { description: link(U) }, after: { description: `${link(U)}<p>правка</p>` } }, { request })
    expect(request).not.toHaveBeenCalled()
  })

  it('отклоняет запрещённый домен, написанный словами', async () => {
    await expect(safety.assertSafeArticleWrite({ after: { description: 'смотрите на mgst.net.' } }, { request: web() })).rejects.toThrow('mgst.net')
    await safety.assertSafeArticleWrite({ after: { description: 'смотрите на amgst.net и mgst.network' } }, { request: web() })
  })

  it('возврат из копии проходит с битой ссылкой, но не с опасной', async () => {
    const log = jest.fn()
    const lost = { before: { description: '' }, after: { description: link(U) } }
    await expect(safety.assertSafeArticleWrite(lost, { request: web({ [U]: { status: 404 } }) })).rejects.toThrow('страницы нет')
    await safety.assertSafeArticleWrite({ ...lost, restoring: true }, { request: web({ [U]: { status: 404 } }), log })
    expect(log).toHaveBeenCalledWith(expect.stringContaining('надо заменить'))
    await expect(safety.assertSafeArticleWrite({ ...lost, restoring: true }, { request: web(bad) })).rejects.toThrow('ссылки не прошли проверку')
  })

  it('разовый сбой DNS не превращается в пропавший домен', async () => {
    const request = web()
    request.mockRejectedValueOnce(Object.assign(new Error('dns'), { code: 'ENOTFOUND' }))
    expect((await safety.checkUrls([U], { request }))[0].verdict).toBe('ok')
  })

  it('непрочитанный сайт — предупреждение', async () => {
    const log = jest.fn()
    await safety.assertSafeArticleWrite({ after: { description: link(U) } }, { request: web({ [U]: { status: 403 } }), log })
    expect(log).toHaveBeenCalledWith(expect.stringContaining(U))
  })
})

describe('общая сессия записи', () => {
  const live = (record: unknown) => jest.fn(async () => ({ status: 200, text: async () => JSON.stringify(record) }))

  it('сравнивает запись с живой статьёй и помнит исходные ссылки для отката', async () => {
    const check = jest.fn(async () => [])
    const before = { id: 5, description: `<a href="${U}">x</a>` }
    const request = live(before)
    const guard = createLinkGuard(request, { check, known: new Map() })
    await guard('https://metravel.by/api/travels/upsert/', { method: 'PUT', json: { id: 5, description: '' } })
    await guard('/api/travels/upsert/', { method: 'PUT', body: JSON.stringify({ id: 5, description: U }) })
    expect(check).toHaveBeenLastCalledWith({ before, after: { id: 5, description: U }, restoring: false })
  })

  it('не затирает правку, сохранённую, пока проверялись ссылки', async () => {
    const versions = [{ id: 5, description: 'было', views: 1 }, { id: 5, description: 'было', views: 2 }, { id: 5, description: 'было' }, { id: 5, description: 'чужая правка' }]
    const request = jest.fn(async () => ({ status: 200, text: async () => JSON.stringify(versions.shift()) }))
    const guard = createLinkGuard(request, { check: jest.fn(async () => [{ url: U, verdict: 'ok' }]), known: new Map() })
    const write = () => guard('/api/travels/upsert/', { method: 'PUT', json: { id: 5, description: U } })
    await write()
    await expect(write()).rejects.toThrow('её изменили (description)')
  })

  it('сбой чтения не срывает автооткат, но новую ссылку без сверки не пропускает', async () => {
    const replies = [200, 502, 502, 502]
    const request = jest.fn(async () => ({ status: replies.shift(), text: async () => JSON.stringify({ id: 5 }) }))
    const check = jest.fn(async (): Promise<unknown[]> => [])
    const guard = createLinkGuard(request, { check, known: new Map() })
    const write = (id: number) => guard('/api/travels/upsert/', { method: 'PUT', json: { id } })
    await write(5)
    await write(5)
    await expect(write(6)).rejects.toThrow()
    check.mockResolvedValueOnce([{ url: U, verdict: 'ok' }])
    await expect(write(5)).rejects.toThrow('не удалось прочитать')
  })

  it('не трогает чтение и другие запросы, новую статью проверяет целиком', async () => {
    const check = jest.fn(async () => [])
    const request = live({})
    const guard = createLinkGuard(request, { check, known: new Map() })
    await guard('/api/travels/5/', { method: 'GET' })
    await guard('/api/quests/', { method: 'POST', json: {} })
    expect(check).not.toHaveBeenCalled()
    await guard('/api/travels/upsert/', { method: 'PUT', json: { id: null, description: U } })
    expect(check).toHaveBeenCalledWith({ before: null, after: { id: null, description: U }, restoring: false })
    expect(request).not.toHaveBeenCalled()
  })

  it('передаёт пометку восстановления из инструментов возврата', async () => {
    const check = jest.fn(async () => [])
    const guard = createLinkGuard(live({}), { check, known: new Map() })
    await guard('/api/travels/upsert/', { method: 'PUT', json: { id: 9 }, restoring: true })
    expect(check).toHaveBeenCalledWith(expect.objectContaining({ restoring: true }))
    for (const script of ['seo-edit', 'recover-travel-from-ssg', 'seo-fix-links', 'seo-rename', 'migrate-description-images']) {
      const source = fs.readFileSync(path.resolve(`scripts/${script}.js`), 'utf8')
      expect(source.split('restoring: true').length - 1).toBe(1)
    }
  })

  it('читает тело, отправленное буфером, как у seo-mass-augment', async () => {
    const check = jest.fn(async () => [])
    const guard = createLinkGuard(live({}), { check, known: new Map() })
    await guard('/api/travels/upsert/', { method: 'PUT', body: Buffer.from(JSON.stringify({ description: 'Замок' }), 'utf8') })
    expect(check).toHaveBeenCalledWith(expect.objectContaining({ after: { description: 'Замок' } }))
  })

  it('не выпускает запись, которую не смогла прочитать', async () => {
    const guard = createLinkGuard(live({}), { check: jest.fn(), known: new Map() })
    await expect(guard('/api/travels/upsert/', { method: 'PUT', body: new URLSearchParams('a=1') })).rejects.toThrow('ссылки не проверены')
  })
})

describe('еженедельный отчёт', () => {
  it('собирает адреса по статьям и отмечает новые находки', () => {
    const { links, mentions } = indexArticles([
      { id: 1, description: U, rich_text: { description: 'https://skip.example/' } },
      { id: 2, plus: `${U} и rik.by` },
    ])
    expect([...links]).toEqual([[U, [1, 2]]])
    expect(mentions).toMatchObject([{ url: 'rik.by', verdict: 'danger', articles: [2] }])
    const row = (url: string, verdict: string) => ({ url, verdict, reasons: ['причина'], articles: [1] })
    const previous = { checkedAt: 'раньше', found: [row(U, 'dead')] }
    const report = buildReport({ articles: 2, results: [row(U, 'dead'), row('https://b.example/', 'danger'), row('https://c.example/', 'ok')], previous, checkedAt: 'сейчас' })
    expect(report.found.map((f: { url: string; isNew: boolean }) => [f.url, f.isNew])).toEqual([['https://b.example/', true], [U, false]])
    expect(renderReport(report)).toContain('новая, статьи 1: https://b.example/')
  })
})

it('пустой год статьи остаётся пустым', () => {
  expect(buildUpsertPayload({ id: 1, year: null }).year).toBeNull()
  expect(buildUpsertPayload({ id: 1, year: 2020 }).year).toBe('2020')
})

describe('непрочитанное не считается чистым', () => {
  const home = 'https://museum.example/'
  const badCertificate = (html: string) => jest.fn(async (_url: string, options: { insecure?: boolean } = {}) => {
    if (!options.insecure) throw Object.assign(new Error('tls'), { code: 'CERT_HAS_EXPIRED' })
    return { status: 200, html }
  })

  it.each([
    ['оборванная страница', { [U]: { partial: true } }, 'не полностью'],
    ['оборванная главная', { [home]: { partial: true } }, 'главная сайта не прочиталась'],
    ['закрытая главная', { [home]: { status: 403 } }, 'главная сайта не прочиталась'],
    ['перенаправление без адреса', { [U]: { status: 302 } }, 'EREDIRECT'],
  ])('%s', async (_name, replies, reason) => {
    const result = await verdictOf(U, replies as Record<string, Reply>)
    expect(result).toMatchObject({ verdict: 'unreadable', reasons: [expect.stringContaining(reason)] })
  })

  it('взлом виден и на оборванной странице', async () => {
    expect((await verdictOf(U, { [U]: { ...page('<p>vavada casino online</p>'), partial: true } })).verdict).toBe('danger')
  })

  it('негодный сертификат: взлом ловится, «в порядке» не выдаётся', async () => {
    const [clean] = await safety.checkUrls([U], { request: badCertificate('<title>Музей</title>') })
    expect(clean).toMatchObject({ verdict: 'unreadable', reasons: [expect.stringContaining('CERT_HAS_EXPIRED')] })
    const [hacked] = await safety.checkUrls([U], { request: badCertificate('<title>Casino</title>') })
    expect(hacked.verdict).toBe('danger')
  })

  it('непроверенному перенаправлению на пропавший домен не верит', async () => {
    const request = jest.fn(async (url: string, options: { insecure?: boolean } = {}) => {
      if (url.includes('gone.test')) throw Object.assign(new Error('dns'), { code: 'ENOTFOUND' })
      if (!options.insecure) throw Object.assign(new Error('tls'), { code: 'CERT_HAS_EXPIRED' })
      return { status: 302, location: 'https://gone.test/' }
    })
    expect((await safety.checkUrls([U], { request }))[0].verdict).toBe('unreadable')
  })

  it('весь адрес со всеми перенаправлениями укладывается в 40 секунд', async () => {
    let now = Date.now()
    const started = now
    const clock = jest.spyOn(Date, 'now').mockImplementation(() => now)
    let hop = 0
    const request = async (_url: string, { timeoutMs }: { timeoutMs: number }) => {
      now += timeoutMs - 1
      return { status: 302, location: `/${++hop}` }
    }
    try {
      expect((await safety.openPage(U, request)).error).toBe('ELOOP')
      expect(now - started).toBeLessThanOrEqual(40000)
    } finally { clock.mockRestore() }
  })

  it('просмотренный переезд разрешён только на названный сайт', async () => {
    const from = 'https://yandex.ru/maps'
    expect((await verdictOf(from, { [from]: { status: 302, location: 'https://yandex.com/maps' } })).verdict).toBe('ok')
    expect((await verdictOf(from, { [from]: { status: 302, location: 'https://host.test/' } })).verdict).toBe('moved')
  })

  it.each(['X-Goog-Signature', 'sig', 'pwd', 'client_secret'])('ключ %s тоже закрывает ссылку от обхода', async (key) => {
    const request = web()
    expect((await safety.checkUrls([`https://museum.example/f?${key}=abc`], { request }))[0].verdict).toBe('unreadable')
    expect(request).not.toHaveBeenCalled()
  })

  it('скрывает ключ в адресе назначения и не падает на битом пути', async () => {
    const moved = await verdictOf(U, { [U]: { status: 302, location: 'https://host.test/?token=abc' } })
    expect(safety.describeResult(moved)).toContain('host.test/?token=***')
    expect(safety.maskUrl('https://museum.example/%FF?token=abc')).toBe('https://museum.example/%FF?token=***')
  })

  it.each([['времени', { budgetMs: 0 }], ['объёма', { budgetChars: 0 }]])('за пределом %s сайты не открываются, а ссылка остаётся без вердикта', async (_name, budget) => {
    const request = web()
    const [result] = await safety.checkUrls([U], { request, ...budget })
    expect(result).toMatchObject({ verdict: 'unreadable', reasons: [expect.stringContaining('исчерпан предел')] })
    expect(request).not.toHaveBeenCalled()
  })

  it('чтение каталога ограничено страницами и временем и не даёт неполный отчёт', async () => {
    const endless = jest.fn(async () => ({ results: [{ id: 1 }], next: 'ещё' }))
    await expect(readArticles({ get: endless })).rejects.toThrow('каталог длиннее 50 страниц')
    expect(endless).toHaveBeenCalledTimes(50)
    await expect(readArticles({ get: endless, budgetMs: 0 })).rejects.toThrow('за отведённое время')
    await expect(readArticles({ get: () => new Promise(() => {}), budgetMs: 20 })).rejects.toThrow('за отведённое время')
    const get = jest.fn(async (endpoint: string) => (endpoint.includes('?') ? { results: [{ id: 1 }, { id: 2 }], next: null } : { endpoint }))
    expect(await readArticles({ get })).toHaveLength(2)
  })

  it('неполный обход завершается ошибкой и не заменяет прошлый отчёт', async () => {
    const directory = makeTempDir('article-links-')
    const log = jest.spyOn(console, 'log').mockImplementation(() => {})
    const read = async () => [{ id: 1, description: U }]
    const crawl = (options: Record<string, number>) => runAll(directory, {
      read, check: (urls: string[]) => safety.checkUrls(urls, { request: web(), ...options }),
    })
    try {
      await crawl({})
      const complete = fs.readFileSync(path.join(directory, 'latest.json'), 'utf8')
      await expect(crawl({ budgetMs: 0 })).rejects.toThrow('обход неполный, отчёт не записан: не проверено ссылок 1')
      expect(fs.readFileSync(path.join(directory, 'latest.json'), 'utf8')).toBe(complete)
    } finally {
      log.mockRestore()
      removeDir(directory)
    }
  })

  it('ссылку с чужим доступом не открывает', async () => {
    const request = web()
    const results = await safety.checkUrls(['https://me:secret@museum.example/', 'https://museum.example/f?access_token=abc'], { request })
    expect(results.map(({ verdict }: { verdict: string }) => verdict)).toEqual(['danger', 'unreadable'])
    expect(request).not.toHaveBeenCalled()
    expect(results.map(safety.describeResult).join()).not.toMatch(/secret|abc/)
  })

  it.each<[string, http.RequestListener]>([
    ['обрыв настоящего соединения', (_request, response) => {
      response.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': '5000' })
      response.write('<title>Музей</title>', () => response.destroy())
    }],
    ['пустой ответ', (_request, response) => { response.writeHead(200, { 'Content-Type': 'text/html' }).end() }],
    ['незнакомое сжатие', (_request, response) => { response.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'zstd' }).end('мусор') }],
  ])('%s помечает страницу непрочитанной', async (_name, listener) => {
    const server = http.createServer(listener)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo
    const get = http.get
    const spy = jest.spyOn(http, 'get').mockImplementation(((_url: string, _options: unknown, done: (response: http.IncomingMessage) => void) =>
      get({ host: '127.0.0.1', port, agent: false }, done)) as unknown as typeof http.get)
    try {
      expect((await safety.checkUrls(['http://museum.example/']))[0].verdict).toBe('unreadable')
    } finally {
      spy.mockRestore()
      await new Promise((resolve) => server.close(resolve))
    }
  })
})

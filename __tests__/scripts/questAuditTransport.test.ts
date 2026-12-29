/** @jest-environment node */
const { createQuestAuditTransport } = require('@/scripts/lib/questAuditTransport')
const { fetchPublishedRouteCatalog } = require('@/scripts/lib/questBundles')
const { runDistanceAudit, parseArgs } = require('@/scripts/quest-gates')
const { runNodeCli } = require('./cli-test-utils')
const path = require('node:path')

const origin = 'https://routes.invalid'
const detail = origin + '/api/quests/by-quest-id/q/?lang=ru'
const options = { userAgent: 'test' }
const totalMs = 900_000
const MiB = 1024 * 1024
const json = (item: unknown) => ({ status: 200, body: [Buffer.from(JSON.stringify(item))] })
const emptyResponse = (size: number) => ({ status: 200, body: [Buffer.from('{}'), Buffer.alloc(size - 2, 32)] })

describe('shared #5335 audit transport', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it('uses the strict 200-row catalog even with --source --verify-routes', () => {
    const script = `
      require('node:child_process').spawnSync = () => ({ status: 1, stderr: 'local fixture' })
      global.fetch = async (url) => {
        console.log('audit GET', url)
        return Response.json({ results: [] })
      }
      require('node:module').runMain()
    `
    const result = runNodeCli(['-e', script, path.resolve('scripts/quest-gates.js'),
      '--source=scripts/hel-jurata-quest-data.js', '--api-url=' + origin, '--verify-routes', '--route-check-limit=1'])
    expect(result.status).toBe(1)
    expect(result.stdout).toContain('audit GET ' + origin + '/api/quests/?page_size=200')
    expect(result.stdout).toContain('неполный')
    expect(result.stdout.match(/audit GET/g)).toHaveLength(1)
  })

  it('keeps the first unread row pending after 800 detail GETs and resumes in the same mode', async () => {
    const rows = Array.from({ length: 801 }, (_, i) => ({ quest_id: 'q-' + i, tags: [] }))
    const fetchImpl = jest.fn(async (url: string) => {
      const { searchParams, pathname } = new URL(url)
      if (pathname === '/api/quests/') {
        const n = Number(searchParams.get('page') || 1)
        return json({ count: rows.length, results: rows.slice((n - 1) * 200, n * 200),
          next: n < 5 ? '/api/quests/?page=' + (n + 1) + '&page_size=200' : null })
      }
      return json({ quest_id: pathname.split('/')[4], source_locale: 'ru', content_locale: 'ru',
        intro: { story: 'Прогулка по городу.' }, steps: [] })
    })
    const read = () => fetchPublishedRouteCatalog(origin, 'test', createQuestAuditTransport(origin, { fetchImpl }).readJson)
    const first = await read()
    const counters = await runDistanceAudit(first.catalog, { loadBundle: first.loadBundle, report: jest.fn() })
    expect(counters).toMatchObject({ stopped: true, processed: 800, unprocessed: 1, failed: 1, resume: expect.stringMatching(/^800\./) })
    expect(fetchImpl).toHaveBeenCalledTimes(805)
    const second = await read()
    const resume = parseArgs(['--audit-published-distance', '--resume-routes=' + counters.resume]).resumeRoutes
    const wave = { loadBundle: second.loadBundle, resume, report: jest.fn() }
    await expect(runDistanceAudit(second.catalog, { ...wave, verify: true })).rejects.toThrow(/курсор/)
    await expect(runDistanceAudit(second.catalog, wave)).resolves.toMatchObject({ processed: 1, failed: 0, unprocessed: 0 })
    expect(fetchImpl).toHaveBeenCalledTimes(811)
    expect(fetchImpl.mock.calls[810][0]).toBe(origin + '/api/quests/by-quest-id/q-800/?lang=ru')
  })

  it('enforces the decoded 4 MiB limit incrementally before JSON parsing', async () => {
    const fetchImpl = jest.fn(async () => emptyResponse(4 * MiB + 1))
    const transport = createQuestAuditTransport(origin, { fetchImpl })
    await expect(transport.readJson(detail, options)).rejects.toThrow(/слишком большой/)
    await expect(transport.readJson(detail, options)).rejects.toThrow()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('shares 64 MiB between pages and details, refuses another GET before dispatch', async () => {
    const body = emptyResponse(4 * MiB)
    const fetchImpl = jest.fn(async () => body)
    const transport = createQuestAuditTransport(origin, { fetchImpl })
    await transport.readJson(origin + '/api/quests/?page_size=200', options)
    for (let n = 0; n < 15; n++) expect(await transport.readJson(detail, options)).toEqual({})
    await expect(transport.readJson(detail, options)).rejects.toThrow(/лимит/)
    expect(fetchImpl).toHaveBeenCalledTimes(16)
  })

  it('cancels the signal during admission so a late grant cannot start a request', async () => {
    jest.useFakeTimers()
    let now = 0
    let release!: () => void
    const waiting = new Promise<void>(resolve => { release = resolve })
    const sent = jest.fn()
    const fetchImpl = jest.fn(async (_url: string, init: RequestInit) => {
      await waiting
      init.signal!.throwIfAborted()
      sent()
      return json({})
    })
    const transport = createQuestAuditTransport(origin, { fetchImpl, now: () => now })
    now = totalMs - 5
    const rejected = expect(transport.readJson(detail, options)).rejects.toThrow(/срок/)
    await jest.advanceTimersByTimeAsync(5)
    await rejected
    expect(fetchImpl.mock.calls[0][1].signal?.aborted).toBe(true)
    release()
    await waiting
    expect(sent).not.toHaveBeenCalled()
    expect(jest.getTimerCount()).toBe(0)
  })

  it('includes streaming the body in the 30 second request timeout', async () => {
    jest.useFakeTimers()
    const body = { [Symbol.asyncIterator]: () => ({ next: () => new Promise(() => {}) }) }
    const fetchImpl = jest.fn(async () => ({ status: 200, body }))
    const transport = createQuestAuditTransport(origin, { fetchImpl })
    const rejected = expect(transport.readJson(detail, options)).rejects.toThrow(/срок/)
    await jest.advanceTimersByTimeAsync(30_000)
    await rejected
    expect(jest.getTimerCount()).toBe(0)
  })

  it('will not dispatch a paced POST if the shared deadline expires during its wait', async () => {
    let now = 0
    const fetchImpl = jest.fn(async () => json({}))
    const wait = jest.fn(async () => { now = totalMs })
    const transport = createQuestAuditTransport(origin, { fetchImpl, now: () => now, wait })
    await transport.readJson(detail, options)
    now = totalMs - 7000
    await expect(transport.route([], 'test', true)).rejects.toThrow(/срок/)
    expect(wait).toHaveBeenCalledWith(6100)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})

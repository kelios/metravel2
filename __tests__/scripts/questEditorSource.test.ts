/** @jest-environment node */
// #5265: правила ответа берутся только из staff-списка шагов; всё, что нельзя сверить, — отказ.
// Квест и правила синтетические.
const { readEditorQuestSource, metadataOnly, requireEditorPattern } = require('@/scripts/lib/questTranslation/editorSource')

const origin = 'http://localhost:8000'
const questId = 'synthetic-only'
const row = (id: number, pattern: unknown = { type: 'any' }) => ({ id, step_id: `s-${id}`, order: id, is_intro: false, point_role: 'required', title: `Synthetic ${id}`, location: '', story: '', task: '', hint: '', answer_pattern: pattern })
const bundle = (rows = [row(1), row(2)]) => ({ id: 7, quest_id: questId, source_locale: 'ru', content_locale: 'ru', title: 'Synthetic', intro: null, steps: rows })
const results = (rows = [row(1), row(2)]) => ({ count: rows.length, next: null, results: rows })
const source = (readPublicBundle: any, readStaffPage: any, options: object = {}) => readEditorQuestSource({ questId, origin, readPublicBundle, readStaffPage, ...options })

describe('protected editor source', () => {
  it('only takes answer rules from staff and repeats both snapshots', async () => {
    const publicRows = [row(1, { type: 'exact', value: 'public-fake' }), row(2)]
    const protectedRows = [row(1, { type: 'exact', value: 'synthetic-staff' }), row(2)]
    const publicRead = jest.fn(async () => metadataOnly(bundle(publicRows)))
    const staffRead = jest.fn(async () => results(protectedRows))
    const actual = await source(publicRead, staffRead)
    expect(actual.steps[0].answer_pattern).toEqual({ type: 'exact', value: 'synthetic-staff' })
    expect(actual.steps[1].answer_pattern).toEqual({ type: 'any' })
    expect(publicRead).toHaveBeenCalledTimes(2)
    expect(staffRead.mock.calls).toEqual([['/api/quest-steps/?quest=7&perPage=100'], ['/api/quest-steps/?quest=7&perPage=100']])
    expect(metadataOnly(bundle(publicRows)).steps.every((step: any) => !('answer_pattern' in step))).toBe(true)
  })
  it.each([undefined, null, {}, { type: 'regex', value: 'x' }, { type: 'exact_any', value: 'not json' }, { type: 'range', value: { min: 2, max: 1 } }, { type: 'approx', value: { target: 1, tolerance: 0 } },
    { type: 'exact', value: '' }, { type: 'exact_any', value: '[]' }, { type: 'any_text', value: { min_length: null } }, { type: 'toString' }])('refuses undefined, malformed and unsupported rules %#', (pattern) => {
    expect(() => requireEditorPattern(pattern)).toThrow('editor quest source:')
  })
  it('accepts explicit any separately from an absent rule', () => {
    expect(requireEditorPattern({ type: 'any' })).toEqual({ type: 'any' })
  })
  it.each([
    { type: 'any', value: '' }, { type: 'any_number', value: '' }, { type: 'any_text', value: '' },
    { type: 'exact_any', value: '["один"]' }, { type: 'range', value: '{"min":"1,5","max":3}' }, { type: 'approx', value: '{"target":0,"tolerance":2}' },
    { type: 'number', value: '1,5' }, { type: 'one_of', values: ['один'] },
  ])('accepts every rule the server understands %#', (pattern) => {
    expect(requireEditorPattern(pattern)).toBe(pattern)
  })
  it('an explicit null in values is not covered up by value, exactly like on the server', () => {
    expect(() => requireEditorPattern({ type: 'exact_any', values: null, value: '["один"]' })).toThrow('malformed_answer_rule')
  })
  it('refuses to describe one_of and number for translation instead of turning them into any', () => {
    expect(() => requireEditorPattern({ type: 'number', value: '5' }, { translation: true })).toThrow('unsupported_translation_rule')
  })
  it('names the quest and the step but never the rule when a rule is broken', async () => {
    const broken = [row(1, { type: 'range', value: '{"min":"СЕКРЕТ","max":1}' }), row(2)]
    const error = await source(async () => metadataOnly(bundle()), async () => results(broken)).catch((caught: Error) => caught)
    expect((error as Error).message).toBe('synthetic-only: editor quest source: invalid_staff_rule step 1')
  })
  it('names the missing editor rights when staff rows come back in the public form', async () => {
    const publicForm = [row(1), row(2)].map(({ answer_pattern: _rule, ...step }) => ({ ...step, answer_input: { mode: 'checked' } }))
    await expect(source(async () => metadataOnly(bundle()), async () => results(publicForm as any))).rejects.toThrow('нужна учётная запись редактора')
  })
  it('a reading scan takes one snapshot, a missing quest keeps its 404', async () => {
    const publicRead = jest.fn(async () => metadataOnly(bundle()))
    await source(publicRead, async () => results(), { confirm: false })
    expect(publicRead).toHaveBeenCalledTimes(1)
    const missing = Object.assign(new Error('нет квеста'), { statusCode: 404 })
    await expect(source(async () => { throw missing }, async () => results())).rejects.toBe(missing)
  })
  it.each([401, 403])('stops after denied staff read (HTTP %i)', async (status) => {
    const a = jest.fn(async () => { throw new Error(`denied ${status}`) })
    await expect(source(async () => metadataOnly(bundle()), a)).rejects.toThrow(`denied ${status}`)
    expect(a).toHaveBeenCalledTimes(1)
  })
  it.each(['missing', 'extra', 'duplicate', 'misordered', 'foreign', 'unauthorized', 'metadata'])('rejects invalid staff %s', async mode => {
    let rows = [row(1), row(2)]
    if (mode === 'missing') rows = [row(1)]
    if (mode === 'extra') rows = [...rows, row(3)]
    if (mode === 'duplicate') rows = [row(1), row(1)]
    if (mode === 'misordered') rows.reverse()
    if (mode === 'foreign') rows[0] = { ...rows[0], quest: 8 } as any
    if (mode === 'unauthorized') delete (rows[0] as any).answer_pattern
    if (mode === 'metadata') rows[0] = { ...rows[0], title: 'different' }
    await expect(source(async () => metadataOnly(bundle()), async () => results(rows))).rejects.toThrow('editor quest source:')
  })
  it('rejects changed source text between snapshots', async () => {
    let n = 0
    await expect(source(async () => ({ ...metadataOnly(bundle()), title: `snapshot ${++n}` }), async () => results())).rejects.toThrow('public_source_changed')
  })
  it('rejects changed staff rule even when the public text is unchanged', async () => {
    let n = 0
    await expect(source(async () => metadataOnly(bundle()), async () => results([row(1, { type: 'exact', value: `synthetic${++n}` }), row(2)]))).rejects.toThrow('staff_source_changed')
  })
  it.each(['https://external.example/api/quest-steps/?quest=7&page=2&perPage=100', '/api/quest-steps/?quest=8&page=2&perPage=100', '/api/quest-steps/?quest=7&page=1&perPage=100', '/api/quest-steps/?quest=7&quest=7&page=2&perPage=100'])('rejects unsafe pagination before the second request', async next => {
    const rows = Array.from({ length: 101 }, (_, i) => row(i + 1))
    const staff = jest.fn(async () => ({ count: 101, next, results: rows.slice(0, 100) }))
    await expect(source(async () => metadataOnly(bundle(rows)), staff)).rejects.toThrow('editor quest source:')
    expect(staff).toHaveBeenCalledTimes(1)
  })
  it('accepts contiguous same-origin pagination and verifies both pages twice', async () => {
    const rows = Array.from({ length: 101 }, (_, i) => row(i + 1))
    const staff = jest.fn(async (endpoint: string) => endpoint.includes('page=2')
      ? { count: 101, next: null, results: rows.slice(100) }
      : { count: 101, next: `${origin}/api/quest-steps/?quest=7&page=2&perPage=100`, results: rows.slice(0, 100) })
    const actual = await source(async () => metadataOnly(bundle(rows)), staff)
    expect(actual.steps).toHaveLength(101)
    expect(staff).toHaveBeenCalledTimes(4)
  })
})

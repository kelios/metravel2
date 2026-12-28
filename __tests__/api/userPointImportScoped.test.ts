import { scopedUserPointImport } from '@/api/userPointImportScoped'
import { canConfirmScopedImport, decodeScopedImportCommit, decodeScopedImportPreview, InvalidScopedImportReceipt } from '@/api/pointImportCodec'

const mockUploadFormData = jest.fn()
jest.mock('@/api/client', () => ({ apiClient: { uploadFormData: (...args: unknown[]) => mockUploadFormData(...args) } }))

const owner = '7'
const previewId = 'a1234567-1234-4123-8123-123456789abc'
const commitId = 'b1234567-1234-4123-8123-123456789abc'
const errors = Array.from({ length: 6 }, (_, index) => ({ index, name: null, reason: 'error-' + index }))
const point = { name: 'valid row', latitude: 53.9, longitude: 27.56, status: 'planned', source: 'geojson', category_ids: [] }
const previewWire = {
  expected_owner: owner, dry_run: true, import_id: previewId, importId: previewId, dedupe_policy: 'merge', source: 'geojson',
  points_preview: [point], summary: { total_parsed: 7, valid: 1, created: 0, updated: 0, skipped: 6, duplicates: 0, errors, warnings: [] },
}
const commitCounts = { total_parsed: 7, created: 1, updated: 0, skipped: 6, errors }
const commitWire = {
  expected_owner: owner, dry_run: false, import_id: commitId, importId: commitId, dedupe_policy: 'merge', source: 'geojson', totalParsed: 7,
  ...commitCounts, summary: { ...commitCounts, valid: 1, duplicates: 0, warnings: [] },
}
const options = () => ({ owner, assertCurrent: jest.fn(), dedupePolicy: 'merge' as const })
const asset = () => ({ uri: 'blob:fixture', name: 'points.geojson', file: new File(['{}'], 'points.geojson', { type: 'application/geo+json' }) })

describe('paired point import owner/phase and receipt contract', () => {
  beforeEach(() => { mockUploadFormData.mockReset() })

  it('uses the exact scoped multipart path, preserves the file and distinct phase IDs', async () => {
    const file = asset()
    const scope = options()
    mockUploadFormData.mockResolvedValueOnce(previewWire).mockResolvedValueOnce(commitWire)
    const preview = await scopedUserPointImport.previewImport(file, scope)
    const result = await scopedUserPointImport.importPoints(file, scope)
    expect(preview.importId).toBe(previewId)
    expect(result.importId).toBe(commitId)
    expect(canConfirmScopedImport(result, preview)).toBe(true)
    expect(result.updated).toBe(0)
    expect(preview.summary.created).toBe(0)
    expect(mockUploadFormData).toHaveBeenCalledTimes(2)
    for (const [index, call] of mockUploadFormData.mock.calls.entries()) {
      expect(call[0]).toBe('/user-points/import-owner-v1/execute/')
      expect(call[2]).toBe('POST')
      expect(call[4]).toEqual({ expectedOwner: owner, assertCurrent: scope.assertCurrent, retryTransient: false, retryAuth: false })
      expect(call[1].get('file')).toBe(file.file)
      expect(call[1].get('dedupe_policy')).toBe('merge')
      expect(call[1].get('dry_run')).toBe(index === 0 ? 'true' : null)
    }
  })

  it.each([
    { expected_owner: undefined }, { expected_owner: 7 }, { expected_owner: '8' },
    { dry_run: undefined }, { dry_run: false }, { dryRun: false },
  ])('refuses an unproven preview owner/phase %j without returning private rows', async change => {
    mockUploadFormData.mockResolvedValueOnce({ ...previewWire, ...change })
    await expect(scopedUserPointImport.previewImport(asset(), options())).rejects.toBeInstanceOf(InvalidScopedImportReceipt)
    expect(mockUploadFormData).toHaveBeenCalledTimes(1)
  })

  it.each([
    { expected_owner: undefined }, { expected_owner: '8' }, { dry_run: undefined },
    { dry_run: true }, { dryRun: true },
  ])('refuses an unproven commit owner/phase %j', async change => {
    mockUploadFormData.mockResolvedValueOnce({ ...commitWire, ...change })
    await expect(scopedUserPointImport.importPoints(asset(), options())).rejects.toBeInstanceOf(InvalidScopedImportReceipt)
    expect(mockUploadFormData).toHaveBeenCalledTimes(1)
  })

  it('explicitly sends merge by default and cannot upgrade a wrong preview policy into authorization', async () => {
    const file = asset()
    mockUploadFormData.mockResolvedValueOnce({ ...previewWire, dedupe_policy: 'skip' })
    const preview = await scopedUserPointImport.previewImport(file, { owner, assertCurrent: jest.fn() })
    expect(mockUploadFormData.mock.calls[0][1].get('dedupe_policy')).toBe('merge')
    expect(preview.receiptConfirmed).toBe(false)
    expect(preview.summary.errors).toHaveLength(6)
    expect(mockUploadFormData).toHaveBeenCalledTimes(1)
  })

  it('never sends a second or legacy upload when a dedicated-route commit fails on old backend', async () => {
    mockUploadFormData.mockResolvedValueOnce(previewWire)
      .mockRejectedValueOnce(Object.assign(new Error('old backend route absent'), { status: 404 }))
    const scope = options()
    const preview = await scopedUserPointImport.previewImport(asset(), scope)
    expect(preview.receiptConfirmed).toBe(true)
    await expect(scopedUserPointImport.importPoints(asset(), scope)).rejects.toMatchObject({ status: 404 })
    expect(mockUploadFormData).toHaveBeenCalledTimes(2)
    expect(mockUploadFormData.mock.calls.map(call => call[0])).toEqual([
      '/user-points/import-owner-v1/execute/', '/user-points/import-owner-v1/execute/',
    ])
  })

  it('refuses invalid owner and locally retired selection before dispatch', async () => {
    await expect(scopedUserPointImport.previewImport(asset(), { ...options(), owner: '01' })).rejects.toMatchObject({ name: 'AbortError' })
    const retired = jest.fn().mockImplementationOnce(() => undefined).mockImplementation(() => { throw Object.assign(new Error('retired'), { name: 'AbortError' }) })
    await expect(scopedUserPointImport.importPoints(asset(), { ...options(), assertCurrent: retired })).rejects.toMatchObject({ name: 'AbortError' })
    expect(mockUploadFormData).not.toHaveBeenCalled()
  })

  it('does not return a delayed receipt after local scope retirement', async () => {
    let finish!: (value: unknown) => void
    let dispatched!: () => void
    const started = new Promise<void>(resolve => { dispatched = resolve })
    mockUploadFormData.mockImplementationOnce(() => { dispatched(); return new Promise(resolve => { finish = resolve }) })
    let active = true
    const pending = scopedUserPointImport.previewImport(asset(), { ...options(), assertCurrent: () => {
      if (!active) throw Object.assign(new Error('retired'), { name: 'AbortError' })
    } })
    await started
    active = false
    finish(previewWire)
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(mockUploadFormData).toHaveBeenCalledTimes(1)
  })

  it.each([
    { importId: undefined }, { importId: 'not-a-uuid' }, { totalParsed: 8 },
    { created: undefined }, { created: 0 }, { updated: -1 }, { skipped: 7 },
    { errors: undefined }, { errors: [errors[0], ...errors] }, { dedupe_policy: 'other' },
    { summary: { ...commitWire.summary, errors: errors.slice(1) } },
  ])('owner-proven contradictory commit %j remains unconfirmed, with no invented duplicates', change => {
    const preview = decodeScopedImportPreview(previewWire, owner, 'merge', 'untitled')
    const result = decodeScopedImportCommit({ ...commitWire, ...change }, owner, 'merge')
    expect(result.receiptConfirmed).toBe(false)
    expect(canConfirmScopedImport(result, preview)).toBe(false)
    expect(result.skippedDuplicates).toBeNull()
    // Supplied owner-proven diagnostic rows remain available even if counts fail.
    expect(result.errors.some(row => row.reason === 'error-5')).toBe(true)
  })

  it('rejects same-owner total or policy differing from the approved preview', () => {
    const preview = decodeScopedImportPreview(previewWire, owner, 'merge', 'untitled')
    const otherTotal = { ...commitWire, created: 2, totalParsed: 8, total_parsed: 8, summary: { ...commitWire.summary, created: 2, total_parsed: 8, valid: 2 } }
    const result = decodeScopedImportCommit(otherTotal, owner, 'merge')
    expect(result.receiptConfirmed).toBe(true)
    expect(canConfirmScopedImport(result, preview)).toBe(false)
    const policy = decodeScopedImportCommit({ ...commitWire, dedupe_policy: 'duplicate' }, owner, 'duplicate')
    expect(policy.receiptConfirmed).toBe(true)
    expect(canConfirmScopedImport(policy, preview)).toBe(false)
  })

  it('confirms skipped duplicates only from exact reconciled diagnostics and counts', () => {
    const skipPreview = decodeScopedImportPreview({
      ...previewWire, dedupe_policy: 'skip',
      summary: { ...previewWire.summary, skipped: 7, duplicates: 1 },
    }, owner, 'skip', 'untitled')
    const counts = { total_parsed: 7, created: 0, updated: 0, skipped: 7, errors }
    const result = decodeScopedImportCommit({
      ...commitWire, ...counts, dedupe_policy: 'skip', summary: { ...counts, valid: 1, duplicates: 1 },
    }, owner, 'skip')
    expect(canConfirmScopedImport(result, skipPreview)).toBe(true)
    expect(result.skippedDuplicates).toBe(1)
    const unknown = decodeScopedImportCommit({
      ...commitWire, ...counts, dedupe_policy: 'skip', summary: { ...counts, valid: 1, duplicates: 2 },
    }, owner, 'skip')
    expect(unknown.skippedDuplicates).toBeNull()
  })

  it.each([
    { points_preview: undefined, pointsPreview: [point] },
    { pointsPreview: [{ ...point, name: 'conflicting alias' }] },
    { points_preview: [point, { ...point, latitude: 'invalid' }] },
  ])('does not confirm malformed/ambiguous preview rows %j', change => {
    const preview = decodeScopedImportPreview({ ...previewWire, ...change }, owner, 'merge', 'untitled')
    expect(preview.receiptConfirmed).toBe(false)
    expect(preview.summary.errors).toHaveLength(6)
  })

  it('does not infer duplicate count from a missing scoped commit summary', () => {
    const counts = { total_parsed: 7, created: 0, updated: 0, skipped: 7, errors }
    const result = decodeScopedImportCommit({
      ...commitWire, ...counts, dedupe_policy: 'skip', summary: { ...counts, valid: 1 },
    }, owner, 'skip')
    expect(result.receiptConfirmed).toBe(false)
    expect(result.skippedDuplicates).toBeNull()
  })

  it.each([
    { dedupe_policy: undefined, dedupePolicy: 'merge' }, { dedupe_policy: 'skip' }, { dedupePolicy: 'duplicate' },
    { importId: previewId + '\n', import_id: previewId + '\n' }, { source: undefined }, { source: 'auto' },
    { summary: { ...previewWire.summary, total_parsed: undefined, totalParsed: 7 } },
    { summary: { ...previewWire.summary, errors: [errors[0], ...errors.slice(0, 5)] } },
    { summary: { ...previewWire.summary, errors: [{ ...errors[0], message: 'conflicting reason' }, ...errors.slice(1)] } },
  ])('wrong policy/metadata or diagnostic preview %j is unconfirmed', change => {
    const preview = decodeScopedImportPreview({ ...previewWire, ...change }, owner, 'merge', 'untitled')
    expect(preview.receiptConfirmed).toBe(false)
    expect(preview.summary.errors.length).toBeGreaterThan(0)
  })

  it.each([
    { totalParsed: undefined }, { total_parsed: undefined }, { created: undefined, imported: 1 },
    { source: undefined }, { source: 'auto' }, { dedupe_policy: undefined, dedupePolicy: 'merge' },
    { importId: commitId + '\n', import_id: commitId + '\n' },
    { summary: { ...commitWire.summary, total_parsed: undefined, totalParsed: 7 } },
    { summary: { ...commitWire.summary, duplicates: 8 } },
    { summary: { ...commitWire.summary, errors: [{ ...errors[0], message: 'different' }, ...errors.slice(1)] } },
  ])('missing canonical commit field or contradictory metadata %j cannot confirm', change => {
    const result = decodeScopedImportCommit({ ...commitWire, ...change }, owner, 'merge')
    expect(result.receiptConfirmed).toBe(false)
    expect(result.skippedDuplicates).toBeNull()
  })

  it.each(['skip', 'duplicate'] as const)('rejects positive updates under %s policy even with balanced totals', policy => {
    const counts = { total_parsed: 1, totalParsed: 1, created: 0, updated: 1, skipped: 0, errors: [] }
    const result = decodeScopedImportCommit({
      ...commitWire, ...counts, dedupe_policy: policy, summary: { ...counts, valid: 1, duplicates: 0 },
    }, owner, policy)
    expect(result.receiptConfirmed).toBe(false)
    expect(result.skippedDuplicates).toBeNull()
  })

  it.each(['merge', 'duplicate'] as const)('rejects non-error skips under %s policy', policy => {
    const counts = { total_parsed: 7, totalParsed: 7, created: 0, updated: 0, skipped: 7, errors }
    const result = decodeScopedImportCommit({
      ...commitWire, ...counts, dedupe_policy: policy, summary: { ...counts, valid: 1, duplicates: 1 },
    }, owner, policy)
    expect(result.receiptConfirmed).toBe(false)
  })

  it('allows valid error source-position gaps, while duplicate positions remain unconfirmed', () => {
    const sparse = [{ ...errors[0], index: 1 }, { ...errors[1], index: 5 }]
    const counts = { total_parsed: 7, totalParsed: 7, created: 5, updated: 0, skipped: 2, errors: sparse }
    const result = decodeScopedImportCommit({
      ...commitWire, ...counts, summary: { ...counts, valid: 5, duplicates: 0 },
    }, owner, 'merge')
    expect(result.receiptConfirmed).toBe(true)
    const repeated = [sparse[0], sparse[0]]
    const duplicate = decodeScopedImportCommit({
      ...commitWire, ...counts, errors: repeated, summary: { ...counts, errors: repeated, valid: 5, duplicates: 0 },
    }, owner, 'merge')
    expect(duplicate.receiptConfirmed).toBe(false)
  })

  it('keeps six all-invalid preview issues reachable; missing counts never become zero', () => {
    const preview = decodeScopedImportPreview({
      ...previewWire, points_preview: [],
      summary: { ...previewWire.summary, total_parsed: 6, valid: 0 },
    }, owner, 'merge', 'untitled')
    expect(preview.receiptConfirmed).toBe(true)
    expect(preview.points).toEqual([])
    expect(preview.summary.errors).toHaveLength(6)
    const incomplete = decodeScopedImportPreview({
      ...previewWire, summary: { ...previewWire.summary, total_parsed: undefined },
    }, owner, 'merge', 'untitled')
    expect(incomplete.receiptConfirmed).toBe(false)
    expect(incomplete.summary.totalParsed).toBeNull()
    expect(incomplete.summary.errors).toHaveLength(6)
  })
})

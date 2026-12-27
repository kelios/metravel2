import { userPointsApi } from '@/api/userPoints';

const mockUploadFormData = jest.fn();

jest.mock('@/api/client', () => ({
  apiClient: {
    uploadFormData: (...args: any[]) => mockUploadFormData(...args),
  },
}));

describe('userPointsApi.importPoints', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUploadFormData.mockResolvedValue({ created: 1, updated: 0, skipped: 0, errors: [] });
  });

  it('uses DocumentPickerAsset.file on web without fetching blob uri', async () => {
    const previousFetch = (global as any).fetch;
    const fetchMock = jest.fn();
    (global as any).fetch = fetchMock;

    try {
      const webFile = new File(['{"type":"FeatureCollection","features":[]}'], 'points.geojson', {
        type: 'application/geo+json',
      });
      const asset = {
        uri: 'blob:https://metravel.by/test',
        name: 'points.geojson',
        file: webFile,
      };

      await userPointsApi.importPoints(asset as any);

      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockUploadFormData).toHaveBeenCalledTimes(1);
      const formData = mockUploadFormData.mock.calls[0][1] as FormData;
      expect(formData.get('file')).toBe(webFile);
      // Backend now parses server-side: no dry_run on the real import.
      expect(formData.get('dry_run')).toBeNull();
    } finally {
      (global as any).fetch = previousFetch;
    }
  });

  it('uploads KMZ as-is (backend extracts KML server-side)', async () => {
    const kmzFile = new File(['PK-fake-zip'], 'Saved Places.kmz', {
      type: 'application/vnd.google-earth.kmz',
    });
    const asset = {
      uri: 'blob:https://metravel.by/test',
      name: 'Saved Places.kmz',
      file: kmzFile,
    };

    await userPointsApi.importPoints(asset as any);

    expect(mockUploadFormData).toHaveBeenCalledTimes(1);
    const formData = mockUploadFormData.mock.calls[0][1] as FormData;
    // The original .kmz is forwarded untouched — no client-side jszip extraction.
    expect(formData.get('file')).toBe(kmzFile);
  });

  it('forwards dedupe/default options as form fields', async () => {
    const webFile = new File(['{}'], 'p.geojson', { type: 'application/geo+json' });
    await userPointsApi.importPoints({ uri: 'x', name: 'p.geojson', file: webFile } as any, {
      dedupePolicy: 'skip',
      defaultColor: 'red',
      defaultStatus: 'want_to_visit',
    });

    const formData = mockUploadFormData.mock.calls[0][1] as FormData;
    expect(formData.get('dedupe_policy')).toBe('skip');
    expect(formData.get('default_color')).toBe('red');
    expect(formData.get('default_status')).toBe('want_to_visit');
  });
});

describe('userPointsApi.previewImport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sends dry_run=true and normalizes points_preview + summary', async () => {
    mockUploadFormData.mockResolvedValue({
      import_id: 'abc',
      dry_run: true,
      source: 'geojson',
      dedupe_policy: 'merge',
      points_preview: [
        {
          name: 'A',
          description: 'desc',
          latitude: 53.9,
          longitude: 27.56,
          address: null,
          color: 'brown',
          status: 'planned',
          source: 'geojson',
          original_id: null,
          category_ids: ['1'],
        },
      ],
      summary: {
        total_parsed: 1,
        valid: 1,
        created: 0,
        updated: 0,
        skipped: 0,
        duplicates: 0,
        warnings: ['w'],
        errors: [],
      },
    });

    const webFile = new File(['{}'], 'p.geojson', { type: 'application/geo+json' });
    const result = await userPointsApi.previewImport({ uri: 'x', name: 'p.geojson', file: webFile } as any);

    const formData = mockUploadFormData.mock.calls[0][1] as FormData;
    expect(formData.get('dry_run')).toBe('true');
    expect(formData.get('file')).toBe(webFile);

    expect(result.importId).toBe('abc');
    expect(result.dryRun).toBe(true);
    expect(result.source).toBe('geojson');
    expect(result.dedupePolicy).toBe('merge');
    expect(result.points).toHaveLength(1);
    expect(result.points[0]).toMatchObject({
      name: 'A',
      latitude: 53.9,
      longitude: 27.56,
      color: 'brown',
      status: 'planned',
      categoryIds: ['1'],
    });
    expect(result.summary).toMatchObject({ totalParsed: 1, valid: 1, warnings: ['w'], errors: [] });
  });

  it.each([{}, { dry_run: false }, { dry_run: true, dryRun: false }, { dry_run: 'true' }])(
    'rejects unverified previews %j', async raw => {
      mockUploadFormData.mockResolvedValueOnce(raw);
      await expect(userPointsApi.previewImport(new File([], 'input.json'))).rejects.toThrow();
    },
  );

  it('does not silently invent policy, counters or points', async () => {
    mockUploadFormData.mockResolvedValueOnce({ dry_run: true, dedupe_policy: 'bad',
      points_preview: [null, {}, { latitude: 91, longitude: 0 }] });
    const result = await userPointsApi.previewImport(new File([], 'input.json'));
    expect(result).toMatchObject({ points: [], dedupePolicy: null, importId: null,
      summary: { valid: null, totalParsed: null, skipped: null, errors: [] } });
  });
});

describe('userPointsApi import receipts', () => {
  const file = new File(['{}'], 'fixture.json');

  it('preserves explicit zero and the legacy commit aliases', async () => {
    mockUploadFormData.mockResolvedValueOnce({
      id: 'legacy', dedupePolicy: 'skip', imported: 0, updated_count: 0, skipped_count: 1,
      parsed: 1, errors: [{ index: 0, reason: 'invalid' }],
    });
    expect(await userPointsApi.importPoints(file)).toMatchObject({
      importId: 'legacy', dedupePolicy: 'skip', created: 0, updated: 0, skipped: 1, totalParsed: 1,
      errors: [{ index: 0, reason: 'invalid' }],
    });
  });

  it('keeps a camelCase preview distinct from the subsequent commit', async () => {
    mockUploadFormData.mockResolvedValueOnce({
      importId: 'preview', dryRun: true, dedupePolicy: 'merge',
      pointsPreview: [{ name: 'Point', latitude: 0, longitude: 0, categoryIds: [1] }, null],
      summary: { totalParsed: 1, valid: 1, created: 0, updated: 0, skipped: 0 },
    }).mockResolvedValueOnce({
      importId: 'commit', dryRun: false, dedupePolicy: 'merge',
      summary: { totalParsed: 1, created: 1, updated: 0, skipped: 0 },
    });
    const preview = await userPointsApi.previewImport(file);
    expect(preview.points).toMatchObject([{ name: 'Point', latitude: 0, longitude: 0, categoryIds: ['1'] }]);
    expect(await userPointsApi.importPoints(file)).toMatchObject({ importId: 'commit', created: 1, skipped: 0 });
  });
});

describe('import receipts for uncertain writes', () => {
  const file = new File([], 'points.gpx');

  it.each([true, null, 'false', 0])('rejects invalid commit phase %j', async dryRun => {
    mockUploadFormData.mockResolvedValueOnce({ dry_run: false, dryRun, created: 1 });
    await expect(userPointsApi.importPoints(file)).rejects.toThrow();
  });

  it.each([-1, 0.1, NaN, Infinity, '0', null, Number.MAX_SAFE_INTEGER + 1])(
    'keeps invalid counters unknown (%j)', async value => {
      mockUploadFormData.mockResolvedValueOnce({ created: value, skipped: value, updated: value,
        total_parsed: value, points: [], errors: ['text', { index: 0, name: 'A', reason: 'problem', private: true }, {}] });
      expect(await userPointsApi.importPoints(file)).toEqual({
        importId: null, dedupePolicy: null, created: null, skipped: null, updated: null, totalParsed: null, skippedDuplicates: null,
        errors: [
          { index: null, name: null, reason: 'text' },
          { index: 0, name: 'A', reason: 'problem' },
          { index: null, name: null, reason: null },
        ],
      });
    },
  );

  it('preserves one copy of the server diagnostics and rejects conflicting counters and policy', async () => {
    const errors = [{ index: 0, reason: 'bad' }];
    mockUploadFormData.mockResolvedValueOnce({
      dedupePolicy: 'skip', dedupe_policy: 'merge', created: 1, totalParsed: 2, total_parsed: 3, errors,
      summary: { errors, created: 0, skipped: 1 },
    });
    expect(await userPointsApi.importPoints(file)).toMatchObject({
      dedupePolicy: null, totalParsed: null, created: null, skipped: 1, errors,
    });
  });

  it('checks the initiating session again after preparing the file, before dispatch', async () => {
    mockUploadFormData.mockClear();
    const assertCurrent = jest.fn().mockImplementationOnce(() => undefined).mockImplementation(() => { throw new Error('stale'); });
    await expect(userPointsApi.importPoints(file, { assertCurrent })).rejects.toThrow('stale');
    expect(mockUploadFormData).not.toHaveBeenCalled();
  });
});

describe('point import diagnostics across response levels', () => {
  const file = new File([], 'points.gpx');
  const receipt = { dedupe_policy: 'skip', created: 1, updated: 0, skipped: 6, total_parsed: 7 };
  const a = { index: 0, name: 'A', reason: 'invalid' };
  const b = { index: 1, name: 'B', reason: 'invalid' };
  const c = { index: 2, name: 'C', reason: 'invalid' };

  it.each([
    {}, { errors: null }, { errors: {} }, { errors: [null] }, { errors: ['text only'] },
    { errors: [], summary: { errors: null } }, { errors: [], total_parsed: 8 },
    { errors: [], summary: { valid: 6 } }, { errors: [], summary: { duplicates: 2 } },
    { errors: [a, a] }, { errors: [{ ...a, index: 7 }] },
  ])('does not infer duplicates from missing, malformed or conflicting data %j', async overrides => {
    mockUploadFormData.mockResolvedValueOnce({ ...receipt, ...overrides });
    expect((await userPointsApi.importPoints(file)).skippedDuplicates).toBeNull();
  });

  it.each([
    { errors: [] }, { summary: { errors: [] } }, { errors: [], summary: { errors: [], duplicates: 6, valid: 7 } },
  ])('recognises an explicit empty diagnostics list %j', async fields => {
    mockUploadFormData.mockResolvedValueOnce({ ...receipt, ...fields });
    expect((await userPointsApi.importPoints(file)).skippedDuplicates).toBe(6);
  });

  it.each([
    { top: [a, b], nested: [b, a], expected: [a, b], duplicates: 4 },
    { top: [a, b], nested: [a, c], expected: [a, b, c], duplicates: null },
    { top: [a], nested: [b, c], expected: [a, b, c], duplicates: null },
    { top: [a, a, b], nested: [b, b, a], expected: [a, a, b, b], duplicates: null },
    { top: [a], nested: [{ ...a, reason: 'other' }], expected: [a, { ...a, reason: 'other' }], duplicates: null },
  ])('preserves the maximum multiplicity across preview and commit %j', async ({ top, nested, expected, duplicates }) => {
    const raw = { ...receipt, errors: top, summary: { errors: nested } };
    mockUploadFormData.mockResolvedValueOnce({ ...raw, dry_run: true }).mockResolvedValueOnce(raw);
    expect((await userPointsApi.previewImport(file)).summary.errors).toEqual(expected);
    const commit = await userPointsApi.importPoints(file);
    expect(commit.errors).toEqual(expected);
    expect(commit.skippedDuplicates).toBe(duplicates);
  });
});

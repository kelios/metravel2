import {
  buildQuestOfflineMapGeoJSON,
  buildQuestOfflineMapGpx,
  getQuestOfflineMapPoints,
} from '@/components/quests/questOfflineMapExport';

describe('questOfflineMapExport', () => {
  const steps = [
    { lat: 53.9023, lng: 27.5619, title: 'Старт', location: 'Площадь' },
    { lat: 0, lng: 0, title: 'Без координат' },
    { lat: 53.9041, lng: 27.5556, title: 'Финиш', location: 'Парк' },
  ];

  it('keeps only steps with real coordinates', () => {
    expect(getQuestOfflineMapPoints(steps)).toEqual([steps[0], steps[2]]);
  });

  it('builds GPX with waypoints and route track for offline map import', () => {
    const file = buildQuestOfflineMapGpx({ title: 'Минский квест', steps });

    // Filename is transliterated Cyrillic→Latin so the title doesn't collapse
    // to the generic fallback; GPX <name> keeps the original Cyrillic title.
    expect(file.filename).toBe('minskiy-kvest.gpx');
    expect(file.mimeType).toBe('application/gpx+xml');
    expect(file.content).toContain('<name>Минский квест</name>');
    expect(file.content).toContain('<wpt lat="53.9023" lon="27.5619">');
    expect(file.content).toContain('<name>Старт</name>');
    expect(file.content).toContain('<wpt lat="53.9041" lon="27.5556">');
    expect(file.content).toContain('<trkpt lat="53.9023" lon="27.5619"></trkpt>');
    expect(file.content).toContain('<trkpt lat="53.9041" lon="27.5556"></trkpt>');
    expect(file.content).not.toContain('Без координат');
  });

  it('uses routed geometry for GPX track while keeping quest waypoints', () => {
    const routedTrack: Array<[number, number]> = [
      [27.5619, 53.9023],
      [27.5601, 53.9031],
      [27.5556, 53.9041],
    ];

    const file = buildQuestOfflineMapGpx({
      title: 'Минский квест',
      steps,
      routeTrack: routedTrack,
      routeSource: 'routed',
    });

    expect(file.content).toContain('<wpt lat="53.9023" lon="27.5619">');
    expect(file.content).toContain('<wpt lat="53.9041" lon="27.5556">');
    expect(file.content).toContain('<trkpt lat="53.9031" lon="27.5601"></trkpt>');
  });

  it('describes a routed bike quest as a cycling route in GPX metadata', () => {
    const file = buildQuestOfflineMapGpx({
      title: 'Велоквест',
      steps,
      routeMode: 'bike',
      routeTrack: [
        [27.5619, 53.9023],
        [27.5556, 53.9041],
      ],
      routeSource: 'routed',
    });

    expect(file.content).toContain('Велосипедный маршрут квеста MeTravel');
    expect(file.content).not.toContain('Пеший маршрут квеста MeTravel');
  });

  it('builds GeoJSON LineString from routed geometry and marks it as real route', () => {
    const routedTrack: Array<[number, number]> = [
      [27.5619, 53.9023],
      [27.5601, 53.9031],
      [27.5556, 53.9041],
    ];

    const geojson = JSON.parse(buildQuestOfflineMapGeoJSON({
      title: 'Минский квест',
      steps,
      routeTrack: routedTrack,
      routeSource: 'routed',
    }));

    const line = geojson.features.find((feature: any) => feature.geometry.type === 'LineString');
    expect(line.geometry.coordinates).toEqual(routedTrack);
    expect(line.properties).toMatchObject({ routeSource: 'routed', approximate: false });
  });

  it('falls back to a generic filename when the title has no latinizable chars', () => {
    const file = buildQuestOfflineMapGpx({ title: '«»—', steps });

    expect(file.filename).toBe('quest-offline-map.gpx');
  });

  describe('loop closure (кольцевые велоквесты)', () => {
    // Три точки кольца: финиш далеко от старта — прямой fallback-трек должен
    // замыкаться сегментом «финиш → старт», а waypoint-маркеры не дублироваться.
    const loopSteps = [
      { lat: 50.0533, lng: 19.9333, title: 'Старт' },
      { lat: 50.0184, lng: 19.8029, title: 'Середина' },
      { lat: 50.0520, lng: 19.9145, title: 'Финиш' },
    ];

    it('closes the direct GPX track back to the start when closeLoop is set', () => {
      const file = buildQuestOfflineMapGpx({ title: 'Велокольцо', steps: loopSteps, closeLoop: true });

      const trackPoints = file.content.match(/<trkpt /g) ?? [];
      expect(trackPoints).toHaveLength(4);
      // Замыкающая точка = координаты старта, но waypoint старта один.
      expect(file.content.match(/<trkpt lat="50.0533" lon="19.9333">/g)).toHaveLength(2);
      expect(file.content.match(/<wpt lat="50.0533" lon="19.9333">/g)).toHaveLength(1);
    });

    it('closes the GeoJSON fallback LineString when closeLoop is set', () => {
      const geojson = JSON.parse(buildQuestOfflineMapGeoJSON({
        title: 'Велокольцо',
        steps: loopSteps,
        closeLoop: true,
      }));

      const line = geojson.features.find((feature: any) => feature.geometry.type === 'LineString');
      expect(line.geometry.coordinates).toHaveLength(4);
      expect(line.geometry.coordinates[0]).toEqual(line.geometry.coordinates[3]);
      const pointFeatures = geojson.features.filter((feature: any) => feature.geometry.type === 'Point');
      expect(pointFeatures).toHaveLength(3);
    });

    it('does not close the track without closeLoop', () => {
      const file = buildQuestOfflineMapGpx({ title: 'Линейный', steps: loopSteps });
      expect(file.content.match(/<trkpt /g)).toHaveLength(3);
    });
  });
});

describe('#5081 shared quest route export decision', () => {
  const { planQuestMapExport, resolveQuestMapExportFields, QUEST_EXPORT_ROUTE_TIMEOUT_MS } =
    require('@/components/quests/questExportTrackResolver') as typeof import('@/components/quests/questExportTrackResolver')
  const steps = [{ lat: 50, lng: 19 }, { lat: 50.1, lng: 19.1 }, { lat: 50.2, lng: 19.2 }]
  const track: [number, number][] = [[19, 50], [19.05, 50.05], [19.1, 50.1]]
  const input = { steps, routeMode: 'bike' as const, pointsOnly: false }
  it('points-only/tail and existing routed geometry never call a provider', async () => {
    const provider = jest.fn()
    expect(await resolveQuestMapExportFields({ ...input, pointsOnly: true }, provider)).toEqual({})
    expect(await resolveQuestMapExportFields({ ...input, pointsOnly: true, walkTailTrack: track }, provider)).toEqual({ routeTrack: track, routeSource: 'routed' })
    expect(await resolveQuestMapExportFields({ ...input, currentTrack: track, currentSource: 'routed' }, provider)).toEqual({ routeTrack: track, routeSource: 'routed' })
    expect(provider).not.toHaveBeenCalled()
  })
  it('direct fallback requests the same closed loop and accepts only routed geometry', async () => {
    const plan = planQuestMapExport({ ...input, closeLoop: true, currentTrack: track, currentSource: 'direct' })
    expect(plan).toMatchObject({ kind: 'needs-route', points: [...steps, steps[0]], routeMode: 'bike' })
    const provider = jest.fn().mockResolvedValueOnce({ track, source: 'direct' }).mockResolvedValueOnce({ track, source: 'routed' })
    expect(await resolveQuestMapExportFields(input, provider)).toBeNull()
    expect(await resolveQuestMapExportFields(input, provider)).toEqual({ routeTrack: track, routeSource: 'routed' })
    const error = Object.assign(new Error('abort'), { name: 'AbortError' })
    provider.mockRejectedValueOnce(error)
    await expect(resolveQuestMapExportFields(input, provider)).rejects.toBe(error)
  })
  it('expiry aborts and does not accept a provider that ignores its signal', async () => {
    jest.useFakeTimers()
    try {
      let finish!: (value: { track: typeof track; source: 'routed' }) => void
      const provider = jest.fn((_points: typeof steps, _options: { signal: AbortSignal }) => new Promise<{ track: typeof track; source: 'routed' }>(resolve => { finish = resolve }))
      const result = resolveQuestMapExportFields(input, provider)
      jest.advanceTimersByTime(QUEST_EXPORT_ROUTE_TIMEOUT_MS)
      expect(provider.mock.calls[0]?.[1].signal.aborted).toBe(true)
      await expect(result).resolves.toBeNull()
      finish({ track, source: 'routed' })
      await Promise.resolve()
    } finally { jest.useRealTimers() }
  })
})

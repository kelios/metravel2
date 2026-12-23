import { buildGpx, buildKml } from '@/utils/routeExport';
import { normalizeRouteExportDocument, formatRouteExportDocumentDescription } from '@/utils/routeExport/normalize';
import { parseRouteFileGeometry } from '@/utils/routeFileParser';
import type { RouteExportInput } from '@/utils/routeExport/types';

const fixedTime = '2026-12-22T10:00:00.000Z';

describe('normalized GPX/KML document model', () => {
  it('normalizes once using an injectable clock, preserves zero and diagnostics without mutating input', () => {
    const clock = jest.fn(() => fixedTime);
    const input = {
      name: '  ', author: '  A & B  ', sourceName: 'Source', sourceUrl: 'https://metravel.by/travels/1',
      description: 'Route <one>', includeRoute: true, skippedInvalidPoints: 2,
      track: [[0, 0], [1.00000004, 2], [1, 2], [null, 2], [181, 3]],
      waypoints: [{ coordinates: [0, 0] }, { coordinates: [1, 2], name: 'Finish & go' }, { coordinates: [2, ''] }],
    } as RouteExportInput;
    const before = JSON.stringify(input);
    const document = normalizeRouteExportDocument(input, clock);
    expect(document).toMatchObject({
      name: 'MeTravel route', time: fixedTime, fileBaseName: 'metravel-route', author: 'A & B',
      track: [[0, 0], [1, 2]], includeRoute: true,
      diagnostics: { skippedInvalidPoints: 5, originalTrackPoints: 2, exportedTrackPoints: 2 },
    });
    expect(document.waypoints).toHaveLength(2);
    expect(JSON.stringify(input)).toBe(before);
    expect(clock).toHaveBeenCalledTimes(1);
    expect(normalizeRouteExportDocument({ ...input, time: fixedTime }, clock)).toEqual(document);
    expect(clock).toHaveBeenCalledTimes(1);
  });

  it('serializes the same validated geometry, shared metadata and diagnostics with format-only XML differences', () => {
    const input: RouteExportInput = {
      name: ' A & <B> ', description: 'Walk <safely>', time: fixedTime,
      author: ' A & B ', sourceName: 'MeTravel & friends', sourceUrl: 'https://metravel.by/travels/1?x=1&y=2',
      track: [[0, 0], [1, 2], [2, 3]], includeRoute: true, skippedInvalidPoints: 1,
      waypoints: [{ name: ' A & B ', description: 'Look <here>', coordinates: [0, 0] }, { coordinates: [2, 3] }],
    };
    const document = normalizeRouteExportDocument(input, () => fixedTime);
    const gpx = buildGpx(input);
    const kml = buildKml(input);
    expect(gpx).toMatchObject({ filename: document.fileBaseName + '.gpx', mimeType: 'application/gpx+xml' });
    expect(kml).toMatchObject({ filename: document.fileBaseName + '.kml', mimeType: 'application/vnd.google-earth.kml+xml' });
    for (const result of [gpx, kml]) {
      expect(result.content).toContain('<name>A &amp; &lt;B&gt;</name>');
      expect(result.content).toContain(fixedTime);
      expect(result.content).toContain('Walk &lt;safely&gt;');
      expect(result.content).toContain(formatRouteExportDocumentDescription(document).split('\n')[1]);
      expect(result.content).toContain('https://metravel.by/travels/1?x=1&amp;y=2');
      expect(result.content).toContain('Look &lt;here&gt;');
    }
    const gpxLines = parseRouteFileGeometry(gpx.content, 'gpx').lines;
    const kmlLines = parseRouteFileGeometry(kml.content, 'kml').lines;
    const expected = document.track.map(([lng, lat]) => ({ coord: `${lat},${lng}` }));
    expect(gpxLines).toContainEqual(expected);
    expect(kmlLines).toEqual([expected]);
    expect(gpx.content).toContain('<rte>');
    expect(gpx.content).toContain('<author><name>A &amp; B</name></author>');
    expect(kml.content).toContain('<name>Waypoint</name>');
    expect(kml.content).toContain('<coordinates>0,0 1,2 2,3</coordinates>');
  });
});

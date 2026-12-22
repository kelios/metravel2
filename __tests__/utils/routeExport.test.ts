import { buildGpx, buildKml, buildNavigatorUrl } from '@/utils/routeExport';

describe('routeExport', () => {
  it('keeps the complete extent of long tracks and reports reduced point density', () => {
    const track: [number, number][] = Array.from({ length: 20003 }, (_, i) => [20 + i / 100000, i < 10000 ? 50 : 50.1]);
    const gpx = buildGpx({ track }).content;
    const kml = buildKml({ track }).content;
    expect(gpx.match(/<trkpt /g)).toHaveLength(20000);
    expect(gpx).toContain('<trkpt lat="50.1" lon="20.20002">');
    expect(kml).toContain('20.20002,50.1,0</coordinates>');
    expect(gpx).toContain('20003');
    expect(kml).toContain('20003');
    expect(new URL(buildNavigatorUrl('google', { track })!).searchParams.get('destination')).toBe('50.1,20.20002');
  });

  it('rejects empty or malformed coordinates but preserves genuine zero in exports and navigation', () => {
    const input = {
      track: [[null, ' '], [20, 50, 9], [0, 0], [1, 2]],
      waypoints: [
        { name: 'Missing', coordinates: [null, ' '] },
        { name: 'Boolean', coordinates: [false, 0] },
        { name: 'Extra', coordinates: [20, 50, 9] },
        { name: 'Zero', coordinates: ['0', '0'] },
        { name: 'End', coordinates: [1, 2] },
      ],
    } as any;
    const gpx = buildGpx(input).content;
    const kml = buildKml(input).content;
    for (const content of [gpx, kml]) {
      expect(content).not.toMatch(/<name>(Missing|Boolean|Extra)<\/name>/);
      expect(content).toContain('<name>Zero</name>');
      expect(content).toContain('Пропущено точек с некорректными координатами: 5');
    }
    expect(gpx.match(/<trkpt /g)).toHaveLength(2);
    expect(gpx).toContain('<wpt lat="0" lon="0">');
    expect(kml).toContain('<coordinates>0,0,0 1,2,0</coordinates>');
    const url = new URL(buildNavigatorUrl('google', input)!);
    expect(url.searchParams.get('origin')).toBe('0,0');
    expect(url.searchParams.has('waypoints')).toBe(false);
  });

  it('exports standalone GPX waypoints without an empty track', () => {
    const result = buildGpx({
      name: 'Points',
      sourceName: 'Article source',
      sourceUrl: 'https://metravel.by/travels/points',
      waypoints: [
        {
          name: 'A & B',
          description: 'Point <one>',
          coordinates: [27.56, 53.9],
        },
      ],
    });

    expect(result.content).toContain('<wpt lat="53.9" lon="27.56">');
    expect(result.content).toContain('<name>A &amp; B</name>');
    expect(result.content).toContain('<desc>Point &lt;one&gt;</desc>');
    expect(result.content).toContain('<link href="https://metravel.by/travels/points"><text>Article source</text></link>');
    expect(result.content).not.toContain('<trk>');
  });

  it('exports standalone KML placemarks without an empty line string', () => {
    const result = buildKml({
      name: 'Points',
      waypoints: [
        {
          name: 'A',
          coordinates: [27.56, 53.9],
        },
      ],
    });

    expect(result.content).toContain('<Placemark>');
    expect(result.content).toContain('<styleUrl>#metravelPoint</styleUrl>');
    expect(result.content).toContain('<Style id="metravelPoint">');
    expect(result.content).toContain('<color>ff2b7cff</color>');
    expect(result.content).toContain('<coordinates>27.56,53.9,0</coordinates>');
    expect(result.content).not.toContain('<LineString>');
  });
});

import { DOMParser } from '@xmldom/xmldom';
import { buildGpx, buildKml, buildNavigatorUrl, getNavigatorStopCoverage } from '@/utils/routeExport';

describe('routeExport', () => {
  it('produces well-formed XML 1.0 for both formats without dropping valid supplementary Unicode', () => {
    const invalid = '\u0000\u000b\ud800\ufffe\uffff\udfff';
    const valid = 'Żółć Київ 😀 𐐷 & < >';
    const input = { name: valid + invalid, description: valid + invalid, author: valid + invalid,
      track: [[20, 50], [21, 51]] as [number, number][],
      waypoints: [{ name: valid + invalid, description: valid + invalid, coordinates: [20, 50] as [number, number] }] };
    for (const result of [buildGpx(input), buildKml(input)]) {
      const errors: string[] = [];
      const document = new DOMParser({ errorHandler: {
        warning: message => errors.push(message), error: message => errors.push(message), fatalError: message => errors.push(message),
      } }).parseFromString(result.content, 'application/xml');
      expect(errors).toEqual([]);
      expect(document.documentElement.localName).toBe(result.filename.endsWith('.gpx') ? 'gpx' : 'kml');
      expect(document.getElementsByTagName('name')[0].textContent).toBe(valid);
      for (const character of Array.from(invalid)) expect(result.content).not.toContain(character);
      expect(result.content).toContain('😀 𐐷 &amp; &lt; &gt;');
    }
  });

  it.each([
    ['Łódź', 'Lodz'], ['Świętokrzyskie', 'Swietokrzyskie'], ['Їжаків', 'Yizhakiv'],
    ['Ўздзенскі маршрут', 'Uzdzenski-marshrut'], ['Москва', 'Moskva'], ['London', 'London'],
  ])('recognizable ASCII filename for %s without changing XML title', (title, expected) => {
    for (const [result, extension] of [[buildGpx({ name: title }), 'gpx'], [buildKml({ name: title }), 'kml']] as const) {
      expect(result.filename).toBe(`${expected}.${extension}`);
      expect(result.content).toContain(`<name>${title}</name>`);
    }
  });

  it('rejects unsafe filename segments and keeps the existing 80-character base limit', () => {
    expect(buildGpx({ name: '../../CON' }).filename).toBe('route-CON.gpx');
    expect(buildKml({ name: '.../\\' }).filename).toBe('metravel-route.kml');
    expect(buildGpx({ name: 'a'.repeat(100) }).filename).toBe(`${'a'.repeat(80)}.gpx`);
    expect(buildGpx({ name: 'Ło\u0301dz\u0301' }).filename).toBe('Lodz.gpx');
  });

  it.each([2, 3, 15])('reports exactly the stops encoded in Google/Apple for %i waypoints, leaving full GPX unchanged', count => {
    const waypoints = Array.from({ length: count }, (_, i) => ({ name: `Stop ${i}`, coordinates: [23 + i / 100, 52] as [number, number] }));
    const input = { waypoints };
    const google = getNavigatorStopCoverage('google', input);
    const apple = getNavigatorStopCoverage('apple', input);
    expect(google).toEqual({ total: count, included: Math.min(count, 11), omitted: Math.max(0, count - 11) });
    expect(apple).toEqual({ total: count, included: 2, omitted: count - 2 });
    const googleParams = new URL(buildNavigatorUrl('google', input)!).searchParams;
    expect(googleParams.get('origin')).toBe('52,23');
    expect(googleParams.get('destination')).toBe(`52,${23 + (count - 1) / 100}`);
    expect((googleParams.get('waypoints')?.split('|') ?? []).length).toBe(google.included - 2);
    const appleParams = new URL(buildNavigatorUrl('apple', input)!).searchParams;
    expect(appleParams.get('saddr')).toBe('52,23');
    expect(appleParams.get('daddr')).toBe(googleParams.get('destination'));
    expect(buildGpx(input).content.match(/<wpt /g)).toHaveLength(count);
  });

  it('keeps the complete extent of long tracks and reports reduced point density', () => {
    const track: [number, number][] = Array.from({ length: 20003 }, (_, i) => [20 + i / 100000, i < 10000 ? 50 : 50.1]);
    const gpx = buildGpx({ track }).content;
    const kml = buildKml({ track }).content;
    expect(gpx.match(/<trkpt /g)).toHaveLength(20000);
    expect(gpx).toContain('<trkpt lat="50.1" lon="20.20002">');
    expect(kml).toContain('20.20002,50.1</coordinates>');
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
    expect(kml).toContain('<coordinates>0,0 1,2</coordinates>');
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
    expect(result.content).toContain('<coordinates>27.56,53.9</coordinates>');
    expect(result.content).not.toContain('<LineString>');
  });
});

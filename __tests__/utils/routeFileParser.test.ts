import { buildGpx } from '@/utils/routeExport/gpx';
import {
  calculateRouteDistanceKm,
  parseRouteFileGeometry,
  parseRouteFilePreview,
  parseRouteFilePreviews,
  sanitizeRoutePreview,
  splitRouteLineSegments,
} from '@/utils/routeFileParser';
import {
  POINT_ONLY_GPX,
  POINT_ONLY_KML_78,
} from '@/__tests__/fixtures/tripRouteImportFixtures';

// A handful of far-apart waypoints (no elevation) stitched ahead of a short dense
// track (with elevation) — the shape the backend preview produces when it merges
// <wpt> POIs into the <trk> line, which paints straight connectors on the map.
const buildContaminatedPreview = () => {
  const waypoints = [
    { coord: '53.0000,10.0000' },
    { coord: '53.2000,10.5000' },
    { coord: '52.5000,11.0000' },
  ];
  const track = Array.from({ length: 12 }, (_, i) => ({
    coord: `52.1000,${(23.7 + i * 0.001).toFixed(4)}`,
    elevation: 100 + i * 5,
  }));
  const linePoints = [...waypoints, ...track];
  return {
    linePoints,
    // Server-style profile whose distances are offset by the phantom waypoint legs.
    elevationProfile: track.map((point, i) => ({ distanceKm: 100 + i * 0.07, elevationM: point.elevation })),
    trackFirstCoord: track[0].coord,
  };
};

describe('routeFileParser', () => {
  it('keeps an independent GPX route and track separate, without a phantom connecting leg', () => {
    const source = '<gpx><trk><name>Recording</name><trkseg><trkpt lat="50" lon="19"/><trkpt lat="50.01" lon="19"/></trkseg></trk><rte><name>Plan</name><rtept lat="51" lon="20"/><rtept lat="51.02" lon="20"/></rte></gpx>';
    const previews = parseRouteFilePreviews(source, 'gpx');
    expect(previews.map(preview => preview.linePoints.map(point => point.coord))).toEqual([
      ['50,19', '50.01,19'], ['51,20', '51.02,20'],
    ]);
    expect(calculateRouteDistanceKm(previews[0].linePoints)).toBeCloseTo(1.112, 2);
    expect(calculateRouteDistanceKm(previews[1].linePoints)).toBeCloseTo(2.224, 2);
    const combined = parseRouteFilePreview(source, 'gpx');
    expect(combined.linePoints[2].gapBefore).toBe(true);
    expect(calculateRouteDistanceKm(combined.linePoints)).toBeCloseTo(3.336, 2);
  });

  it('does not duplicate identical track and route from the actual MeTravel exporter', () => {
    const track: [number, number][] = [[19, 50], [19.1, 50.1], [19.2, 50.2]];
    const file = buildGpx({ track, waypoints: track.map(coordinates => ({ coordinates })), includeRoute: true });
    const geometry = parseRouteFileGeometry(file.content, 'gpx');
    expect(geometry.lines.map(line => line.map(point => point.coord))).toEqual([['50,19', '50.1,19.1', '50.2,19.2']]);
  });

  it('preserves a different planned path sharing the recorded endpoints', () => {
    const source = '<gpx><trk><trkseg><trkpt lat="50" lon="19"/><trkpt lat="50.1" lon="19"/><trkpt lat="50.2" lon="19"/></trkseg></trk><rte><rtept lat="50" lon="19"/><rtept lat="50.1" lon="19.1"/><rtept lat="50.2" lon="19"/></rte></gpx>';
    expect(parseRouteFileGeometry(source, 'gpx').lines).toHaveLength(2);
  });

  it('parses namespace-qualified gx tracks, preserving independent lines, recorded elevations and time', () => {
    const source = `<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:track="http://www.google.com/kml/ext/2.2">
      <Placemark><LineString><coordinates>19,49 19.1,49.1</coordinates></LineString></Placemark>
      <Placemark><track:MultiTrack>
        <track:Track><when>2026-01-01T10:00:00Z</when><when>2026-01-01T10:01:00Z</when><track:coord>19 50 200</track:coord><track:coord>19.01 50.01 210</track:coord></track:Track>
        <track:Track><track:coord>20 51 0</track:coord><track:coord>20.01 51.01 -5</track:coord></track:Track>
      </track:MultiTrack></Placemark>
    </kml>`;
    expect(parseRouteFileGeometry(source, 'kml').requiresSourcePreview).toBe(true);
    const previews = parseRouteFilePreviews(source, 'kml');
    expect(previews).toHaveLength(3);
    expect(previews[1].linePoints).toEqual([
      { coord: '50,19', elevation: 200, recordedAt: '2026-01-01T10:00:00Z' },
      { coord: '50.01,19.01', elevation: 210, recordedAt: '2026-01-01T10:01:00Z' },
    ]);
    expect(previews[1].elevationProfile.map(sample => sample.elevationM)).toEqual([200, 210]);
    expect(previews[2].elevationProfile.map(sample => sample.elevationM)).toEqual([0, -5]);
  });

  it('does not bridge empty/malformed gx samples or guess times when the lists disagree', () => {
    const source = `<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><gx:Track>
      <when>2026-01-01T10:00:00Z</when><gx:coord>19 50 200</gx:coord><gx:coord>19.01 50.01 201</gx:coord><gx:coord/><gx:coord>NaN 50 40</gx:coord><gx:coord>20 51 210</gx:coord><gx:coord>20.01 51.01 212</gx:coord>
    </gx:Track><gx:Track><gx:coord>19 90.01 1</gx:coord></gx:Track></kml>`;
    const previews = parseRouteFilePreviews(source, 'kml');
    expect(previews.map(preview => preview.linePoints.map(point => point.coord))).toEqual([['50,19', '50.01,19.01'], ['51,20', '51.01,20.01']]);
    expect(previews.flatMap(preview => preview.linePoints).every(point => point.recordedAt === undefined)).toBe(true);
    expect(parseRouteFilePreviews('<kml xmlns:gx="http://www.google.com/kml/ext/2.2"><gx:Track><gx:coord/></gx:Track></kml>', 'kml')).toEqual([]);
  });

  it('rejects empty or malformed KML coordinates in markers and lines, preserving genuine zero', () => {
    const geometry = parseRouteFileGeometry(
      '<kml><Placemark><name>Broken</name><Point><coordinates>,50</coordinates></Point></Placemark><Placemark><name>Zero</name><Point><coordinates>0,0</coordinates></Point></Placemark><LineString><coordinates>,50 20, 20,NaN 1,2,3,4 0,0 1,2</coordinates></LineString></kml>',
      'kml',
    );
    expect(geometry.points).toEqual([{ name: 'Zero', coord: '0,0' }]);
    expect(geometry.lines).toEqual([[{ coord: '0,0' }, { coord: '2,1' }]]);
    expect(parseRouteFileGeometry('<kml><Point><coordinates> ,50 </coordinates></Point></kml>', 'kml').hasIndependentPoints).toBe(false);
  });

  it('preserves explicit GPX segment boundaries below the teleport threshold', () => {
    const gpx = '<gpx><trk><trkseg><trkpt lat="50" lon="20"><ele>100</ele></trkpt><trkpt lat="50.001" lon="20"><ele>101</ele></trkpt></trkseg><trkseg><trkpt lat="50.007" lon="20"><ele>200</ele></trkpt><trkpt lat="50.008" lon="20"><ele>201</ele></trkpt></trkseg></trk></gpx>';
    const previews = parseRouteFilePreviews(gpx, 'gpx');
    expect(previews.map(p => p.linePoints.length)).toEqual([2, 2]);
    const combined = parseRouteFilePreview(gpx, 'gpx');
    expect(splitRouteLineSegments(combined.linePoints).map(s => s.length)).toEqual([2, 2]);
    expect(calculateRouteDistanceKm(combined.linePoints)).toBeCloseTo(previews.reduce((sum, p) => sum + calculateRouteDistanceKm(p.linePoints), 0), 6);
    expect(combined.elevationProfile[2].gapBefore).toBe(true);
    expect(combined.elevationProfile[2].distanceKm).toBeCloseTo(combined.elevationProfile[1].distanceKm, 6);
    expect(sanitizeRoutePreview(combined)).toEqual(combined);
  });

  it('keeps all 78 KML Point Placemarks as markers without inventing a line', () => {
    const geometry = parseRouteFileGeometry(POINT_ONLY_KML_78, 'kml');

    expect(geometry.points).toHaveLength(78);
    expect(geometry.points[0]).toEqual({ coord: '50.01,19.81', name: 'Park 1' });
    expect(geometry.points[77]?.name).toBe('Park 78');
    expect(geometry.lines).toEqual([]);
    expect(parseRouteFilePreviews(POINT_ONLY_KML_78, 'kml')).toEqual([]);
  });

  it('keeps GPX waypoints as markers without treating document order as a route', () => {
    const geometry = parseRouteFileGeometry(POINT_ONLY_GPX, 'gpx');

    expect(geometry.points).toEqual([
      { coord: '52.1,23.7', name: 'Start camp' },
      { coord: '52.15,23.75', name: 'Viewpoint' },
    ]);
    expect(geometry.lines).toEqual([]);
    expect(parseRouteFilePreview(POINT_ONLY_GPX, 'gpx')).toEqual({
      linePoints: [],
      elevationProfile: [],
    });
  });

  it('detects an unnamed structural KML point without inventing a marker', () => {
    const geometry = parseRouteFileGeometry(
      `<kml><Document><Placemark><Point><coordinates>23.7,52.1,0</coordinates></Point></Placemark><Placemark><LineString><coordinates>23.7,52.1,0 23.8,52.2,0</coordinates></LineString></Placemark></Document></kml>`,
      'kml',
    );

    expect(geometry.hasIndependentPoints).toBe(true);
    expect(geometry.points).toEqual([]);
    expect(geometry.lines).toHaveLength(1);
  });

  it('ignores GPX nodes with missing coordinate attributes instead of inventing 0,0', () => {
    const geometry = parseRouteFileGeometry(
      `<gpx><wpt><name>Broken point</name></wpt><trk><trkseg><trkpt/><trkpt lat="52.2" lon="23.8"/></trkseg></trk></gpx>`,
      'gpx',
    );

    expect(geometry.hasIndependentPoints).toBe(false);
    expect(geometry.points).toEqual([]);
    expect(geometry.lines).toEqual([[{ coord: '52.2,23.8' }]]);
  });

  it('structurally detects unnamed GPX waypoints so a mixed server preview is not trusted', () => {
    const geometry = parseRouteFileGeometry(
      `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <wpt lat="50" lon="19" />
  <trk><trkseg>
    <trkpt lat="52.1" lon="23.7" />
    <trkpt lat="52.2" lon="23.8" />
  </trkseg></trk>
</gpx>`,
      'gpx',
    );

    expect(geometry.hasIndependentPoints).toBe(true);
    expect(geometry.points).toEqual([]);
    expect(geometry.lines).toHaveLength(1);
    expect(geometry.lines[0].map((point) => point.coord)).toEqual([
      '52.1,23.7',
      '52.2,23.8',
    ]);
  });

  it('keeps non-consecutive duplicate coordinates and preserves elevation values', () => {
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx>
  <trk>
    <trkseg>
      <trkpt lat="52.1" lon="23.7"><ele>100</ele></trkpt>
      <trkpt lat="52.2" lon="23.8"><ele>110</ele></trkpt>
      <trkpt lat="52.1" lon="23.7"><ele>120</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

    const parsed = parseRouteFilePreview(gpx, 'gpx');
    expect(parsed.linePoints).toHaveLength(3);
    expect(parsed.linePoints[0].elevation).toBe(100);
    expect(parsed.linePoints[2].elevation).toBe(120);
    expect(parsed.elevationProfile).toHaveLength(3);
  });

  it('compacts only consecutive duplicate points and keeps available elevation', () => {
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx>
  <trk>
    <trkseg>
      <trkpt lat="52.1000" lon="23.7000"></trkpt>
      <trkpt lat="52.1000" lon="23.7000"><ele>150</ele></trkpt>
      <trkpt lat="52.2000" lon="23.8000"><ele>160</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

    const parsed = parseRouteFilePreview(gpx, 'gpx');
    expect(parsed.linePoints).toHaveLength(2);
    expect(parsed.linePoints[0].elevation).toBe(150);
    expect(parsed.elevationProfile).toHaveLength(2);
  });

  it('calculates distance from line points even without elevation', () => {
    const linePoints = [{ coord: '52.1,23.7' }, { coord: '52.2,23.8' }, { coord: '52.3,23.9' }];
    const distanceKm = calculateRouteDistanceKm(linePoints);

    expect(distanceKm).toBeGreaterThan(0);
  });

  it('does not count teleport legs (recording gaps) into total distance', () => {
    const linePoints = [
      { coord: '52.1000,23.7000' },
      { coord: '52.1010,23.7010' },
      { coord: '54.0000,27.0000' },
      { coord: '54.0010,27.0010' },
    ];
    const distanceKm = calculateRouteDistanceKm(linePoints);

    expect(distanceKm).toBeLessThan(1);
  });

  it('marks gapBefore on elevation samples after a teleport so ascent skips it', () => {
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx>
  <trk>
    <trkseg>
      <trkpt lat="52.1000" lon="23.7000"><ele>100</ele></trkpt>
      <trkpt lat="52.1010" lon="23.7010"><ele>110</ele></trkpt>
      <trkpt lat="54.0000" lon="27.0000"><ele>900</ele></trkpt>
      <trkpt lat="54.0010" lon="27.0010"><ele>905</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

    const parsed = parseRouteFilePreview(gpx, 'gpx');
    expect(parsed.elevationProfile).toHaveLength(4);
    expect(parsed.elevationProfile[2].gapBefore).toBe(true);
    expect(parsed.elevationProfile[0].gapBefore).toBeUndefined();
    expect(parsed.elevationProfile[3].gapBefore).toBeUndefined();
  });

  it('isolates teleport-stitched waypoints into single-point segments', () => {
    const { linePoints, trackFirstCoord } = buildContaminatedPreview();
    const segments = splitRouteLineSegments(linePoints);

    // Three lone waypoints + one contiguous track.
    expect(segments).toHaveLength(4);
    expect(segments.slice(0, 3).every((segment) => segment.length === 1)).toBe(true);
    const track = segments[segments.length - 1];
    expect(track).toHaveLength(12);
    expect(track[0].coord).toBe(trackFirstCoord);
  });

  it('sanitizes a contaminated preview down to the real track and rebuilds the profile', () => {
    const { linePoints, trackFirstCoord } = buildContaminatedPreview();
    const preview = {
      linePoints,
      elevationProfile: buildContaminatedPreview().elevationProfile,
    };
    const sanitized = sanitizeRoutePreview(preview as any);

    // Waypoint fragments dropped; only the 12-point track survives.
    expect(sanitized.linePoints).toHaveLength(12);
    expect(sanitized.linePoints[0].coord).toBe(trackFirstCoord);
    // Profile rebuilt from the clean line: distances start at the track, not
    // offset by the phantom waypoint legs.
    expect(sanitized.elevationProfile[0].distanceKm).toBe(0);
    expect(sanitized.elevationProfile).toHaveLength(12);
    // Distance reflects the short track (< 1 km), not the cross-region jumps.
    expect(calculateRouteDistanceKm(sanitized.linePoints)).toBeLessThan(1);
  });

  it('leaves a clean single-track preview untouched (same reference)', () => {
    const preview = parseRouteFilePreview(
      `<?xml version="1.0" encoding="UTF-8"?>
<gpx><trk><trkseg>
  <trkpt lat="52.1000" lon="23.7000"><ele>100</ele></trkpt>
  <trkpt lat="52.1010" lon="23.7010"><ele>110</ele></trkpt>
  <trkpt lat="52.1020" lon="23.7020"><ele>120</ele></trkpt>
</trkseg></trk></gpx>`,
      'gpx',
    );

    expect(sanitizeRoutePreview(preview)).toBe(preview);
  });

  it('splits GPX with multiple tracks into separate previews', () => {
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>Track 1</name>
    <trkseg>
      <trkpt lat="52.1000" lon="23.7000"><ele>100</ele></trkpt>
      <trkpt lat="52.2000" lon="23.8000"><ele>120</ele></trkpt>
    </trkseg>
  </trk>
  <trk>
    <name>Track 2</name>
    <trkseg>
      <trkpt lat="53.1000" lon="24.7000"><ele>200</ele></trkpt>
      <trkpt lat="53.2000" lon="24.8000"><ele>220</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

    const previews = parseRouteFilePreviews(gpx, 'gpx');
    expect(previews).toHaveLength(2);
    expect(previews[0].linePoints).toHaveLength(2);
    expect(previews[1].linePoints).toHaveLength(2);
    expect(previews[0].elevationProfile).toHaveLength(2);
    expect(previews[1].elevationProfile).toHaveLength(2);
  });
});

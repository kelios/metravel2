import { deriveTravelRouteLines, type TravelRouteLine } from '@/components/MapPage/Map/travelMapGeometry'

const travelPoints = [{ coord: '50,19' }, { coord: '51,20' }];
const fallback: [number, number][] = [[51, 21], [52, 22]];
const red: TravelRouteLine = { color: '#ff0000', coords: [[50, 20], [51, 21]] };
const blue: TravelRouteLine = { color: '#0000ff', coords: [[-90, -180], [90, 180]] };

describe('shared renderable travel route lines (#5093)', () => {
  it('keeps ordered colored segments separate and gives explicit lines priority over both fallbacks', () => {
    const inputs = [red, blue];
    const snapshot = JSON.parse(JSON.stringify(inputs));
    expect(deriveTravelRouteLines({ showRouteLine: true, routeLines: inputs, routeLineCoords: fallback, travelPoints })).toEqual(inputs);
    expect(inputs).toEqual(snapshot);
    expect(deriveTravelRouteLines({ showRouteLine: false, routeLines: inputs, routeLineCoords: fallback, travelPoints })).toEqual([]);
  });
  it('filters malformed coordinates, empty and short lines without joining unrelated segments', () => {
    const invalid = { color: '#badbad', coords: [null, [NaN, 1], [91, 20], [50, 181], [0, 0]] } as unknown as TravelRouteLine;
    expect(deriveTravelRouteLines({ showRouteLine: true, routeLines: [red, invalid, { coords: [] }, blue], travelPoints })).toEqual([red, blue]);
    expect(deriveTravelRouteLines({ showRouteLine: true, routeLines: [invalid], routeLineCoords: fallback, travelPoints })).toEqual([]);
    expect(deriveTravelRouteLines({ showRouteLine: true, routeLineCoords: [[NaN, 1], [0, 0]], travelPoints })).toEqual([]);
  });
  it('uses the existing legacy single-line and marker fallback only when no explicit segment list exists', () => {
    expect(deriveTravelRouteLines({ showRouteLine: true, routeLines: [], routeLineCoords: fallback, travelPoints })).toEqual([{ coords: fallback }]);
    expect(deriveTravelRouteLines({ showRouteLine: true, routeLineCoords: [[0, 0]], travelPoints })).toEqual([{ coords: [[50, 19], [51, 20]] }]);
    expect(deriveTravelRouteLines({ showRouteLine: true, travelPoints: [{ coord: '0,0' }, { coord: 'bad' }] })).toEqual([]);
  });
});

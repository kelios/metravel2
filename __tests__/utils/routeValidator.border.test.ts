import { RouteValidator } from '@/utils/routeValidator';
import { translate as i18nT } from '@/i18n';
import type { RoutePoint } from '@/types/route';

const makePoints = (...coords: [number, number][]): RoutePoint[] => coords.map(([lat, lng], index) => ({
  id: String(index), coordinates: { lat, lng }, address: `Synthetic point ${index}`,
  type: index === 0 ? 'start' : 'end', timestamp: 0,
}));
const warning = () => i18nT('shared:utils.routeValidator.marshrut_mozhet_peresekat_granitsu_belarusi_d4c365cc');

describe('route border waypoint policy', () => {
  it('does not warn for the reported Lublin–Włodawa Polish-only pair', () => {
    const result = RouteValidator.validate(makePoints([51.2465, 22.5684], [51.5481, 23.5551]));
    expect(result.valid).toBe(true);
    expect(result.warnings).not.toContain(warning());
  });
  it('does not assert actual crossing from same-side or outside-only waypoints', () => {
    const by = RouteValidator.validate(makePoints([53.9, 27.56], [53.14, 26.01]));
    const outside = RouteValidator.validate(makePoints([53.1325, 23.1688], [54.6872, 25.2797]));
    expect(by.warnings).not.toContain(warning());
    expect(outside.warnings).not.toContain(warning());
  });
  it('shows only contour-qualified caution when waypoints really differ in country membership', () => {
    const result = RouteValidator.validate(makePoints([51.2465, 22.5684], [52.0975, 23.7341]));
    expect(result.warnings).toContain(warning());
  });
  it('does not categorize invalid coordinates as outside Belarus', () => {
    const result = RouteValidator.validate(makePoints([53.9, 27.56], [91, 23.8]));
    expect(result.valid).toBe(false);
    expect(result.warnings).not.toContain(warning());
  });
});

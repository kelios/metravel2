import { i18n } from '@/i18n';
import { RouteValidator } from '@/utils/routeValidator';
import { formatDistanceMeters } from '@/utils/distanceCalculator';
import { CoordinateConverter } from '@/utils/coordinateConverter';
import type { RoutePoint } from '@/types/route';

const points = (...coordinates: [number, number][]): RoutePoint[] => coordinates.map(([lat, lng], index) => ({
  id: String(index), coordinates: { lat, lng }, type: index === 0 ? 'start' : 'end',
  address: 'Synthetic stop', timestamp: 0,
}));

describe('route length validation localization', () => {
  afterEach(async () => { await i18n.changeLanguage('ru'); });
  it.each([
    ['ru', 'Маршрут слишком длинный', 'Максимум', '500 км'],
    ['be', 'Маршрут занадта доўгі', 'Максімум', '500 км'],
    ['uk', 'Маршрут надто довгий', 'Максимум', '500 км'],
    ['pl', 'Trasa jest za długa', 'Maksimum', '500 km'],
    ['en', 'The route is too long', 'Maximum', '500 km'],
  ] as const)('shows the existing 500 km rule in %s', async (locale, title, maximum, limit) => {
    await i18n.changeLanguage(locale);
    const long = points([50.0614, 19.9366], [52.52, 13.405]);
    const measured = CoordinateConverter.pathDistance(long.map(point => point.coordinates));
    expect(measured).toBeGreaterThan(500000);
    const result = RouteValidator.validate(long);
    expect(result.valid).toBe(false);
    expect(formatDistanceMeters(RouteValidator.MAX_DISTANCE)).toBe(limit);
    expect(result.errors).toContain(`${title} (${CoordinateConverter.formatDistance(measured)}). ${maximum}: ${limit}`);
    expect(RouteValidator.validate(points([50.0614, 19.9366], [50.076, 19.96])).valid).toBe(true);
  });
});

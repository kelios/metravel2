import { toFavoriteItems, normalizeServerTravelCards } from '@/utils/normalizeServerTravelItem';

it('projects identical shared card semantics without changing legacy IDs, duplicate order or dates', () => {
  const dto = [
    { id: 21, slug: 'route', name: 'Route', countryName: 'PL', cityName: 'Krakow',
      travel_image_thumb_url: '/photo.jpg', updated_at: '2026-12-22T10:00:00Z' },
    { id: 21, slug: 'route', name: 'Route repeated', updated_at: '2026-12-22T11:00:00Z' },
  ];
  expect(toFavoriteItems(dto)).toEqual([
    { id: 21, type: 'travel', title: 'Route', url: '/travels/route', imageUrl: '/photo.jpg',
      country: 'PL', city: 'Krakow', addedAt: Date.parse(dto[0].updated_at) },
    { id: 21, type: 'travel', title: 'Route repeated', url: '/travels/route', imageUrl: undefined,
      country: undefined, city: undefined, addedAt: Date.parse(dto[1].updated_at) },
  ]);
  expect(toFavoriteItems(null)).toEqual([]);
});

it('preserves canonical normalizeServerTravelCards fallback including missing media and invalid timestamp', () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(12345);
  try {
    const input = [{ id: 42, name: '', updated_at: 'invalid' }];
    const [normal] = normalizeServerTravelCards(input);
    const { timestamp, ...card } = normal;
    expect(toFavoriteItems(input)).toEqual([{ ...card, addedAt: timestamp }]);
    expect(timestamp).toBe(12345);
  } finally { clock.mockRestore(); }
});

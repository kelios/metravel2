/**
 * @jest-environment node
 *
 * #3528: точки подборок 982–985 вышли без фото. Скрипт берёт кадр из точки
 * статьи-источника автора 1 с теми же координатами; здесь — чистая логика плана.
 */
const {
  hasPhoto,
  photoCandidates,
  planPointPhotos,
  sourceSlugs,
  getCompilation,
} = require('../../scripts/compilation-point-photos.js');
const { TokenError } = require('../../scripts/lib/metravel-token-errors.js');

const PHOTO = 'https://metravel.by/address-image/1/conversions/a.webp';

describe('compilation-point-photos', () => {
  it('обрубок /address-image/ и пустая строка — не фото', () => {
    expect(hasPhoto(PHOTO)).toBe(true);
    expect(hasPhoto('https://metravel.by/address-image/')).toBe(false);
    expect(hasPhoto('')).toBe(false);
    expect(hasPhoto(null)).toBe(false);
  });

  it('источники — ссылки /travels/<slug> тела без повторов, якоря и квесты не берутся', () => {
    const html = '<a href="/travels/a">A</a><a href="https://metravel.by/travels/b?x=1">B</a>'
      + '<a href="/travels/a#top">A2</a><a href="/quests/1/krakow-dragon">Q</a><a href="https://tpn.gov.pl/">TPN</a>';
    expect(sourceSlugs(html)).toEqual(['a', 'b']);
    expect(sourceSlugs('<a href="https://example.com/travels/x">X</a><a href=\'/travels/c\'>C</a>')).toEqual(['c']);
  });

  it('кандидаты — только опубликованные статьи автора 1 и только точки с фото', () => {
    const point = (id: number, url: string | null) => ({ id, address: `p${id}`, coord: '49.2,19.9', travelImageThumbUrl: url });
    const candidates = photoCandidates([
      { id: 10, userIds: '1', publish: true, moderation: true, travelAddress: [point(1, PHOTO), point(2, 'https://metravel.by/address-image/')] },
      { id: 11, userIds: '7', publish: true, moderation: true, travelAddress: [point(3, PHOTO)] },
      { id: 12, userIds: '1', publish: false, moderation: true, travelAddress: [point(4, PHOTO)] },
    ]);
    expect(candidates.map((c: { travelId: number }) => c.travelId)).toEqual([10]);
  });

  it('план: ближайший кадр в пределах порога, дальний — ошибка с расстоянием, точка с фото — пропуск', () => {
    const candidates = [
      { travelId: 362, address: 'Морское Око', coord: { lat: 49.2017, lng: 20.0710 }, url: PHOTO },
      { travelId: 738, address: 'Рысы', coord: { lat: 49.1795, lng: 20.0881 }, url: PHOTO },
    ];
    const plan = planPointPhotos([
      { id: 1, address: 'Морское Око', coord: '49.2017,20.0710', travelImageThumbUrl: null },
      { id: 2, address: 'Турбач', coord: '49.5428,20.1117', travelImageThumbUrl: '' },
      { id: 3, address: 'Гевонт', coord: '49.2510,19.9341', travelImageThumbUrl: PHOTO },
      { id: 4, address: 'Без координат', coord: '', travelImageThumbUrl: null },
    ], candidates, 150);
    expect(plan.map((p: { action: string }) => p.action)).toEqual(['upload', 'miss', 'skip', 'miss']);
    expect(plan[0]).toMatchObject({ source: { travelId: 362 }, dist: 0 });
    expect(plan[1].reason).toMatch(/^ближайший кадр в \d+ м \(Морское Око\)$/);
    expect(plan[3].reason).toBe('нет координат');
  });

  describe('getCompilation: черновик подборки читается сессией автора', () => {
    const okResponse = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

    it('опубликованная подборка — публичным GET, без сессии', async () => {
      const authorSession = jest.fn();
      const travel = await getCompilation(985, { fetchPublic: async () => ({ id: 985 }), authorSession });
      expect(travel).toEqual({ id: 985 });
      expect(authorSession).not.toHaveBeenCalled();
    });

    it('публичный 404 (черновик) — GET той же статьи сессией автора', async () => {
      const request = jest.fn(async () => okResponse({ id: 992, publish: false }));
      const travel = await getCompilation(992, {
        fetchPublic: async () => { throw new TokenError('response', { status: 404 }); },
        authorSession: () => ({ request }),
      });
      expect(travel).toEqual({ id: 992, publish: false });
      expect(request).toHaveBeenCalledWith('https://metravel.by/api/travels/992/', { method: 'GET' });
    });

    it('другие ошибки публичного чтения не маскируются сессией', async () => {
      const authorSession = jest.fn();
      await expect(getCompilation(1, {
        fetchPublic: async () => { throw new TokenError('response', { status: 500 }); },
        authorSession,
      })).rejects.toMatchObject({ status: 500 });
      expect(authorSession).not.toHaveBeenCalled();
    });

    it('сессия тоже не видит статью — ошибка со статусом', async () => {
      await expect(getCompilation(2, {
        fetchPublic: async () => { throw new TokenError('response', { status: 404 }); },
        authorSession: () => ({ request: async () => ({ ok: false, status: 403 }) }),
      })).rejects.toMatchObject({ status: 403 });
    });
  });
});

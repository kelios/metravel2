/**
 * @jest-environment node
 *
 * 14.12.2026: подборки 982–985 и 996–998 вышли с пустой галереей, хотя у
 * каждой статьи-источника кадров 8–10. Скрипт собирает галерею подборки из
 * галерей источников; здесь — чистая логика: источники, подписи, план.
 */
const {
  captionNeedsName,
  nameFromSourceIndex,
  usableName,
  galleryCaption,
  placeFromHeading,
  placeSources,
  planGallery,
  roundRobinCandidates,
} = require('../../scripts/compilation-gallery-photos.js');

describe('compilation-gallery-photos', () => {
  it('имя места — заголовок раздела до тире или двоеточия', () => {
    expect(placeFromHeading('Каспровы Верх — 4,4 км до Кузниц')).toBe('Каспровы Верх');
    expect(placeFromHeading('<b>Пенины</b>: замок Чорштын и Соколица')).toBe('Пенины');
    expect(placeFromHeading('Смоляны')).toBe('Смоляны');
  });

  it('источники — ссылки разделов мест; лид, хвост и сама подборка не берутся', () => {
    const html = [
      '<p>Лид: <a href="/travels/vitebsk">Витебск за день</a>.</p>',
      '<h2>Смоляны — 60 км</h2><p><a href="/travels/smolyany">Смоляны</a> и <a href="/travels/self">я</a></p>',
      '<h2>Корытенский Мох</h2><p><a href="/travels/moh">Мох</a> <a href="/travels/smolyany">ещё раз</a></p>',
      '<h2>Если соберётесь</h2><p><a href="/travels/gear">снаряжение</a></p>',
      '<h2>Что рядом</h2><ul><li><a href="/travels/hub">хаб</a></li></ul>',
    ].join('');
    expect(placeSources(html, 'self')).toEqual([
      { slug: 'smolyany', place: 'Смоляны' },
      { slug: 'moh', place: 'Корытенский Мох' },
    ]);
  });

  it('без ссылок в разделах мест — запасной путь: ссылки всего тела вместе с лидом, заголовок хвоста — не место', () => {
    const html = '<p><a href="/travels/a">A</a></p><h2>Гевонт</h2><p>без ссылки</p>'
      + '<h2>Что рядом</h2><p><a href="/travels/b">B</a></p><h2>Источники</h2><ul><li><a href="/travels/c">C</a></li></ul>';
    expect(placeSources(html, 'self')).toEqual([{ slug: 'a', place: '' }, { slug: 'b', place: '' }, { slug: 'c', place: '' }]);
  });

  it('заголовок с HTML-сущностями — имя места без них', () => {
    expect(placeSources('<h2>Озеро &quot;Белое&quot;&nbsp;— 5 км</h2><p><a href="/travels/beloe">Белое</a></p>', 'self'))
      .toEqual([{ slug: 'beloe', place: 'Озеро "Белое"' }]);
  });

  it('подпись: с именем — как есть; описательная — с именем места; пустая и латиница — имя места', () => {
    const opts = { place: 'Каспровы Верх', sourceName: 'Каспровы Верх: высота 1987 м' };
    expect(galleryCaption('Морское Око у берега', opts)).toBe('Морское Око у берега');
    expect(galleryCaption('Олень у тропы на лесной поляне', opts)).toBe('Каспровы Верх: олень у тропы на лесной поляне');
    expect(galleryCaption('', opts)).toBe('Каспровы Верх');
    expect(galleryCaption('kasa TPN', opts)).toBe('Каспровы Верх');
    expect(galleryCaption('Konfederacji Tatrzańskiej', opts)).toBe('Каспровы Верх');
    expect(galleryCaption('Долина пяти озер в августе.', { sourceName: 'Долина пяти озер' })).toBe('Долина пяти озер в августе');
    // Без имени места — название статьи до двоеточия, а не «…: высота 1987 м: олень…».
    expect(galleryCaption('Олень у тропы', { sourceName: 'Каспровы Верх: высота 1987 м' })).toBe('Каспровы Верх: олень у тропы');
    expect(galleryCaption('', { sourceName: 'Каспровы Верх: высота 1987 м' })).toBe('Каспровы Верх');
  });

  it('кандидаты по кругу: первый кадр каждого места, потом второй; чужие и черновики — мимо', () => {
    const g = (n: string) => ({ id: n, url: `/gallery/${n}.webp`, caption: `Замок ${n}` });
    const source = (id: number, gallery: object[], extra = {}) => ({ id, name: `S${id}`, place: `Место ${id}`, userIds: '1', publish: true, moderation: true, gallery, ...extra });
    const list = roundRobinCandidates([
      source(1, [g('a1'), g('a2'), g('a3')]),
      source(2, [g('b1')]),
      source(3, [g('c1')], { userIds: '7' }),
      source(4, [g('d1')], { publish: false }),
    ]);
    expect(list.map((c: { url: string }) => c.url.replace('https://metravel.by/gallery/', ''))).toEqual(['a1.webp', 'b1.webp', 'a2.webp', 'a3.webp']);
  });

  it('план: доливает до цели, пропускает дубль тела (md5 и dhash), людей в подписи, нескачанный кадр и кадр без dhash', async () => {
    // dhash 256 бит: первые n единиц — расстояние между bits(a) и bits(b) = |a − b|.
    const bits = (n: number) => Array.from({ length: 256 }, (_, i) => (i < n ? 1 : 0));
    const candidates = [
      { url: 'u1', caption: 'Замок в Мире' },
      { url: 'u2', caption: 'Мы у замка в Мире' },
      { url: 'u3', caption: 'Озеро Свитязь' },
      { url: 'u7', caption: 'Мирский замок, перекодированный' },
      { url: 'u8', caption: 'Лида' },
      { url: 'u4', caption: 'Костёл в Новогрудке' },
      { url: 'u5', caption: 'Несвиж' },
      { url: 'u6', caption: 'Гродно' },
    ];
    const prints: Record<string, { md5: string; dhash: number[] | null } | null> = {
      u1: { md5: 'body', dhash: bits(0) },
      u3: null,
      u7: { md5: 'other', dhash: bits(10) },
      u8: { md5: 'x8', dhash: null },
      u4: { md5: 'x4', dhash: bits(100) },
      u5: { md5: 'x4', dhash: bits(200) },
      u6: { md5: 'x6', dhash: bits(200) },
    };
    const plan = await planGallery({
      candidates,
      existing: [{ md5: 'body', dhash: bits(0) }],
      existingGalleryCount: 1,
      target: 3,
      fingerprint: async (c: { url: string }) => prints[c.url],
    });
    expect(plan.need).toBe(2);
    expect(plan.picked.map((p: { url: string }) => p.url)).toEqual(['u4', 'u6']);
    expect(plan.skipped.map((s: { reason: string }) => s.reason)).toEqual([
      'уже есть в теле или галерее', 'люди в подписи «Мы у замка в Мире»', 'кадр не скачался', 'уже есть в теле или галерее',
      'нет dhash (ffmpeg не декодировал кадр)', 'уже есть в теле или галерее',
    ]);
  });

  it('галерея уже на цели — заливать нечего', async () => {
    const fingerprint = jest.fn();
    const plan = await planGallery({ candidates: [{ url: 'u', caption: 'Замок в Мире' }], existing: [], existingGalleryCount: 30, target: 30, fingerprint });
    expect(plan.picked).toEqual([]);
    expect(fingerprint).not.toHaveBeenCalled();
  });

  describe('имя кадра без подписи — из самой статьи-источника (998, 14.12.2026)', () => {
    const bitsAt = (flip: number) => Array.from({ length: 256 }, (_, i) => (i < flip ? 1 : 0));

    it('подпись не годится: пусто, сырое имя точки, латиница', () => {
      expect(captionNeedsName('')).toBe(true);
      expect(captionNeedsName('kasa TPN')).toBe(true);
      expect(captionNeedsName('Усадьба Пеликанов')).toBe(false);
    });

    it('имя-кандидат: без людей, не название статьи, по-русски', () => {
      expect(usableName('Усадебный дом Вавжецких', 'Усадьбы Вавжецких и Плятеров')).toBe(true);
      expect(usableName('Мы у костёла', 'S')).toBe(false);
      expect(usableName('Усадьбы Вавжецких и Плятеров', 'Усадьбы Вавжецких и Плятеров')).toBe(false);
      expect(usableName('Bobrowe Rozlewisko', 'S')).toBe(false);
    });

    it('ближайшая пара по dhash в пределах порога, дальше порога — пусто', () => {
      const index = [{ dhash: bitsAt(30), name: 'Костёл в Опсе' }, { dhash: bitsAt(5), name: 'Усадебный дом Вавжецких' }];
      expect(nameFromSourceIndex({ dhash: bitsAt(0) }, index)).toBe('Усадебный дом Вавжецких');
      expect(nameFromSourceIndex({ dhash: bitsAt(100) }, index)).toBe('');
      expect(nameFromSourceIndex({ dhash: null }, index)).toBe('');
    });

    it('план: найденное имя заменяет заглушку, ненайденное помечается stub', async () => {
      const context = { place: 'Родник Лазёнки', sourceName: 'Усадьбы', nameStems: new Set() };
      const candidates = [
        { url: 'a', caption: 'Родник Лазёнки', needsName: true, context },
        { url: 'b', caption: 'Родник Лазёнки', needsName: true, context },
      ];
      const prints: Record<string, object> = { a: { md5: 'a', dhash: bitsAt(0) }, b: { md5: 'b', dhash: bitsAt(128) } };
      const plan = await planGallery({
        candidates, existing: [], existingGalleryCount: 0, target: 2,
        fingerprint: async (c: { url: string }) => prints[c.url],
        resolveName: async (c: { url: string }) => (c.url === 'a' ? 'Усадебный дом Вавжецких в Видзах' : ''),
      });
      expect(plan.picked.map((p: { caption: string; stub: boolean }) => [p.caption, p.stub])).toEqual([
        ['Усадебный дом Вавжецких в Видзах', false],
        ['Родник Лазёнки', true],
      ]);
    });
  });
});

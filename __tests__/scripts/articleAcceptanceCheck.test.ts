/**
 * @jest-environment node
 *
 * Node-CLI скрипт приёмки статьи: ему нужен Node-овский AbortSignal.timeout и fetch,
 * а не jsdom-окно (jsdom 20 из jest-environment-jsdom 29 не реализует AbortSignal.timeout).
 */
const {
  checkCreatedAt,
  checkBodyStructure,
  checkGenreHeadings,
  checkLinkAnchors,
  checkInPageAnchors,
  checkPointNames,
  checkPointPhotos,
  checkQuestLinks,
  dhashFromGray,
  extractImages,
  findDuplicates,
  findPeopleInCaption,
  fetchTravelDetail,
  findPrivateParams,
  formatReport,
  hamming,
  isUnnamedCaption,
  isVagueAnchor,
  placeNameStems,
  questLinks,
  runChecks,
  textMarkers,
} = require('../../scripts/article-acceptance-check.js');

const ORIGIN = 'https://metravel.by';

type Stub = { status?: number; json?: unknown; bytes?: Buffer };

// Глобальный fetch под jest — RN-полифил, поэтому стаб передаётся явно.
const stubFetch = (routes: Record<string, Stub>) => async (url: string) => {
  const route = routes[url] ?? { status: 404 };
  const status = route.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => route.json,
    arrayBuffer: async () => {
      const bytes = route.bytes ?? Buffer.from('');
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
  };
};

describe('article-acceptance-check: правила по отдельности', () => {
  it('отклоняет мёртвые #ссылки и принимает существующие явные id, включая percent-encoding', () => {
    const html = '<a href="#missing">Нет</a><a href="#%D1%91%D0%B6">Ёж</a>'
      + '<a href="#x">Да</a><span id="ёж"></span><h2 id="x">Место</h2>'
      + '<a href="/travels/other#q">Другой материал</a><a href="#">В начало</a>';
    expect(checkInPageAnchors(html)).toEqual(['#missing: в теле нет цели id="missing"']);
  });

  it('canonical HTML содержит реальный авто-id и нормализованную ссылку, а не догадку по заголовку', () => {
    const raw = '<a href="#Kraków">Город</a><h2>Kraków</h2>';
    expect(checkInPageAnchors(raw, { safe_html: '<a href="#kraków">Город</a><h2 id="kraków">Kraków</h2>' })).toEqual([]);
    expect(checkInPageAnchors(raw, { safe_html: '<a href="#missing">Город</a><h2 id="kraków">Kraków</h2>' }))
      .toEqual(['#missing: в теле нет цели id="missing"']);
  });

  it('принимает только соответствующий порядковый legacy-авто-id, не подменяет явный id', () => {
    const links = '<a href="#first">1</a><a href="#first">1</a><a href="#second">2</a>';
    expect(checkInPageAnchors(links + '<h2>1. <strong>Первый</strong></h2><h3>2) Второй</h3>')).toEqual([]);
    expect(checkInPageAnchors(links + '<h2 id="other">1. Первый</h2><h3>2) Второй</h3>'))
      .toEqual(['#first: в теле нет цели id="first"']);
  });

  it('не считает id из комментария, инертных шаблонов и атрибутов текста; malformed escape — ошибка', () => {
    expect(checkInPageAnchors('<a href="#x">Нет</a><a href="#%zz">Нет</a><!-- <h2 id="x">x</h2> -->'
      + `<template><span id="x">x</span></template><p title='id="x"'>x</p>`))
      .toEqual(['#x: в теле нет цели id="x"', '#%zz: некорректный escape в якоре']);
  });

  it('ловит людей в подписях только целым словом, кириллические границы', () => {
    expect(findPeopleInCaption('Селфи Юли с мужем у карьера')).toBe('Селфи');
    expect(findPeopleInCaption('Портрет Юли у карьера')).toBe('Юли');
    expect(findPeopleInCaption('Мы вдвоём на маршруте')).toBe('Мы');
    expect(findPeopleInCaption('Идём к перевалу')).toBe('Идём');
    expect(findPeopleInCaption('Велосипедист на мосту')).toBe('Велосипедист');
    expect(findPeopleInCaption('Ворота Брамы Краковской')).toBeNull();
    expect(findPeopleInCaption('Холмы за окном поезда')).toBeNull();
    expect(findPeopleInCaption('Каменные ворота у Наскального')).toBeNull();
    expect(findPeopleInCaption('Карьер в Забежуве: известняковая стена над водой')).toBeNull();
  });

  it('требует в подписи название места, а не описание кадра', () => {
    const stems = placeNameStems({ cityName: 'Краков', countryName: 'Польша', points: ['Замок Тенчин / Zamek Tenczyn'] });
    expect(isUnnamedCaption('Замок за прудом и зелёными зарослями', stems)).toBe(true);
    expect(isUnnamedCaption('Пруд с кувшинками в зелёном парке', stems)).toBe(true);
    expect(isUnnamedCaption('Замок на скале', stems)).toBe(true);
    expect(isUnnamedCaption('Замок в Бендзине', stems)).toBe(false);
    expect(isUnnamedCaption('Холмы у Могилян', stems)).toBe(false);
    expect(isUnnamedCaption('Залив Криспинов (Zalew Kryspinów)', stems)).toBe(false);
    expect(isUnnamedCaption('Форт № 31 «Святой Бенедикт»', stems)).toBe(false);
    expect(isUnnamedCaption('Мирский замок: красные башни под облаками', stems)).toBe(false);
    expect(isUnnamedCaption('Краков на велосипеде', stems)).toBe(false);
    expect(isUnnamedCaption('Тенчин зимой', stems)).toBe(false);
    expect(isUnnamedCaption('', stems)).toBe(false);
    // Вторая фраза с заглавной — не имя; сокращение перед именем — имя.
    expect(isUnnamedCaption('Замок на скале. Вид снизу', stems)).toBe(true);
    expect(isUnnamedCaption('Берег оз. Нарочь', stems)).toBe(false);
    // Нарицательные прилагательные на -ский имени не дают.
    expect(isUnnamedCaption('Готический костёл на холме', stems)).toBe(true);
    expect(isUnnamedCaption('Городская площадь вечером', stems)).toBe(true);
  });

  it('берёт основы имён из составных cityName/страны, а не нарицательные слова', () => {
    // cityName на проде — часто имя первой точки: «Замок Мальборк», «Мёртвое озеро».
    expect([...placeNameStems({ cityName: 'Замок Мальборк (Muzeum Zamkowe w Malborku)', countryName: 'Польша, Чехия' })])
      .toEqual(['мальб', 'польш', 'чехия']);
    expect([...placeNameStems({ cityName: 'Мирский Замок' })]).toEqual(['мирск']);
    const wawel = placeNameStems({ points: ['Вавельский замок', 'Готический костёл'] });
    expect([...wawel]).toEqual(['вавел']);
    expect(isUnnamedCaption('Вавель на рассвете', wawel)).toBe(false);
    expect([...placeNameStems({ cityName: 'Мёртвое озеро' })]).toEqual([]);
    expect([...placeNameStems({ cityName: 'Ошмяны - Боруны - граница Минской области' })]).toEqual(['ошмян', 'борун', 'минск']);
    const stems = placeNameStems({ cityName: 'Замок Мальборк', countryName: 'Польша' });
    expect(isUnnamedCaption('Замок на скале', stems)).toBe(true);
    expect(isUnnamedCaption('Мальборк с реки', stems)).toBe(false);
  });

  it('разбирает img: абсолютный src, alt с сущностями', () => {
    expect(extractImages('<p><img src="/travel-description-image/a.webp" alt="Замок &quot;Ойцув&quot;"></p><img src=\'http://metravel.by/x.webp\'>', ORIGIN))
      .toEqual([
        { src: 'https://metravel.by/travel-description-image/a.webp', alt: 'Замок "Ойцув"' },
        { src: 'https://metravel.by/x.webp', alt: '' },
      ]);
  });

  it('имена точек: адреса и коды дорог — дефект, описательное имя с кодом — норма', () => {
    expect(checkPointNames([
      { id: 1, address: '964' },
      { id: 2, address: 'S7' },
      { id: 3, address: 'Krakowska 149' },
      { id: 4, address: 'Парковка у трассы S7 (Pcim)' },
      { id: 5, address: 'Второе Рогачское озеро (Roháčske plesá)' },
      { id: 6, address: 'Rohacske plesa - Tri Kopy' },
      { id: 7, address: 'Rohacske plesa - Tri Kopy' },
    ])).toEqual([
      'точка 1: «964» — адрес/код вместо имени места',
      'точка 2: «S7» — адрес/код вместо имени места',
      'точка 3: «Krakowska 149» — адрес/код вместо имени места',
      '«rohacske plesa - tri kopy» ×2 — дубль имени точки',
    ]);
  });

  it('принимает старые year/month и точную дату независимо от типа статьи', () => {
    const now = Date.parse('2026-10-26T12:00:00Z');
    for (const month of [[], [5, 6], [1, 2, 12]]) {
      expect(checkCreatedAt({ year: 2024, month, created_at: '2026-10-25T06:00:00Z' }, { now })).toEqual([]);
    }
    for (const created_at of [undefined, null, '']) {
      expect(checkCreatedAt({ year: 2024, month: [5], created_at }, { now })).toEqual([]);
    }
    expect(checkCreatedAt({ created_at: '2024-02-29' }, { now })).toEqual([]);
    expect(checkCreatedAt({ created_at: '2024-02-29T00:30:00+03:00' }, { now })).toEqual([]);
    expect(checkCreatedAt({ created_at: '2024-02-29T23:59:59.999999-03:00' }, { now })).toEqual([]);
    expect(checkCreatedAt({ created_at: '2026-10-26T12:00:00Z' }, { now })).toEqual([]);
    expect(checkCreatedAt({ created_at: '2026-10-26T12:00:01Z' }, { now }))
      .toEqual(['created_at 2026-10-26T12:00:01Z — дата в будущем']);
  });

  it.each(['2026-10', 'invalid', '2026-02-30T06:00:00Z', '2025-02-29', '2026-13-01', '0000-01-01', '2026-10-25T24:00:00Z', '2026-10-25T25:00:00Z'])(
    'отклоняет невалидную заданную дату %s, даже при допустимых year/month', (created_at) => {
      expect(checkCreatedAt({ year: 2024, month: [5], created_at }))
        .toEqual(['created_at содержит некорректную дату']);
    },
  );

  it('sid=/checkin= — приватные данные, aid=/label= — партнёрка', () => {
    expect(findPrivateParams([
      'https://www.booking.com/hotel/pl/x.html?aid=123&label=metravel',
      'https://www.booking.com/hotel/pl/x.html?aid=1&sid=abc',
      'https://www.booking.com/searchresults.html?checkin=2026-01-01',
    ])).toEqual([
      'https://www.booking.com/hotel/pl/x.html?aid=1&sid=abc',
      'https://www.booking.com/searchresults.html?checkin=2026-01-01',
    ]);
  });

  it('маркеры: [уточнить], сентинел, Instagram-iframe', () => {
    expect(textMarkers({
      description: '<p>Высота 1200 м [уточнить]</p><iframe src="https://www.instagram.com/reel/abc/embed"></iframe>',
      plus: '__draft_placeholder__',
      minus: '<p>чисто</p>',
    })).toEqual([
      'description: [уточнить] ×1',
      'description: Instagram-iframe (в теле — только <p><a href=".../reel/<id>/">) ×1',
      'plus: __draft_placeholder__ ×1',
    ]);
  });

  it('жанр 2d: <h1>, эмодзи и разделы путеводителя — дефект, места и вопросы FAQ — норма', () => {
    expect(checkGenreHeadings([
      '<h1>Общий план маршрута</h1>',
      '<h2>Практическая информация</h2>',
      '<h2>Как добраться из Кракова</h2>',
      '<h2>🏔 Вершина Каспрового</h2>',
      '<h3>3) Итог:</h3>',
      '<h2>Если соберётесь</h2><h2>Если соберетесь</h2>',
      '<h3>1️⃣ Легенды и факты</h3>',
      '<h3>🚌 Как добраться до Закопане?</h3>',
      '<h2>Как перемещаться по Кракову</h2>',
      '<h2>Когда лучше ехать в Краков</h2>',
      '<h3>Главные музеи: расписание и официальные страницы</h3>',
      '<h2>Когда ехать и что взять</h2><h2>Где поесть в Люблине</h2><h2>Где остановиться в Париже</h2>',
      '<h2>Где жить</h2><h2>Какие музеи Кракова выбрать</h2>',
    ].join(''))).toEqual([
      '<h1> в теле: 1',
      'раздел путеводителя «Практическая информация»',
      'раздел путеводителя «Как добраться из Кракова»',
      'эмодзи в заголовке «🏔 Вершина Каспрового»',
      'раздел путеводителя «3) Итог:»',
      'эмодзи в заголовке «1️⃣ Легенды и факты»',
      'раздел путеводителя «1️⃣ Легенды и факты»',
      'эмодзи в заголовке «🚌 Как добраться до Закопане?»',
      'раздел путеводителя «Как перемещаться по Кракову»',
      'раздел путеводителя «Когда лучше ехать в Краков»',
      'раздел путеводителя «Главные музеи: расписание и официальные страницы»',
      'раздел путеводителя «Когда ехать и что взять»',
      'раздел путеводителя «Где поесть в Люблине»',
      'раздел путеводителя «Где остановиться в Париже»',
      'раздел путеводителя «Где жить»',
      'раздел путеводителя «Какие музеи Кракова выбрать»',
      '«Если соберётесь» заголовком: 2',
    ]);
    expect(checkGenreHeadings([
      '<h2>Болото Ельня</h2>',
      '<h2>Подъём на Каспровый Верх</h2>',
      '<h3>Как добраться до Морского Ока зимой?</h3>',
      '<h2>Если соберётесь</h2>',
      '<h2>История Вавеля в двух легендах</h2>',
      '<h2>Что рядом</h2><h2>Квесты по городам рядом</h2>',
      '<h2>Где жили мы в Казимеже</h2><h3>Когда ехали домой</h3><h2>Музей Чарторыйских</h2>',
      '<h3>Где поесть в Кракове?</h3>',
      '<h2>Что ещё посмотреть в Будапеште</h2><h3>Будайская крепость и Замковый квартал</h3>',
    ].join(''))).toEqual([]);
  });

  it('сводка «Коротко» в начале — раздел путеводителя, практика только в «Если соберётесь»', () => {
    expect(checkGenreHeadings('<h2>Коротко</h2><table></table><h2>В двух словах:</h2><h2>Короткий подъём к замку</h2>'))
      .toEqual(['раздел путеводителя «Коротко»', 'раздел путеводителя «В двух словах:»']);
  });

  it('справка «Что ещё посмотреть» о непосещённых местах — один блок в хвосте', () => {
    expect(checkGenreHeadings(
      '<h2>Что ещё посмотреть в Будапеште</h2><h2>Что еще посмотреть рядом</h2>',
    )).toEqual(['«Что ещё посмотреть» заголовком: 2']);
  });

  it('структура тела: пустые заголовки и задвоенный FAQ — дефект', () => {
    expect(checkBodyStructure([
      '<h2></h2><h3>&nbsp;</h3><h2> <br> </h2>',
      '<h2>Частые вопросы: Потсдам</h2><p><strong>Можно ли с собакой?</strong> Да.</p>',
      '<h2>Частые вопросы: Потсдам</h2><details><summary><strong>Можно ли с собакой?</strong></summary><p>Да.</p></details>',
    ].join(''))).toEqual([
      'пустых заголовков: 3',
      'блоков «Частые вопросы»: 2',
      'вопросы FAQ повторяются: «можно ли с собакой» ×2',
    ]);
  });

  it('структура тела: повтор FAQ ловится и в h3-вопросах, «Часто задаваемых», с тегом внутри <strong>', () => {
    expect(checkBodyStructure([
      '<h2>Часто задаваемые вопросы</h2><h3>Где парковка?</h3><p>У входа.</p>',
      '<h2>Часто задаваемые вопросы</h2><details><summary><strong>Где <em>парковка</em></strong>?</summary></details>',
      '<p><strong>Можно ли <em>с собакой</em></strong>? Да.</p>',
      '<details><summary><strong>Можно ли с собакой?</strong></summary></details>',
    ].join(''))).toEqual([
      'блоков «Частые вопросы»: 2',
      'вопросы FAQ повторяются: «где парковка» ×2, «можно ли с собакой» ×2',
    ]);
  });

  it('структура тела: заголовок с одной картинкой не пустой', () => {
    expect(checkBodyStructure(
      '<h2><img src="https://metravel.by/x.jpg" alt="Замок"></h2><h3> <img src="y.jpg"> </h3>',
    )).toEqual([]);
  });

  it('структура тела: служебный <summary> без вопроса не считается FAQ', () => {
    expect(checkBodyStructure(
      '<details><summary>Показать маршрут</summary></details><details><summary>Показать маршрут</summary></details>',
    )).toEqual([]);
  });

  it('структура тела: один FAQ на <details> и заголовки с текстом — норма', () => {
    expect(checkBodyStructure([
      '<h2>Замок над долиной</h2><p><strong>Важно?</strong></p>',
      '<h2>Частые вопросы</h2>',
      '<details><summary><strong>Можно ли с собакой?</strong></summary><p>Да.</p></details>',
      '<details><summary><strong>Где парковка?</strong></summary><p>У входа.</p></details>',
    ].join(''))).toEqual([]);
  });

  it('фото точек: пустой url и обрубок /address-image/ — точка без фото (#3528)', () => {
    expect(checkPointPhotos([
      { id: 1, address: 'Морское Око', travelImageThumbUrl: `${ORIGIN}/address-image/16806/conversions/a.webp` },
      { id: 2, address: 'Рысы', travelImageThumbUrl: `${ORIGIN}/address-image/` },
      { id: 3, address: 'Гевонт', travelImageThumbUrl: null },
      { id: 4, address: 'Турбач', travelImageThumbUrl: '' },
    ])).toEqual(['точка 2 «Рысы»: нет фото', 'точка 3 «Гевонт»: нет фото', 'точка 4 «Турбач»: нет фото']);
    expect(checkPointPhotos(undefined)).toEqual([]);
  });

  it('якоря: «здесь», «в отдельной статье», «нашей статье» — дефект; название и суть — норма (#3528)', () => {
    for (const vague of ['здесь', 'Здесь.', 'в отдельной статье', 'нашей статье', 'этой статье', 'в отдельном рассказе', 'подробнее', '«статья»']) {
      expect(isVagueAnchor(vague)).toBe(true);
    }
    for (const named of ['«Гора Турбач (1310 м): поход в Горцах»', 'статье про Рогачи', 'нашем рассказе о четырёх днях в Закопане', 'Дракон', '']) {
      expect(isVagueAnchor(named)).toBe(false);
    }
    expect(checkLinkAnchors([
      '<p><a href="/travels/a">здесь</a> и <a href="https://metravel.by/travels/b"><strong>в отдельной статье</strong></a></p>',
      '<p><a href="https://tpn.gov.pl/">здесь</a> <a href="/travels/c"><img src="x" alt="y"></a> <a href="/travels/d">«Морское Око в мае»</a></p>',
      '<p><a href="/quests/76/zakopane">тут</a> <a href="http://www.metravel.by/travels/e">сюда</a></p>',
    ].join(''))).toEqual([
      '«здесь» → /travels/a: якорь не называет статью',
      '«в отдельной статье» → https://metravel.by/travels/b: якорь не называет статью',
      '«тут» → /quests/76/zakopane: якорь не называет статью',
      '«сюда» → http://www.metravel.by/travels/e: якорь не называет статью',
    ]);
  });

  it('ссылки квестов сверяются с парой (city_id, quest_id) из API', () => {
    const quests = [{ quest_id: 'krakow-dragon', city_id: '1', city_alias: 'krakow', city_legacy_ids: [] }];
    const links = questLinks('<a href="/quests/1/krakow-dragon">a</a><a href="https://metravel.by/quests/krakow/krakow-dragon">b</a><a href="/quests/1/no-such">c</a><a href="/quests">все</a>');
    expect(checkQuestLinks(links, quests)).toEqual({
      problems: ['/quests/1/no-such: quest_id «no-such» нет в /api/quests/'],
      warnings: ['/quests/krakow/krakow-dragon: не канонический путь, нужен /quests/1/krakow-dragon'],
    });
  });

  it('dhash: одинаковая яркость — расстояние 0, инверсия — максимум', () => {
    const gray = Buffer.from(Array.from({ length: 17 * 16 }, (_, i) => (i * 37) % 256));
    const inverted = Buffer.from(gray.map((v) => 255 - v));
    expect(hamming(dhashFromGray(gray), dhashFromGray(gray))).toBe(0);
    expect(hamming(dhashFromGray(gray), dhashFromGray(inverted))).toBeGreaterThan(200);
    expect(findDuplicates([
      { where: 'тело #1', url: 'a', md5: 'x', dhash: null },
      { where: 'тело #2', url: 'b', md5: 'x', dhash: null },
      { where: 'тело #3', url: 'c', md5: 'y', dhash: dhashFromGray(gray) },
      { where: 'тело #4', url: 'd', md5: 'z', dhash: dhashFromGray(gray) },
    ]).map((p: { kind: string }) => p.kind)).toEqual(['md5', 'dhash 0']);
  });
});

describe('article-acceptance-check: прогон по статье', () => {
  const img = (name: string) => `${ORIGIN}/travel-description-image/${name}.jpg.webp`;
  const baseDetail = {
    id: 42,
    slug: 'test-trip',
    name: 'Поход к замку',
    userIds: '1',
    publish: true,
    moderation: true,
    year: 2025,
    month: [5],
    created_at: '2025-05-30T12:00:00Z',
    youtube_link: null,
    plus: null,
    minus: null,
    recommendation: null,
    coordsMeTravel: [{ id: 1, address: 'Замок в Ойцове' }],
    gallery: [{ id: 9, url: `${ORIGIN}/gallery/g1.webp`, caption: 'Руины замка в Ойцове' }],
    description: [
      '<p>Крючок.</p>',
      `<p><img src="${img('a')}" alt="Руины замка в Ойцове" /></p>`,
      `<p><img src="${img('b')}" alt="Тропа к замку в Ойцове" /></p>`,
      '<h2>Что рядом</h2><ul><li><a href="/travels/x">x</a></li></ul>',
      '<h2>Квесты по городам рядом</h2><ul><li><a href="/quests/1/krakow-dragon">Дракон</a></li></ul>',
    ].join(''),
  };
  const routes = (detail: object, imageBytes: Record<string, Buffer>, comments: object[]) => ({
    [`${ORIGIN}/api/travels/42/`]: { json: detail },
    [`${ORIGIN}/api/travel-comments/tree/?travel_id=42`]: { json: { top_level: comments } },
    [`${ORIGIN}/api/quests/?perPage=200`]: { json: { results: [{ quest_id: 'krakow-dragon', city_id: '1' }], next: null } },
    [img('a')]: { bytes: imageBytes.a },
    [img('b')]: { bytes: imageBytes.b },
    [`${ORIGIN}/gallery/g1.webp`]: { bytes: imageBytes.g },
  });
  const fail = (report: { results: { id: string; ok: boolean }[] }) => report.results.filter((r) => !r.ok).map((r) => r.id);

  it('чистая статья проходит все проверки', async () => {
    const report = await runChecks({
      id: 42,
      fetchImpl: stubFetch(routes(baseDetail, { a: Buffer.from('A'), b: Buffer.from('B'), g: Buffer.from('G') }, [{ id: 5, user: 120 }])),
      grayThumbnail: () => null,
    });
    expect(fail(report)).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it('интеграция: legacy-дата, пустой month и отчёт не зависят от жанра и ссылок', async () => {
    for (const created_at of [null, '2026-09-01T08:00:00Z']) {
      const report = await runChecks({
        id: 42,
        images: false,
        fetchImpl: stubFetch(routes({ ...baseDetail, month: [], created_at }, {}, [{ id: 5, user: 120 }])),
      });
      expect(fail(report)).toEqual([]);
      expect(formatReport(report)).toContain('✓ created-at: created_at, если задан: корректная дата не в будущем; year/month независимы');
      expect(formatReport(report)).not.toContain('подборка');
    }
  });

  it('ловит дубль кадра, address-image, людей в alt, пропавший комментарий редакции и sid=', async () => {
    const detail = {
      ...baseDetail,
      description: `${baseDetail.description}<h2>Практическая информация</h2><p><img src="${ORIGIN}/address-image/1/conversions/p.webp" alt="Мы на вершине Сокольицы" /></p><p><a href="https://booking.com/h?sid=1">жильё</a></p>`,
    };
    const routesWithPoint = {
      ...routes(detail, { a: Buffer.from('SAME'), b: Buffer.from('SAME'), g: Buffer.from('G') }, [{ id: 5, user: 104 }]),
      [`${ORIGIN}/address-image/1/conversions/p.webp`]: { status: 404 },
    };
    const report = await runChecks({ id: 42, fetchImpl: stubFetch(routesWithPoint), grayThumbnail: () => null });
    expect(fail(report)).toEqual(['img-family', 'captions-place', 'img-status', 'img-duplicates', 'genre-2d', 'editorial-comment', 'private-data']);
  });

  it('ловит точку без фото и размытый якорь ссылки на статью (#3528)', async () => {
    const detail = {
      ...baseDetail,
      travelAddress: [
        { id: 1, address: 'Замок в Ойцове', travelImageThumbUrl: `${ORIGIN}/address-image/1/conversions/p.webp` },
        { id: 2, address: 'Брама Краковска', travelImageThumbUrl: `${ORIGIN}/address-image/` },
      ],
      description: baseDetail.description.replace('<a href="/travels/x">x</a>', '<a href="/travels/x">в отдельной статье</a>'),
    };
    const report = await runChecks({ id: 42, images: false, fetchImpl: stubFetch(routes(detail, {}, [{ id: 5, user: 120 }])) });
    expect(fail(report)).toEqual(['point-photos', 'link-anchors']);
  });

  it('интеграция: мёртвая ссылка не проходит приёмку статьи (#4448)', async () => {
    const detail = { ...baseDetail, description: `${baseDetail.description}<a href="#x">Место</a>` };
    const report = await runChecks({ id: 42, images: false, fetchImpl: stubFetch(routes(detail, {}, [{ id: 5, user: 120 }])) });
    expect(fail(report)).toEqual(['in-page-anchors']);
    expect(formatReport(report)).toContain('#x: в теле нет цели id="x"');
  });

  it('пустая галерея — ✗ gallery-filled, меньше десяти кадров — только предупреждение (14.12.2026)', async () => {
    const empty = await runChecks({ id: 42, images: false, fetchImpl: stubFetch(routes({ ...baseDetail, gallery: [] }, {}, [{ id: 5, user: 120 }])) });
    expect(fail(empty)).toEqual(['gallery-filled']);
    const thin = await runChecks({ id: 42, images: false, fetchImpl: stubFetch(routes(baseDetail, {}, [{ id: 5, user: 120 }])) });
    const filled = thin.results.find((r: { id: string }) => r.id === 'gallery-filled');
    expect(filled).toMatchObject({ ok: true });
    expect(filled.warnings[0]).toMatch(/в галерее 1 .* меньше 10/);
  });
});

describe('fetchTravelDetail: черновик читается сессией автора', () => {
  const url = `${ORIGIN}/api/travels/992/`;

  it('публичная деталь — без сессии', async () => {
    const authorSession = jest.fn();
    const detail = await fetchTravelDetail(stubFetch({ [url]: { json: { id: 992 } } }), ORIGIN, 992, authorSession);
    expect(detail).toEqual({ id: 992 });
    expect(authorSession).not.toHaveBeenCalled();
  });

  it('публичный 404 — GET той же детали сессией автора', async () => {
    const request = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: 992, publish: false }) }));
    const detail = await fetchTravelDetail(stubFetch({}), ORIGIN, 992, () => ({ request }));
    expect(detail).toEqual({ id: 992, publish: false });
    expect(request).toHaveBeenCalledWith(url, { method: 'GET' });
  });

  it('другая ошибка публичного чтения не уходит в сессию', async () => {
    const authorSession = jest.fn();
    await expect(fetchTravelDetail(stubFetch({ [url]: { status: 500 } }), ORIGIN, 992, authorSession)).rejects.toThrow('HTTP 500');
    expect(authorSession).not.toHaveBeenCalled();
  });

  it('сессия автора тоже не видит — ошибка с её статусом', async () => {
    await expect(fetchTravelDetail(stubFetch({}), ORIGIN, 992, () => ({ request: async () => ({ ok: false, status: 404 }) })))
      .rejects.toThrow('HTTP 404 (сессия автора)');
  });
});

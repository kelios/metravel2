/**
 * Threshold logic of scripts/seo-ctr-report.js (#3504). Pure functions only;
 * GSC rows are a fixture shaped like searchAnalytics output.
 */
const {
  slugOf,
  queryCoverage,
  selectCtrCandidates,
  mainQueryByPage,
  judgeAnswer,
  hasOwnAuthor,
} = require('../../scripts/seo-ctr-report.js');

const U = 'https://metravel.by/travels/';
const page = (slug: string, impressions: number, ctr: number, position: number) => ({
  keys: [U + slug],
  clicks: Math.round(impressions * ctr),
  impressions,
  ctr,
  position,
});

describe('selectCtrCandidates', () => {
  const rows = [
    page('ok', 1000, 0.01, 7),
    page('good-ctr', 1000, 0.025, 7),
    page('top3', 1000, 0.005, 2.5),
    page('deep', 1000, 0.005, 12),
    page('few', 100, 0.005, 7),
    page('edge-low', 900, 0.0199, 5),
    page('edge-high', 900, 0.01, 10),
    page('ctr-exact', 900, 0.02, 7),
    { keys: ['https://metravel.by/quests/1/2'], clicks: 0, impressions: 5000, ctr: 0, position: 7 },
  ];

  it('keeps pos 5-10, CTR < 2%, impressions >= threshold, travels only', () => {
    expect(selectCtrCandidates(rows).map((r: any) => r.slug)).toEqual(['ok', 'edge-low', 'edge-high']);
  });

  it('honours a custom impressions threshold', () => {
    expect(selectCtrCandidates(rows, { minImpressions: 50 }).map((r: any) => r.slug)).toContain('few');
  });
});

describe('mainQueryByPage', () => {
  it('picks the query with most impressions per page', () => {
    const m = mainQueryByPage([
      { keys: [U + 'a', 'малый'], impressions: 10, clicks: 1, position: 5 },
      { keys: [U + 'a', 'главный'], impressions: 200, clicks: 0, position: 6 },
    ]);
    expect(m.get(U + 'a').query).toBe('главный');
  });
});

describe('queryCoverage / judgeAnswer', () => {
  it('matches inflected forms and ignores stop words', () => {
    expect(queryCoverage('горы в польше', 'Горы Польши: 19 маршрутов').answers).toBe(true);
  });

  it('requires a number to match exactly', () => {
    expect(queryCoverage('маршрут 2011', 'Маршрут 2012').ratio).toBeLessThan(1);
  });

  it('flags a lead that does not mention the query', () => {
    const v = judgeAnswer('мир несвиж расстояние', 'От Несвижа до Мира около 30 км, расстояние 30 минут', '<p>Давнее путешествие (2011 год)</p>');
    expect(v.metaAnswers).toBe(true);
    expect(v.leadAnswers).toBe(false);
    expect(v.needsFix).toBe(true);
  });

  it('passes when both meta and lead answer', () => {
    const t = 'Мир и Несвиж: расстояние около 30 км';
    expect(judgeAnswer('мир несвиж расстояние', t, `<p>${t}</p>`).needsFix).toBe(false);
  });
});

describe('slugOf', () => {
  it('extracts slug and rejects non-travel URLs', () => {
    expect(slugOf(U + 'abc?x=1')).toBe('abc');
    expect(slugOf('https://metravel.by/quests/1/2')).toBeNull();
  });
});

describe('hasOwnAuthor', () => {
  // API `userIds` is a comma-separated string: a substring check took 12 for 1.
  it.each([
    ['1', true],
    ['1,12', true],
    ['12', false],
    ['10,21', false],
    [null, true],
  ])('userIds %p → own author %p', (userIds, expected) => {
    expect(hasOwnAuthor(userIds)).toBe(expected);
  });
});

describe('ежемесячный отбор #4363', () => {
  const { selectMonthly, finalPeriod, monthlyRow } = require('../../scripts/seo-ctr-report');
  const days = Array.from({ length: 28 }, (_, i) => ({ keys: ['2026-02-' + String(i + 1).padStart(2, '0')] }));
  it('проверяет все календарные дни, включая последний', () => {
    expect(finalPeriod([...days].reverse())).toEqual({ startDate: '2026-02-01', endDate: '2026-02-28' });
    expect(() => finalPeriod(days.slice(1))).toThrow(/28/);
    expect(() => finalPeriod([...days.slice(1), days[1]])).toThrow(/28/);
    expect(() => finalPeriod([...days.slice(1), { keys: ['2026-03-02'] }])).toThrow(/28/);
  });
  it('применяет границы только к кандидатам и вычитает саму страницу', () => {
    const rows = [
      page('a', 150, 0, 4), page('b', 10, 0.1, 3.9), page('c', 90, 0, 4.4),
      page('d', 150, 0, 10), page('e', 100, 0.02, 10.1), page('f', 149, 0, 10.2),
      page('alone', 999, 0, 6), page('outside', 800, 0, 3.45),
    ];
    expect(selectMonthly(rows)).toMatchObject([
      { slug: 'a', expectedCtr: 0.01, peerImpressions: 100 },
      { slug: 'd', expectedCtr: 2 / 249, peerImpressions: 249 },
    ]);
  });
  it('не включает равные CTR, чужие хосты, границу 149 и оба адреса #4226', () => {
    const equal = page('same', 300, 0.01, 7);
    expect(selectMonthly([equal, page('other', 200, 0.01, 7)])).toEqual([]);
    expect(selectMonthly([
      page('ozero-glubokoe-samoe-prozrachnoe-ozero-v-belarusi', 300, 0, 7),
      page('ozero-glubokoe-odno-iz-samykh-prozrachnykh-ozer-v-belarusi', 300, 0, 7),
      page('small', 149, 0, 7), { ...page('guest', 300, 0, 7), keys: ['https://other.by/travels/guest'] },
      page('peer', 200, 0.1, 7),
    ])).toEqual([]);
  });
  it('исключает прежний адрес Сандомира #3521 из кандидатов, сохраняя его показы в сравнении', () => {
    const rows = [page('sandomerzh', 150, 0, 5), page('route', 200, 0, 5), page('peer', 200, 0.05, 5)];
    expect(selectMonthly(rows)).toMatchObject([{ slug: 'route', peerImpressions: 350, expectedCtr: 10 / 350 }]);
  });
  it('требует автора даже без запроса, сохраняет отвечающий лид и помечает офлайн', async () => {
    const row = { slug: 'route', mainQuery: null };
    for (const userIds of [null, '', '11,2']) {
      expect(await monthlyRow(row, false, async () => ({ userIds }))).toBeNull();
    }
    expect(await monthlyRow(row, true, jest.fn())).toMatchObject({ authorVerified: false });
    expect(await monthlyRow({ ...row, mainQuery: 'озеро' }, false, async () => ({
      userIds: [1], description: 'озеро', meta_description: 'озеро',
    }))).toMatchObject({ authorVerified: true, needsFix: false });
  });
});

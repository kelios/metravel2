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

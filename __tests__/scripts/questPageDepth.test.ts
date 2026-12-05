const { scoreQuestPageLevel, templateSkeleton, textShingles, QUEST_PAGE_SHINGLE_SIZE } = require('@/scripts/lib/questPageDepth');

// The former string implementation (#1930): the hashed one must give the same verdicts.
function referenceRatios(texts: string[]) {
  const shingleSets = texts.map((text) => {
    const tokens = templateSkeleton(text);
    const set = new Set<string>();
    for (let index = 0; index + QUEST_PAGE_SHINGLE_SIZE <= tokens.length; index += 1) {
      set.add(tokens.slice(index, index + QUEST_PAGE_SHINGLE_SIZE).join(' '));
    }
    return set;
  });
  const uses = new Map<string, number>();
  shingleSets.forEach((set) => set.forEach((shingle) => uses.set(shingle, (uses.get(shingle) || 0) + 1)));
  return shingleSets.map((set) => {
    if (texts.length < 2 || set.size === 0) return null;
    let distinct = 0;
    set.forEach((shingle) => { if (uses.get(shingle) === 1) distinct += 1; });
    return distinct / set.size;
  });
}

const words = 'маршрут начинается у старой ратуши идёт вдоль реки через парк к мосту где стоит часовня и дальше по набережной '
  + 'к рынку от рынка тропа поднимается на холм откуда видно весь город вечером здесь тихо и можно отдохнуть на скамейке';

function cohort(size: number) {
  // A shared template plus a page's own wording, as on real quest pages.
  const template = `Квест проходит пешком. ${words} Возьмите воду и удобную обувь.`;
  const vocabulary = words.split(' ');
  return Array.from({ length: size }, (_, page) => {
    const own = Array.from({ length: 120 }, (_, index) => vocabulary[(index * (page + 3) + page * 7) % vocabulary.length]).join(' ');
    return { path: `/quests/7/q-${page}`, kind: 'quest-detail', text: page % 5 === 0 ? template : `${template} ${own} шаг ${page}` };
  });
}

describe('quest page depth scoring', () => {
  it('keeps the string-shingle verdicts while counting hashed shingles off the V8 heap', () => {
    const pages = cohort(40);
    const expected = referenceRatios(pages.map((page) => page.text));
    const scores = scoreQuestPageLevel(pages, { minWords: 10 });
    expect(scores.map((score: { ratio: number | null }) => score.ratio)).toEqual(expected);
    expect(scores.some((score: { issues: string[] }) => score.issues.length > 0)).toBe(true);
    expect(scores.some((score: { issues: string[] }) => score.issues.length === 0)).toBe(true);
  });

  it('stores a page\'s shingles as a sorted set of hashes without repeats', () => {
    const tokens = templateSkeleton(`${words} ${words}`);
    const shingles = textShingles(tokens);
    expect(shingles).toBeInstanceOf(Float64Array);
    expect(shingles.length).toBe(new Set(Array.from({ length: tokens.length - QUEST_PAGE_SHINGLE_SIZE + 1 },
      (_, index) => tokens.slice(index, index + QUEST_PAGE_SHINGLE_SIZE).join(' '))).size);
    for (let index = 1; index < shingles.length; index += 1) expect(shingles[index]).toBeGreaterThan(shingles[index - 1]);
    expect(textShingles(tokens.slice(0, QUEST_PAGE_SHINGLE_SIZE - 1)).length).toBe(0);
  });

  it('gives no ratio to a level of one page', () => {
    expect(scoreQuestPageLevel(cohort(1))[0].ratio).toBeNull();
  });
});

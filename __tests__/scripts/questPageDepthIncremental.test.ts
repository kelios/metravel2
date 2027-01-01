const { measureQuestPage, scoreMeasuredQuestPages } = require('@/scripts/lib/questPageDepth');
const { scoreQuestPageDelta } = require('@/scripts/lib/questPageDepthIncremental');

const features = (path: string, text: string) => measureQuestPage({ path, kind: 'quest-detail', text });
const shared = 'an old quiet street leads to a stone gate near the river';
const unique = 'a forest trail follows bright leaves beside an open meadow';

it('updates other pages when a changed hash crosses uniqueness', () => {
  const first = [features('/a', shared), features('/b', unique), features('/c', 'a completely different path through the village')];
  const baseline = scoreQuestPageDelta(first);
  const next = [first[0], features('/b', shared), first[2]];
  const delta = scoreQuestPageDelta(next, baseline);
  expect(delta.incremental).toBe(true);
  expect(delta.scores).toEqual(scoreMeasuredQuestPages(next));
  expect(delta.scores[0].ratio).toBe(0);
  expect(delta.recomputed).toBe(2);
  expect(delta.scores[2]).toBe(baseline.scores[2]);
});

it('handles withdrawal, insertion, reorder and the single-page cohort rule', () => {
  const a = features('/a', shared), b = features('/b', unique), c = features('/c', shared);
  let previous = scoreQuestPageDelta([a, b]);
  for (const next of [[b], [b, c], [c, a, b], [a, b, c], [], [a]]) {
    previous = scoreQuestPageDelta(next, previous);
    expect(previous.scores).toEqual(scoreMeasuredQuestPages(next));
  }
});

it('uses full scoring if threshold configuration or cache shape changes', () => {
  const pages = [features('/a', shared), features('/b', unique)];
  const previous = scoreQuestPageDelta(pages);
  const options = { minWords: 2, minDistinctRatio: .1 };
  const changed = scoreQuestPageDelta(pages, previous, options);
  expect(changed.incremental).toBe(false);
  expect(changed.scores).toEqual(scoreMeasuredQuestPages(pages, options));
  expect(scoreQuestPageDelta(pages, { ...previous, index: {} }).incremental).toBe(false);
});

it('reads each spooled shingle set once when comparing identical features', () => {
  const baseline = [features('/a', shared), features('/b', unique)];
  const previous = scoreQuestPageDelta(baseline);
  let reads = 0;
  const next = baseline.map((page) => ({
    ...page,
    get shingles() { reads += 1; return page.shingles; },
  }));
  const result = scoreQuestPageDelta(next, previous);
  expect(result.scores).toEqual(scoreMeasuredQuestPages(baseline));
  expect(result.recomputed).toBe(0);
  expect(reads).toBe(next.length);
});

import { projectQuestDiscoveryRow, validateQuestDiscovery } from '@/utils/questDiscovery';
import { questPrivateSnapshot } from '../fixtures/questPublicProjection';

it('whitelists public catalogue metadata while dropping private fields and neutralizing personal state', () => {
  const raw = { ...questPrivateSnapshot().catalog[0], task: 'secret', answer_pattern: 'secret',
    is_completed_by_me: true, user_rating: 5, first_completer: { name: 'Private visitor' }, completions_count: 12 };
  const result = projectQuestDiscoveryRow(raw)!;
  expect(result.completions_count).toBe(12);
  expect(result.is_completed_by_me).toBe(false);
  expect(result.user_rating).toBeNull();
  expect(result.first_completer).toBeNull();
  expect(result.personal_status_unavailable).toBe(true);
  expect(JSON.stringify(result)).not.toMatch(/secret|Private visitor/);
});

// Quest.tags defaults to a list on the backend; quest 96 on prod still carries one,
// and one rejected row failed the whole publication refresh.
it('accepts the model-default list of tag slugs as a boolean map', () => {
  const quest = questPrivateSnapshot().catalog[0];
  expect(projectQuestDiscoveryRow({ ...quest, tags: ['kids', 'age-8-10'] })?.tags).toEqual({ kids: true, 'age-8-10': true });
  expect(projectQuestDiscoveryRow({ ...quest, tags: { kids: true, bike: false } })?.tags).toEqual({ kids: true, bike: false });
  expect(projectQuestDiscoveryRow({ ...quest, tags: ['kids', 5] })).toBeNull();
  expect(projectQuestDiscoveryRow({ ...quest, tags: ['Bad Tag'] })).toBeNull();
});

// #3327: подбор статьи несёт число квестов всего города (бэк #3282).
it('keeps city_quest_count of the travel selection and rejects a broken one', () => {
  const quest = questPrivateSnapshot().catalog[0];
  expect(projectQuestDiscoveryRow({ ...quest, city_quest_count: 8 })?.city_quest_count).toBe(8);
  expect(projectQuestDiscoveryRow(quest)).not.toHaveProperty('city_quest_count');
  expect(projectQuestDiscoveryRow({ ...quest, city_quest_count: -1 })).toBeNull();
  expect(projectQuestDiscoveryRow({ ...quest, city_quest_count: 2.5 })).toBeNull();
});

it('rejects broken identities, invalid media and the wrong selected discovery view', () => {
  const quest = questPrivateSnapshot().catalog[0];
  expect(projectQuestDiscoveryRow({ ...quest, city_id: '../other' })).toBeNull();
  expect(projectQuestDiscoveryRow({ ...quest, cover_url: 'javascript:bad()' })).toBeNull();
  const raw = { schema_version: 2, state: 'available', locale: 'ru', view: 'home', quests: [quest],
    publication_id: 'a'.repeat(64), corpus_revision: 'b'.repeat(64), source_revision: 'c'.repeat(64), content_revision: 'd'.repeat(64) };
  expect(validateQuestDiscovery(raw, 'home')?.quests).toHaveLength(1);
  expect(validateQuestDiscovery(raw, 'catalog')).toBeNull();
  expect(validateQuestDiscovery({ ...raw, quests: Array.from({ length: 9 }, (_, index) => ({ ...quest, id: index + 1, quest_id: `quest-${index}` })) }, 'home')).toBeNull();
});

it.each(['publication_id', 'corpus_revision', 'source_revision', 'content_revision'])(
  'rejects an array coerced into the %s revision field', (field) => {
    const raw = { schema_version: 2, state: 'available', locale: 'ru', view: 'home', quests: [],
      publication_id: 'a'.repeat(64), corpus_revision: 'b'.repeat(64), source_revision: 'c'.repeat(64), content_revision: 'd'.repeat(64) };
    expect(validateQuestDiscovery({ ...raw, [field]: ['e'.repeat(64)] }, 'home')).toBeNull();
  },
);

it('requires the directory arrays in a catalogue response rather than silently dropping its href graph', () => {
  const raw = { schema_version: 2, state: 'available', locale: 'ru', view: 'catalog', quests: [],
    publication_id: 'a'.repeat(64), corpus_revision: 'b'.repeat(64), source_revision: 'c'.repeat(64), content_revision: 'd'.repeat(64) };
  expect(validateQuestDiscovery(raw, 'catalog')).toBeNull();
  expect(validateQuestDiscovery({ ...raw, cities: [], countries: [] }, 'catalog')).not.toBeNull();
});

// #3360: языковой хаб `/{locale}/quests` получает своих участников на своём языке.
describe('language hub discovery (#3360)', () => {
  const quest = questPrivateSnapshot().catalog[0];
  const hubRow = { ...quest, title: 'Kraków Quest', content_locale: 'en', served_locales: ['ru', 'be', 'uk', 'pl', 'en'] };
  const raw = { schema_version: 2, state: 'available', locale: 'en', view: 'catalog', quests: [hubRow], cities: [], countries: [],
    publication_id: 'a'.repeat(64), corpus_revision: 'b'.repeat(64), source_revision: 'c'.repeat(64), content_revision: 'd'.repeat(64) };

  it('accepts the hub catalogue and keeps the row language and served locales', () => {
    const result = validateQuestDiscovery(raw, 'catalog', 'en')!;
    expect(result.locale).toBe('en');
    expect(result.quests[0]).toMatchObject({ title: 'Kraków Quest', content_locale: 'en', served_locales: ['ru', 'be', 'uk', 'pl', 'en'] });
  });

  it('rejects a row the hub does not serve, a foreign-language row and an envelope of another language', () => {
    expect(validateQuestDiscovery({ ...raw, quests: [{ ...hubRow, served_locales: ['ru'] }] }, 'catalog', 'en')).toBeNull();
    expect(validateQuestDiscovery({ ...raw, quests: [{ ...hubRow, content_locale: 'ru' }] }, 'catalog', 'en')).toBeNull();
    expect(validateQuestDiscovery(raw, 'catalog', 'pl')).toBeNull();
    expect(validateQuestDiscovery(raw, 'catalog')).toBeNull();
  });

  it('has no home or scenario views outside Russian', () => {
    expect(validateQuestDiscovery({ ...raw, view: 'home' }, 'home', 'en')).toBeNull();
    expect(validateQuestDiscovery({ ...raw, view: 'scenario' }, 'scenario', 'en')).toBeNull();
  });

  it('leaves the Russian row shape unchanged for the published RU catalogue', () => {
    const ru = validateQuestDiscovery({ ...raw, locale: 'ru', quests: [quest] }, 'catalog')!;
    expect(ru.quests[0].content_locale).toBe('ru');
    expect(ru.quests[0]).not.toHaveProperty('served_locales');
  });
});

// #5294: the number of published quests is not limited; the page used to answer 503 on the 501st.
it('accepts a catalogue, cities and countries past the former limit of 500', () => {
  const quest = questPrivateSnapshot().catalog[0];
  const link = (_: unknown, index: number) => ({ title: `Город ${index}`, path: `/quests/city-${index}` });
  const raw = { schema_version: 2, state: 'available', locale: 'ru', view: 'catalog',
    quests: Array.from({ length: 1200 }, (_, index) => ({ ...quest, id: index + 1, quest_id: `quest-${index}` })),
    cities: Array.from({ length: 700 }, link), countries: Array.from({ length: 501 }, link),
    publication_id: 'a'.repeat(64), corpus_revision: 'b'.repeat(64), source_revision: 'c'.repeat(64), content_revision: 'd'.repeat(64) };
  const result = validateQuestDiscovery(raw, 'catalog');
  expect(result?.quests).toHaveLength(1200);
  expect(result?.cities).toHaveLength(700);
  expect(result?.countries).toHaveLength(501);
  // Every row is still checked, whatever its position.
  expect(validateQuestDiscovery({ ...raw, quests: [...raw.quests, { ...quest, id: 0 }] }, 'catalog')).toBeNull();
});

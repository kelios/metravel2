import type React from 'react';
import { questPrivateSnapshot, questPublicApiResponse } from '../../fixtures/questPublicProjection';

const snapshot = questPrivateSnapshot();
const sendAnalyticsEvent = jest.fn();

let createElement: typeof import('react').createElement;
let act: typeof import('react').act;
let renderToString: typeof import('react-dom/server').renderToString;
let hydrateRoot: typeof import('react-dom/client').hydrateRoot;
let createRoot: typeof import('react-dom/client').createRoot;
let Screen: React.ComponentType<{ children: (projection: { locale: string; release_id: string } | null) => React.ReactNode }>;
let payload: Record<string, unknown>;
let pages: Array<Record<string, unknown> & Parameters<typeof questPublicApiResponse>[0][number]>;

beforeAll(() => {
  jest.resetModules();
  jest.doMock('react-native', () => jest.requireActual('react-native-web'));
  jest.doMock('expo-router', () => ({ useIsFocused: () => true, useLoaderData: () => payload,
    Link: ({ href, children }: { href: string; children: React.ReactNode }) => require('react').createElement('a', { href }, children) }));
  jest.doMock('@expo/vector-icons/Feather', () => () => null);
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => ({}) }));
  jest.doMock('@/utils/analytics', () => ({ sendAnalyticsEvent }));
  jest.doMock('@/components/ui/LinkPressable', () => ({ href, onPress, children }: {
    href: string; onPress: () => void; children: React.ReactNode
  }) => createElement('a', { href, onClick: (event: React.MouseEvent) => { event.preventDefault(); onPress(); } }, children));
  jest.doMock('@/components/seo/LazyInstantSEO', () => () => null);
  jest.doMock('@/components/quests/QuestVersionLinks', () => () => null);
  jest.doMock('@/components/ui/ImageCardMedia', () => ({ src, alt }: { src: string; alt: string }) => require('react').createElement('img', { src, alt }));
  ;({ createElement, act } = require('react'));
  ;({ renderToString } = require('react-dom/server.node'));
  ;({ hydrateRoot, createRoot } = require('react-dom/client'));
  Screen = require('@/components/quests/runtime/QuestPublicLoaderScreen.web').default;
  const { buildQuestWebProjection } = require('@/scripts/lib/questWebProjection');
  const { loadSsgCatalogs } = require('@/i18n/babel-inline-plugin');
  pages = buildQuestWebProjection(snapshot, loadSsgCatalogs(require('node:path').resolve(__dirname, '../../..')).catalogs).pages;
});

const appScreen = (projection: { locale: string; release_id: string } | null) =>
  createElement('p', { 'data-testid': 'legacy' }, projection ? `Legacy ${projection.locale} ${projection.release_id}` : 'Legacy');

function detailPayload() {
  payload = questPublicApiResponse(pages, snapshot, 'pl');
  return pages.find((entry) => entry.kind === 'detail' && entry.locale === 'pl')!;
}

it.each([390, 768, 1440])('serves the public body as server HTML and hands off to the app screen after hydration at %spx', async (width) => {
  const page = detailPayload();
  const original = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
  const tree = createElement(Screen, null, appScreen);
  const container = document.createElement('div');
  container.innerHTML = renderToString(tree);
  document.body.appendChild(container);
  const publicBody = container.querySelector('main[data-quest-public-page]');
  expect(container.querySelectorAll('h1')).toHaveLength(1);
  expect(publicBody?.getAttribute('lang')).toBe('pl');
  expect(publicBody?.textContent).toContain((page.page as { lead: string }).lead);
  expect(container.querySelector('[data-testid="legacy"]')).toBeNull();
  const errors: unknown[] = [];
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    await act(async () => { root = hydrateRoot(container, tree, { onRecoverableError: (error) => errors.push(error) }); });
    expect(errors).toEqual([]);
    // Visitors get the regular app screen, not the crawler document.
    expect(container.querySelector('main[data-quest-public-page]')).toBeNull();
    // The detail screen gets the loader projection as its publication proof.
    expect(container.querySelector('[data-testid="legacy"]')?.textContent).toBe(`Legacy pl ${'b'.repeat(64)}`);
  } finally {
    await act(async () => root?.unmount());
    container.remove();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: original });
  }
});

it('mounts the app screen directly on a client-side navigation, without a document frame', async () => {
  detailPayload();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  // Records keep every inserted node, including one replaced in a later commit.
  const records: MutationRecord[] = [];
  const observer = new MutationObserver((batch) => records.push(...batch));
  observer.observe(container, { childList: true, subtree: true });
  try {
    await act(async () => { root.render(createElement(Screen, null, appScreen)); });
    records.push(...observer.takeRecords());
    const inserted = records.flatMap((record) => [...record.addedNodes]).filter((node): node is Element => node instanceof Element);
    expect(inserted.length).toBeGreaterThan(0);
    expect(inserted.some((node) => node.matches('main[data-quest-public-page], img') || node.querySelector('main[data-quest-public-page], img'))).toBe(false);
    expect(container.querySelector('main[data-quest-public-page]')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    // The detail screen gets the loader projection as its publication proof.
    expect(container.querySelector('[data-testid="legacy"]')?.textContent).toBe(`Legacy pl ${'b'.repeat(64)}`);
  } finally {
    observer.disconnect();
    await act(async () => root.unmount());
    container.remove();
  }
});

// #3236: экран города после гидрации и на клиентском переходе ставит head
// опубликованной страницы, а не собирает свой поверх серверного `<title>`.
it('hands the published landing head to the app screen and none on a not-found answer', async () => {
  const city = pages.find((entry) => entry.kind === 'city')!;
  const meta = (city.page as { meta: { title: string; description: string } }).meta;
  const seen: unknown[] = [];
  const LoaderScreen = Screen as unknown as React.ComponentType<{
    children: (projection: unknown, state: { notFound: boolean; meta: unknown }) => React.ReactNode;
  }>;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    payload = { ...city, schema_version: 2, state: 'available', publication_id: 'b'.repeat(64), corpus_revision: 'c'.repeat(64),
      ru_source_path: city.canonical_path, versions: [] };
    await act(async () => { root.render(createElement(LoaderScreen, null, (_projection, state) => { seen.push(state); return null; })); });
    expect(seen.at(-1)).toEqual({ notFound: false, meta: { title: meta.title, description: meta.description, locale: 'ru' }, structuredData: null, nextSteps: [] });

    payload = { kind: 'not_found', path: '/quests/missing', httpStatus: 404 };
    await act(async () => { root.render(createElement(LoaderScreen, null, (_projection, state) => { seen.push(state); return null; })); });
    expect(seen.at(-1)).toEqual({ notFound: true, meta: null, structuredData: null, nextSteps: [] });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

// #3321: the server document and the hydrated app screen carry one and the same graph.
it('hands the app screen exactly the quest graph of the server document', async () => {
  detailPayload();
  const seen: Array<{ structuredData: unknown }> = [];
  const LoaderScreen = Screen as unknown as React.ComponentType<{
    children: (projection: unknown, state: { structuredData: unknown }) => React.ReactNode;
  }>;
  const tree = createElement(LoaderScreen, null, (_projection, state) => { seen.push(state); return null; });
  const container = document.createElement('div');
  container.innerHTML = renderToString(tree);
  const scripts = container.querySelectorAll('script[type="application/ld+json"]');
  expect(scripts).toHaveLength(1);
  const serverGraph = JSON.parse(scripts[0].textContent ?? '');
  expect(serverGraph['@graph'].map((node: { '@type': unknown }) => node['@type'])).toEqual([['TouristTrip', 'CreativeWork'], 'BreadcrumbList']);
  expect(serverGraph['@graph'][0]).toMatchObject({ timeRequired: 'PT90M', potentialAction: { '@type': 'TravelAction', distance: '1001 m' }, isAccessibleForFree: true });
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  try {
    await act(async () => { root.render(tree); });
    expect(JSON.parse(JSON.stringify(seen.at(-1)?.structuredData))).toEqual(serverGraph);
  } finally {
    await act(async () => root.unmount());
  }
});

it('keeps the published ordered intro anchors and reports only their categories after hydration', async () => {
  const IntroLinks = require('@/components/quests/QuestIntroLinks').default;
  const { parseQuestPublicRoute, validateQuestPublicProjection } = require('@/utils/questPublicPage');
  const raw = questPublicApiResponse(pages, snapshot, 'pl');
  const page = raw.page as import('@/utils/questPublicPage').QuestPublicPage;
  const group = page.sections.find(({ kind }) => kind === 'quest-links')!;
  const hub = group.items[0];
  const sections = [
    { ...group, items: [hub, { ...hub, title: 'Inny quest', path: '/pl/quests/7/other', lang: null }] },
    { ...group, kind: 'nearby-cities', heading: 'Miasta', items: [{ ...hub, title: 'Miasto', path: '/quests/nearby' }] },
    { ...group, kind: 'travels', items: [{ ...hub, path: '/travels/trip' }] },
  ];
  const route = parseQuestPublicRoute(raw.canonical_path);
  payload = validateQuestPublicProjection({ ...raw, page: { ...page, sections } }, route);
  const tree = createElement(Screen, null, () => createElement(IntroLinks));
  const container = document.body.appendChild(document.createElement('div'));
  container.innerHTML = renderToString(tree);
  const published = [...container.querySelectorAll('[data-quest-section="quest-links"] a, [data-quest-section="nearby-cities"] a')];
  expect(published).toHaveLength(3);
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    await act(async () => { root = hydrateRoot(container, tree); });
    const links = [...container.querySelectorAll<HTMLAnchorElement>('[data-testid="quest-intro-links"] a')];
    const destination = (node: Element) => [node.getAttribute('href'), node.textContent];
    expect(links.map(destination)).toEqual(published.map(destination));
    links.forEach((link) => link.click());
    expect(sendAnalyticsEvent.mock.calls).toEqual(['city-quests', 'city-quest', 'nearby-city-quest']
      .map((kind) => ['quest_next_step_click', { link_kind: kind }]));

    payload = validateQuestPublicProjection({ ...raw, page: { ...page, sections: [{ ...group, kind: undefined }] } }, route);
    await act(async () => { root?.render(createElement(Screen, null, () => createElement(IntroLinks))); });
    expect(container.querySelector('[data-testid="quest-intro-links"]')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
  } finally {
    await act(async () => root?.unmount());
    container.remove();
  }
});

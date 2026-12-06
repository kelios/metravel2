/** @jest-environment node */
import type { ApiQuestMeta } from '@/api/quests';
import type { QuestDiscovery } from '@/utils/questDiscovery';

let createElement: typeof import('react').createElement;
let renderToString: typeof import('react-dom/server').renderToString;

const testGlobal = globalThis as { window?: unknown };
const originalWindow = testGlobal.window;

beforeAll(() => {
    delete testGlobal.window;
    jest.resetModules();
    jest.doMock('react-native', () => jest.requireActual('react-native-web'));
    jest.doMock('expo-router', () => ({ useLocalSearchParams: () => ({}), useIsFocused: () => true }));
    jest.doMock('@/hooks/useResponsive', () => ({ useBreakpoints: () => ({ width: 0, isMobile: true }) }));
    jest.doMock('@/hooks/useQuestReturnVisit', () => ({ useQuestReturnVisit: () => {} }));
    jest.doMock('@/hooks/useQuestReviewPrompt', () => ({ useQuestReviewPrompt: () => ({ prompt: null }) }));
    jest.doMock('@/screens/tabs/QuestsContentPanel', () => () => null);
    jest.doMock('@/screens/tabs/QuestsCatalogDirectory', () => () => null);
    jest.doMock('@/components/seo/LazyInstantSEO', () => () => null);
    ;({ createElement } = require('react'));
    ;({ renderToString } = require('react-dom/server.node'));
});

afterAll(() => { testGlobal.window = originalWindow; });

function renderCatalog(locale: 'ru' | 'pl' | 'en', quests: ApiQuestMeta[]) {
    const { QueryClient, QueryClientProvider } = require('@tanstack/react-query');
    const { QuestDiscoveryContext } = require('@/components/quests/runtime/QuestDiscoveryContext');
    const QuestsScreen = require('@/screens/tabs/QuestsScreen').default;
    const snapshot = { view: 'catalog', state: 'available', locale, quests, countries: [], cities: [] } as QuestDiscovery;
    const client = new QueryClient();
    try {
        return renderToString(createElement(QueryClientProvider, { client },
            createElement(QuestDiscoveryContext.Provider, { value: snapshot },
                createElement(QuestsScreen, { localeHub: locale === 'ru' ? null : locale }),
            ),
        ));
    } finally {
        client.clear();
    }
}

it.each([
    ['pl', 'Polska'],
    ['en', 'Poland'],
    ['ru', 'Польша'],
] as const)('renders the published country label and count as read-only HTML on %s', async (locale, country) => {
    const { i18n } = require('@/i18n');
    await i18n.changeLanguage(locale);
    const quests = ['one', 'two'].map((quest_id, index) => ({
        id: index + 1, quest_id, title: quest_id, city_id: '1', city_name: 'Kraków', country_code: 'PL',
        content_locale: locale, served_locales: [locale],
    }) as ApiQuestMeta);

    const html = renderCatalog(locale, quests);
    expect(html).toContain('data-testid="quests-desktop-sidebar-slot"');
    expect(html).toMatch(new RegExp(`data-testid="quests-country-preview-PL"[^>]*>${country} 2<`));
    expect(html).not.toContain('quests-country-toggle-PL');
});

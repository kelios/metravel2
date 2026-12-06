import { i18n } from '@/i18n';
import { buildQuestCatalogHead } from '@/screens/tabs/questCatalogHead';
import type { QuestCatalogHeadInput } from '@/screens/tabs/useQuestCatalogHead';

const city: QuestCatalogHeadInput = {
    selectedCityId: '1', selectedCityName: 'Краков', searchPlaceName: null, themeLabel: null,
    countryName: null, nearbyCount: null, hasUserLoc: false, mapAreaActive: false, questsCount: 0,
};

afterEach(async () => i18n.changeLanguage('ru'));

it('keeps the city title without an active search', () => {
    expect(buildQuestCatalogHead(city).title).toBe('Квесты: Краков | MeTravel');
});

it.each([
    ['ru', 'квестов', 'квеста'],
    ['be', 'квэстаў', 'квэсты'],
    ['uk', 'квестів', 'квести'],
    ['pl', 'questów', 'questy'],
    ['en', 'quests', 'quests'],
])('uses the settled search count in %s, including zero', async (locale, zero, two) => {
    await i18n.changeLanguage(locale);
    const search = { ...city, searchPlaceName: 'Kraków' };
    expect(buildQuestCatalogHead(search).title).toContain(`Kraków — 0 ${zero}`);
    expect(buildQuestCatalogHead({ ...search, questsCount: 2 }).title).toContain(`Kraków — 2 ${two}`);
});

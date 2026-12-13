import { setResponseHeaders, type ImmutableRequest } from 'expo-server';
import { fetchPublicRouteJson, publicRouteError } from '@/utils/ssr/fetchPublicRouteJson';
import { memoizePublicRouteData } from '@/utils/ssr/publicRouteData';
import { validateQuestDiscovery, type QuestDiscoveryLocale, type QuestDiscoveryView } from '@/utils/questDiscovery';
import { compactQuestDiscovery, type CompactQuestDiscovery } from '@/utils/questDiscoveryWire';

/**
 * #3927: на главной квесты — один блок из многих, и без публикации страница обязана
 * открыться. `view: 'home'` включает серверную раскладку главной, поэтому вместо
 * `null` уходит пустая подборка: документ остаётся прежним, блок квестов без строк
 * не рисуется и читает каталог сам после гидратации. `state` — формат данных
 * маршрута, который проверяет его граница; о сбое говорят `degraded` и заголовки.
 */
const homeWithoutQuests = (locale: QuestDiscoveryLocale): CompactQuestDiscovery => ({ schema_version: 2, state: 'available', locale, view: 'home',
  publication_id: '', corpus_revision: '', source_revision: '', content_revision: '', rows: [], cities: [], countries: [],
  degraded: true });

/**
 * Loader data is serialized into the page HTML; rows travel in their compact form (#3234).
 * `locale` ≠ `ru` — the language hub `/{locale}/quests` (#3360): its members in its language.
 */
export async function loadQuestDiscovery(request: ImmutableRequest | undefined, view: QuestDiscoveryView,
  locale: QuestDiscoveryLocale = 'ru'): Promise<CompactQuestDiscovery | null> {
  if (!request || process.env.EXPO_PUBLIC_QUEST_WEB_RUNTIME_SSR !== 'true') return null;
  return memoizePublicRouteData(request, `quest-discovery:${locale}:${view}`, async () => {
    try {
      const raw = await fetchPublicRouteJson(request, `quests/web/discovery/?lang=${locale}&view=${view}`);
      const result = validateQuestDiscovery(raw, view, locale);
      if (!result) throw publicRouteError(503);
      return compactQuestDiscovery(result);
    } catch (error) {
      // Каталог, сценарий и языковые хабы — сами квесты: без публикации страницы нет.
      if (view !== 'home') throw error;
      // Урезанный документ никто не хранит: блок квестов возвращается следующим ответом.
      setResponseHeaders({ 'Cache-Control': 'no-store', 'X-Metravel-Quest-Discovery-State': 'degraded' });
      return homeWithoutQuests(locale);
    }
  });
}

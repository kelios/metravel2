// Движки каталога квестов за async-границей (s39-B): поиск (#3239) и порядок
// по месту посетителя (#3228). Оба работают только после гидратации, а в
// стартовом чанке каталога давали +7,8 КБ из бюджета `__shared:quests-catalog`.
// Сюда же вынесен замер поиска: он работает только после запроса посетителя.
// Единственный потребитель — `screens/tabs/useQuestCatalogEngines.ts`.

export { createQuestCatalogSearch } from '@/utils/questCatalogSearch';
export { scheduleQuestSearchAnalytics } from '@/utils/questCatalogSearchAnalytics';
export { orderQuestsByVisitor } from '@/utils/questVisitorOrder';

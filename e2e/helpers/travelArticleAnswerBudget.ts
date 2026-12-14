/**
 * Бюджет ответа статьи (#4221). Читатель из поиска приходит за коротким
 * ответом: на телефоне 390×664 верх сводки под заголовком
 * (`TravelArticleAnswer` в слоте `data-travel-first-screen="answer"`) стоит не
 * ниже `topMaxPx` от верха страницы. Над ответом — только h1 (до пяти строк),
 * строка меты и «Хочу поехать»; галерея, автор, промо и баннеры идут ниже.
 * Так на первом экране видны заголовок сводки и хотя бы её первая строка.
 *
 * Держит e2e `travel-detail-page.spec.ts`; порядок слотов — в
 * `components/travel/details/TravelDetailsCriticalShell.tsx` (`pageTitle`).
 */
export const TRAVEL_ARTICLE_ANSWER_BUDGET = {
  viewportWidthPx: 390,
  viewportHeightPx: 664,
  topMaxPx: 480,
} as const

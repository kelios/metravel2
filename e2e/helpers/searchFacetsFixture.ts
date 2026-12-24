const rows = (ids: string[], count: number) => ids.map(id => ({ id, name: id, count }));

/**
 * Поля, которые здоровый `/api/travels/facets/` отдаёт всегда и целиком. Без них
 * `/search` убирает свои группы фильтров после ответа, и колонка сдвигается: это
 * поведение неполного ответа, а не обычной загрузки (#4304).
 */
export const completeSearchFacets = (count: number) => ({
  content_locale: rows(['be', 'en', 'pl', 'ru', 'uk'], count),
  duration_range: rows(['2-3', '4-7', '8-plus', 'unknown'], count),
  has_verified_track: rows(['true', 'false', 'unknown'], count),
});

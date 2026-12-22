import { normalizeSiteSearchText } from './siteSearchQuestCity';

// Both stored and typed Polish diacritics (including ł which NFD does not
// decompose) and Cyrillic accents/case are handled consistently.
const normalize = (value: unknown) => normalizeSiteSearchText(value).replace(/ł/g, 'l');

export function filterSavedCollection<T extends { title?: string; country?: string; countryName?: string }>(items: T[], query: string): T[] {
  const tokens = normalize(query).split(' ').filter(Boolean);
  if (!tokens.length) return items;
  return items.filter(item => {
    const searchable = normalize([item.title, item.country, item.countryName].filter(Boolean).join(' '));
    return tokens.every(token => searchable.includes(token));
  });
}

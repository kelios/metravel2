import { expandCatalogSearchQuery, foldCatalogSearchText } from '@/utils/catalogSearchAliases';
import { buildWhereQueryParams } from '@/api/travelQueryShared';

describe('catalogSearchAliases', () => {
    it('folds Nieśwież and Nieswiez to the same key', () => {
        expect(foldCatalogSearchText('Nieśwież')).toBe('nieswiez');
        expect(foldCatalogSearchText('  NIESWIEZ  ')).toBe('nieswiez');
        expect(foldCatalogSearchText('Nieświez')).toBe('nieswiez');
    });

    it('sends the indexed Russian form for the confirmed Polish spellings', () => {
        expect(expandCatalogSearchQuery('Nieśwież')).toBe('Несвиж');
        expect(expandCatalogSearchQuery('Nieswiez')).toBe('Несвиж');
        expect(expandCatalogSearchQuery(' nieswież ')).toBe('Несвиж');
    });

    it('leaves controls, empty, and longer queries unchanged', () => {
        expect(expandCatalogSearchQuery('Nesvizh')).toBe('Nesvizh');
        expect(expandCatalogSearchQuery('Несвиж')).toBe('Несвиж');
        expect(expandCatalogSearchQuery('')).toBe('');
        expect(expandCatalogSearchQuery('Nieśwież zamek')).toBe('Nieśwież zamek');
        expect(expandCatalogSearchQuery('Мир')).toBe('Мир');
    });

    it('rewrites only the API query inside the list params', () => {
        const params = buildWhereQueryParams({
            page: 0,
            perPage: 5,
            query: 'Nieśwież',
            where: { publish: 1, moderation: 1 },
        });
        expect(new URLSearchParams(params).get('query')).toBe('Несвиж');

        const control = buildWhereQueryParams({
            query: 'Nesvizh',
            where: { publish: 1 },
        });
        expect(new URLSearchParams(control).get('query')).toBe('Nesvizh');

        const empty = buildWhereQueryParams({
            page: 0,
            perPage: 10,
            query: '',
            where: { publish: 1, moderation: 1 },
        });
        expect(empty).toContain('query=');
        expect(new URLSearchParams(empty).get('query')).toBe('');
    });
});

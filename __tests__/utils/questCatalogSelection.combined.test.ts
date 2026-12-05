// #3605: место и подборка в одном слоте выбора — `<место>&<подборка>`.
import {
    ALL_QUESTS_ID, KIDS_FILTER_ID, NEARBY_ID, applyQuestCatalogSelection, composeQuestCatalogSelection,
    isNarrowingStoredQuestCatalogSelection, parseQuestCatalogSelection, resolveStoredQuestCatalogSelection, toCountrySelectionId,
    toThemeSelectionId,
} from '@/utils/questCatalogSelection';
import { intersectQuestCatalogResults } from '@/screens/tabs/questCatalogResults';

const PL = toCountrySelectionId('PL');
const XMAS = toThemeSelectionId('christmas');

describe('слот выбора каталога из двух условий', () => {
    it.each([
        [null, ALL_QUESTS_ID, null],
        [ALL_QUESTS_ID, ALL_QUESTS_ID, null],
        ['7', '7', null],
        [PL, PL, null],
        [NEARBY_ID, NEARBY_ID, null],
        [KIDS_FILTER_ID, ALL_QUESTS_ID, KIDS_FILTER_ID],
        [`7&${KIDS_FILTER_ID}`, '7', KIDS_FILTER_ID],
        [`${PL}&${XMAS}`, PL, XMAS],
        [`7&8`, '7', null],
    ])('%s → место %s, подборка %s', (id, place, slice) => {
        expect(parseQuestCatalogSelection(id)).toEqual({ place, slice });
    });

    it('собирает пару и одиночные значения прежним видом', () => {
        expect(composeQuestCatalogSelection({ place: ALL_QUESTS_ID, slice: null })).toBe(ALL_QUESTS_ID);
        expect(composeQuestCatalogSelection({ place: ALL_QUESTS_ID, slice: KIDS_FILTER_ID })).toBe(KIDS_FILTER_ID);
        expect(composeQuestCatalogSelection({ place: '7', slice: null })).toBe('7');
        expect(composeQuestCatalogSelection({ place: '7', slice: KIDS_FILTER_ID })).toBe(`7&${KIDS_FILTER_ID}`);
    });

    it('место заменяет место, подборка — подборку, «Все» снимает всё', () => {
        expect(applyQuestCatalogSelection('7', KIDS_FILTER_ID)).toBe(`7&${KIDS_FILTER_ID}`);
        expect(applyQuestCatalogSelection(KIDS_FILTER_ID, '7')).toBe(`7&${KIDS_FILTER_ID}`);
        expect(applyQuestCatalogSelection(`7&${KIDS_FILTER_ID}`, '8')).toBe(`8&${KIDS_FILTER_ID}`);
        expect(applyQuestCatalogSelection(`7&${KIDS_FILTER_ID}`, XMAS)).toBe(`7&${XMAS}`);
        expect(applyQuestCatalogSelection(`7&${KIDS_FILTER_ID}`, ALL_QUESTS_ID)).toBe(ALL_QUESTS_ID);
        expect(applyQuestCatalogSelection('7', `${PL}&${XMAS}`)).toBe(`${PL}&${XMAS}`);
    });

    it('сохранённая пара с «Рядом» восстанавливается без геофильтра, подборка остаётся', () => {
        expect(resolveStoredQuestCatalogSelection(`${NEARBY_ID}&${KIDS_FILTER_ID}`)).toBe(KIDS_FILTER_ID);
        expect(resolveStoredQuestCatalogSelection(NEARBY_ID)).toBe(ALL_QUESTS_ID);
        expect(isNarrowingStoredQuestCatalogSelection(`7&${KIDS_FILTER_ID}`)).toBe(true);
    });
});

describe('выдача — пересечение места, подборки и поиска', () => {
    const q = (id: string) => ({ id });
    const all = [q('a'), q('b'), q('c'), q('d')];

    it('подборка сужает место, порядок задаёт место', () => {
        expect(intersectQuestCatalogResults({ placeQuests: [q('c'), q('a'), q('b')], sliceQuests: [q('a'), q('c')], searchQuests: null, wholeCatalog: false }))
            .toEqual([q('c'), q('a')]);
    });

    it('поиск по всему каталогу без условий отдаёт свою выдачу как есть', () => {
        expect(intersectQuestCatalogResults({ placeQuests: all, sliceQuests: null, searchQuests: [q('d'), q('b')], wholeCatalog: true }))
            .toEqual([q('d'), q('b')]);
    });

    it('поиск при условиях сужает их набор в порядке релевантности', () => {
        expect(intersectQuestCatalogResults({ placeQuests: all, sliceQuests: [q('b'), q('c')], searchQuests: [q('d'), q('c'), q('b')], wholeCatalog: true }))
            .toEqual([q('c'), q('b')]);
        expect(intersectQuestCatalogResults({ placeQuests: [q('a')], sliceQuests: null, searchQuests: [q('b')], wholeCatalog: false }))
            .toEqual([]);
    });
});

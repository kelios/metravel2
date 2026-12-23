/** #3606: выбор и поиск каталога из адреса и обратно в адрес. */
import { act, renderHook, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Platform } from 'react-native';
import { useQuestCatalogSelection } from '@/screens/tabs/useQuestCatalogSelection';
import { useQuestCatalogHandoff } from '@/screens/tabs/useQuestCatalogHandoff';
import { useQuestCatalogViewMode } from '@/screens/tabs/useQuestCatalogViewMode';
import { useQuestCatalogUrlSync } from '@/screens/tabs/useQuestCatalogUrlSync';
import { ALL_QUESTS_ID, KIDS_FILTER_ID, STORAGE_PENDING_CATALOG_SELECTION, STORAGE_SELECTED_CITY } from '@/utils/questCatalogSelection';
import { getLastWrittenQuestCatalogUrlKey, getQuestCatalogUrlKey, rememberWrittenQuestCatalogUrl } from '@/utils/questCatalogUrl';
import { writeQuestCatalogUrl } from '@/utils/questCatalogUrlWrite';
import * as chunkReload from '@/utils/chunkReload';

let mockParams: Record<string, string | string[] | undefined> = {};
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams }));

const oldPlatform = Platform.OS;
beforeEach(async () => {
    mockParams = {};
    await AsyncStorage.clear();
    jest.clearAllMocks();
    (Platform as { OS: string }).OS = 'web';
    window.history.replaceState({}, '', '/quests');
});
afterEach(() => {
    jest.restoreAllMocks();
    (Platform as { OS: string }).OS = oldPlatform;
});

it('ссылка с городом, подборкой и запросом важнее сохранённого выбора, первый web-кадр нейтрален', async () => {
    await AsyncStorage.setItem(STORAGE_SELECTED_CITY, 'minsk');
    mockParams = { city: 'krakow', slice: 'kids', q: 'замок' };
    const onUrlSearch = jest.fn();
    const renders: string[] = [];
    const { result } = await renderHook(() => {
        const selection = useQuestCatalogSelection(true, jest.fn(), null, onUrlSearch);
        renders.push(selection.selectedCityId ?? '');
        return selection;
    });
    expect(renders[0]).toBe(ALL_QUESTS_ID);
    await waitFor(() => expect(result.current.selectedCityId).toBe(`krakow&${KIDS_FILTER_ID}`));
    expect(onUrlSearch).toHaveBeenCalledWith('замок');
    expect(AsyncStorage.getItem).not.toHaveBeenCalledWith(STORAGE_SELECTED_CITY);
});

it('«Назад» на адрес, записанный самим каталогом, не сбрасывает состояние', async () => {
    const navigation = jest.fn();
    const onUrlSearch = jest.fn();
    const { result, rerender } = await renderHook(() => useQuestCatalogSelection(true, navigation, null, onUrlSearch));
    await act(async () => { await result.current.select(`__nearby__&${KIDS_FILTER_ID}`); });
    rememberWrittenQuestCatalogUrl({ slice: 'kids', q: 'замок' });
    writeQuestCatalogUrl({ slice: 'kids', q: 'замок' });
    mockParams = { slice: 'kids', q: 'замок' };
    await rerender({});
    expect(navigation).not.toHaveBeenCalled();
    expect(onUrlSearch).not.toHaveBeenCalled();
    expect(result.current.selectedCityId).toBe(`__nearby__&${KIDS_FILTER_ID}`);
});

it('новая ссылка внутри приложения применяется заново вместе с запросом', async () => {
    const navigation = jest.fn();
    const onUrlSearch = jest.fn();
    const { result, rerender } = await renderHook(() => useQuestCatalogSelection(true, navigation, null, onUrlSearch));
    mockParams = { country: 'pl', q: 'Краков' };
    await rerender({});
    await waitFor(() => expect(result.current.selectedCityId).toBe('__country__:PL'));
    expect(navigation).toHaveBeenCalledTimes(1);
    expect(onUrlSearch).toHaveBeenCalledWith('Краков');
});

it('native: после тёплой ссылки на тему передача из профиля и новый адрес снова применяются (ревью)', async () => {
    (Platform as { OS: string }).OS = 'android';
    let receive!: (event: { url: string }) => void;
    jest.spyOn(Linking, 'addEventListener').mockImplementation((_type, listener) => {
        receive = listener;
        return { remove: jest.fn() };
    });
    const { result, rerender } = await renderHook(({ focused }) => {
        const selection = useQuestCatalogSelection(focused, jest.fn());
        useQuestCatalogHandoff({ enabled: focused, onApply: selection.select, getGeneration: selection.getGeneration, canApply: selection.canApplyHandoff });
        return selection;
    }, { initialProps: { focused: true } });
    await act(async () => { receive({ url: 'metravel://quests?theme=detective' }); });
    mockParams = { theme: 'detective' };
    await rerender({ focused: true });
    expect(result.current.selectedCityId).toBe('__theme__:detective');
    await act(async () => { await result.current.select(ALL_QUESTS_ID); });
    await rerender({ focused: false });
    await AsyncStorage.setItem(STORAGE_PENDING_CATALOG_SELECTION, '__completed__');
    await rerender({ focused: true });
    await waitFor(() => expect(result.current.selectedCityId).toBe('__completed__'));
    mockParams = { city: 'krakow' };
    await rerender({ focused: true });
    await waitFor(() => expect(result.current.selectedCityId).toBe('krakow'));
});

it('native: тёплая ссылка с городом, темой и запросом применяет все условия и не блокирует передачу (ревью)', async () => {
    (Platform as { OS: string }).OS = 'android';
    let receive!: (event: { url: string }) => void;
    jest.spyOn(Linking, 'addEventListener').mockImplementation((_type, listener) => {
        receive = listener;
        return { remove: jest.fn() };
    });
    const onUrlSearch = jest.fn();
    const { result, rerender } = await renderHook(({ focused }) => {
        const selection = useQuestCatalogSelection(focused, jest.fn(), null, onUrlSearch);
        useQuestCatalogHandoff({ enabled: focused, onApply: selection.select, getGeneration: selection.getGeneration, canApply: selection.canApplyHandoff });
        return selection;
    }, { initialProps: { focused: true } });
    await act(async () => { receive({ url: 'https://metravel.by/quests?city=krakow&theme=detective&q=замок' }); });
    mockParams = { city: 'krakow', theme: 'detective', q: 'замок' };
    await rerender({ focused: true });
    expect(result.current.selectedCityId).toBe('krakow&__theme__:detective');
    expect(onUrlSearch).toHaveBeenCalledWith('замок');
    await rerender({ focused: false });
    await AsyncStorage.setItem(STORAGE_PENDING_CATALOG_SELECTION, '__completed__');
    await rerender({ focused: true });
    await waitFor(() => expect(result.current.selectedCityId).toBe('__completed__'));
});

it('повторная передача на тот же /quests?view=map снова открывает карту (ревью #3653)', async () => {
    mockParams = { view: 'map' };
    const { result } = await renderHook(() => useQuestCatalogViewMode(true, jest.fn()));
    await waitFor(() => expect(result.current.viewMode).toBe('map'));
    await act(async () => { result.current.setViewMode('list'); });
    expect(result.current.viewMode).toBe('list');
    await act(async () => { result.current.applyUrlView(); });
    expect(result.current.viewMode).toBe('map');
});

describe('запись адреса', () => {
    const renderSync = (initial: Parameters<typeof useQuestCatalogUrlSync>[0]) =>
        renderHook((props: Parameters<typeof useQuestCatalogUrlSync>[0]) => useQuestCatalogUrlSync(props), { initialProps: initial });
    const base = { enabled: true, isFocused: true, selectionRestored: true, selectionId: ALL_QUESTS_ID, search: '', viewMode: 'list' as const };
    const pause = () => act(async () => { await new Promise((done) => setTimeout(done, 350)); });
    const currentUrl = () => `${window.location.pathname}${window.location.search}`;

    it('пишет условия после паузы и стирает снятые', async () => {
        const { rerender } = await renderSync({ ...base, selectionId: `krakow&${KIDS_FILTER_ID}`, search: 'з' });
        await rerender({ ...base, selectionId: `krakow&${KIDS_FILTER_ID}`, search: 'замок' });
        expect(currentUrl()).toBe('/quests');
        await pause();
        expect(decodeURIComponent(currentUrl())).toBe('/quests?q=замок&city=krakow&slice=kids');
        // «Назад» на этот адрес каталог узнаёт по ключу записанных условий.
        expect(getLastWrittenQuestCatalogUrlKey()).toBe(getQuestCatalogUrlKey({ q: 'замок', city: 'krakow', slice: 'kids' }));
        await rerender({ ...base, selectionId: 'krakow' });
        await pause();
        expect(currentUrl()).toBe('/quests?city=krakow');
    });

    it('не трогает адрес до восстановления выбора, на странице города и вне фокуса', async () => {
        window.history.replaceState({}, '', '/quests?city=krakow');
        for (const props of [
            { ...base, selectionRestored: false },
            { ...base, enabled: false },
            { ...base, isFocused: false },
        ]) {
            await renderSync(props);
            await pause();
            expect(currentUrl()).toBe('/quests?city=krakow');
        }
    });

    it('чанк записи, ответивший после ухода с экрана, адрес не пишет', async () => {
        let release!: () => void;
        const gate = new Promise<void>((done) => { release = done; });
        const load = jest.spyOn(chunkReload, 'importWithRetry')
            .mockImplementation(((factory: () => Promise<unknown>) => gate.then(factory)) as typeof chunkReload.importWithRetry);
        const { rerender } = await renderSync({ ...base, selectionId: KIDS_FILTER_ID });
        await pause();
        expect(load).toHaveBeenCalledTimes(1);
        await rerender({ ...base, selectionId: KIDS_FILTER_ID, isFocused: false });
        await act(async () => { release(); await gate; await Promise.resolve(); });
        expect(currentUrl()).toBe('/quests');
        expect(getLastWrittenQuestCatalogUrlKey()).not.toBe(getQuestCatalogUrlKey({ slice: 'kids' }));
    });

    it('натив адрес не пишет', async () => {
        (Platform as { OS: string }).OS = 'ios';
        await renderSync({ ...base, selectionId: 'krakow' });
        await pause();
        expect(currentUrl()).toBe('/quests');
    });
});

it('applies independent public dog and walk facets on entry and clears them for a new address', async () => {
    mockParams = { country: 'PL', dog: '1', walk: '90' };
    const onFacets = jest.fn();
    const { rerender } = await renderHook(() => useQuestCatalogSelection(true, jest.fn(), null, undefined, onFacets));
    await waitFor(() => expect(onFacets).toHaveBeenLastCalledWith({ dog: true, walkMinutes: 90 }));
    mockParams = { country: 'BY' };
    await rerender({});
    await waitFor(() => expect(onFacets).toHaveBeenLastCalledWith({ dog: false, walkMinutes: null }));
});

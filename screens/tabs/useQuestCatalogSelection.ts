import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { EMPTY_QUEST_CATALOG_FACETS, resolveQuestCatalogFacets, type QuestCatalogFacets } from '@/utils/questCatalogFacets';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Platform } from 'react-native';
import {
    ALL_QUESTS_ID, QUEST_CATALOG_URL_PARAMS, STORAGE_SELECTED_CITY,
    getQuestCatalogParamsFromNavigationUrl, resolveStoredQuestCatalogSelection,
} from '@/utils/questCatalogSelection';
import {
    getLastWrittenQuestCatalogUrlKey, getQuestCatalogUrlKey, resolveQuestCatalogUrlSelection,
} from '@/utils/questCatalogUrl';

/**
 * A catalog slice owned by the route itself (#2654): `/quests/<city>` is the
 * catalog with its city fixed by the URL. `selectionId` is `null` until the
 * city resolves; leaving the slice is navigation, never an in-place filter.
 */
export type QuestCatalogRouteSelection = {
    selectionId: string | null;
    onLeave: (selectionId: string) => void;
};

/**
 * One selection owner for URL entry, saved restore, manual controls and profile handoff.
 * #3606: the URL carries place, slice and search; `onUrlSearch` receives the search part
 * whenever a URL selection is applied.
 */
export function useQuestCatalogSelection(
    isFocused: boolean,
    onNavigation: () => void,
    route: QuestCatalogRouteSelection | null = null,
    onUrlSearch?: (search: string) => void,
    onUrlFacets?: (facets: QuestCatalogFacets) => void,
) {
    const routeMode = route !== null;
    const routeRef = useRef(route);
    routeRef.current = route;
    const params = useLocalSearchParams<Record<string, string | string[] | undefined>>();
    const urlParams = Object.fromEntries(QUEST_CATALOG_URL_PARAMS.map((key) => [key, params[key]]));
    const queryKey = getQuestCatalogUrlKey(urlParams);
    const urlParamsRef = useRef(urlParams);
    urlParamsRef.current = urlParams;
    const initialUrl = useRef(resolveQuestCatalogUrlSelection(urlParams));
    const initial = useRef(initialUrl.current?.selectionId ?? null);
    // The static web catalog has no query selection. Commit URL intent in the
    // first effect before storage, keeping the hydration render identical.
    const [selectedCityId, setSelectedCityId] = useState<string | null>(
        Platform.OS === 'web' ? ALL_QUESTS_ID : initial.current ?? ALL_QUESTS_ID,
    );
    const [selectionRestored, setSelectionRestored] = useState(Platform.OS !== 'web' && initial.current !== null);
    const generation = useRef(0);
    const lastQuery = useRef(queryKey);
    const wasFocused = useRef(isFocused);
    const hasFocused = useRef(isFocused);
    const blockHandoff = useRef(initial.current !== null);
    const pendingLinkQuery = useRef<string | null>(null);
    const explicitNextFocus = useRef(false);
    const navigationCallback = useRef(onNavigation);
    navigationCallback.current = onNavigation;
    const urlSearchCallback = useRef(onUrlSearch);
    urlSearchCallback.current = onUrlSearch;
    const facetsCallback = useRef(onUrlFacets);
    facetsCallback.current = onUrlFacets;

    const select = useCallback(async (id: string, persistedId = id) => {
        const routeSelection = routeRef.current;
        if (routeSelection) {
            // The URL owns this slice: nothing is persisted, and any other
            // slice belongs to its own page.
            if (id !== routeSelection.selectionId) routeSelection.onLeave(id);
            return;
        }
        generation.current++;
        setSelectedCityId(id);
        setSelectionRestored(true);
        try {
            await AsyncStorage.setItem(STORAGE_SELECTED_CITY, persistedId);
        } catch (error) {
            const { devError } = await import('@/utils/logger');
            devError('Error saving selected city:', error);
        }
    }, []);

    useEffect(() => {
        if (routeMode) return undefined;
        let cancelled = false;
        const epoch = generation.current;
        if (initial.current !== null) {
            void select(initial.current);
            facetsCallback.current?.(resolveQuestCatalogFacets(urlParamsRef.current));
            if (initialUrl.current?.search) urlSearchCallback.current?.(initialUrl.current.search);
            return undefined;
        }
        void (async () => {
            try {
                const saved = await AsyncStorage.getItem(STORAGE_SELECTED_CITY);
                if (cancelled || generation.current !== epoch) return;
                const restored = resolveStoredQuestCatalogSelection(saved);
                setSelectedCityId(restored);
                if (saved !== restored) await AsyncStorage.setItem(STORAGE_SELECTED_CITY, restored);
            } catch {
                if (!cancelled && generation.current === epoch) setSelectedCityId(ALL_QUESTS_ID);
            } finally {
                if (!cancelled) setSelectionRestored(true);
            }
        })();
        return () => { cancelled = true; };
    }, [routeMode, select]);

    useEffect(() => {
        if (routeMode) return;
        if (!isFocused) { wasFocused.current = false; return; }
        if (pendingLinkQuery.current !== null) {
            if (pendingLinkQuery.current !== queryKey) return;
            pendingLinkQuery.current = null;
        }
        // A later profile visit is intentional even if the old URL is still present.
        if (!explicitNextFocus.current && hasFocused.current && !wasFocused.current && lastQuery.current === queryKey) blockHandoff.current = false;
        explicitNextFocus.current = false;
        wasFocused.current = true;
        hasFocused.current = true;
        if (lastQuery.current === queryKey) return;
        lastQuery.current = queryKey;
        // «Назад» на адрес, который каталог записал сам (#3606), — то же состояние, не новый вход.
        if (queryKey === getLastWrittenQuestCatalogUrlKey()) return;
        const selection = resolveQuestCatalogUrlSelection(urlParamsRef.current);
        blockHandoff.current = selection !== null;
        if (selection === null) { facetsCallback.current?.(EMPTY_QUEST_CATALOG_FACETS); return; }
        navigationCallback.current();
        void select(selection.selectionId);
        facetsCallback.current?.(resolveQuestCatalogFacets(urlParamsRef.current));
        if (selection.search) urlSearchCallback.current?.(selection.search);
    }, [isFocused, queryKey, routeMode, select]);

    useEffect(() => {
        if (Platform.OS === 'web' || routeMode) return undefined;
        const subscription = Linking.addEventListener('url', ({ url }) => {
            // #3606: ссылка несёт все условия каталога; ключ — тот же, что у параметров роутера.
            const linked = getQuestCatalogParamsFromNavigationUrl(url);
            const selection = linked && resolveQuestCatalogUrlSelection(linked);
            if (!linked || !selection) return;
            // A genuinely new identical native link is intentional; a simple refocus is not.
            lastQuery.current = getQuestCatalogUrlKey(linked);
            pendingLinkQuery.current = lastQuery.current;
            explicitNextFocus.current = !isFocused;
            blockHandoff.current = true;
            navigationCallback.current();
            void select(selection.selectionId);
            facetsCallback.current?.(resolveQuestCatalogFacets(linked));
            if (selection.search) urlSearchCallback.current?.(selection.search);
        });
        return () => subscription.remove();
    }, [isFocused, routeMode, select]);

    const getGeneration = useCallback(() => generation.current, []);
    const canApplyHandoff = useCallback(() => !routeRef.current && !blockHandoff.current, []);
    // Derived, not stored: the first render after the city resolves already
    // shows its slice instead of committing one frame of the whole catalog.
    if (route) {
        return {
            selectedCityId: route.selectionId ?? ALL_QUESTS_ID,
            setSelectedCityId,
            select,
            selectionRestored: true,
            getGeneration,
            canApplyHandoff,
        };
    }
    return { selectedCityId, setSelectedCityId, select, selectionRestored, getGeneration, canApplyHandoff };
}

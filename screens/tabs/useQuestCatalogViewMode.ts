import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import {
    QUEST_CATALOG_VIEW_PARAM, resolveQuestCatalogViewQuery, type QuestCatalogViewMode,
} from '@/utils/questCatalogSelection';

/**
 * Вид каталога «список ↔ карта» (#3653). Адрес `/quests?view=map` открывает каталог
 * картой: так секция `/quests/map` передаёт выбор среза, не теряя карту. Статический
 * web-кадр всегда список, поэтому на web вид из адреса применяется первым эффектом —
 * гидратация видит тот же кадр, что и сервер. Повторный заход на уже смонтированную
 * вкладку с другим `view` применяет его заново.
 */
export function useQuestCatalogViewMode(isFocused: boolean, onChange: () => void) {
    const params = useLocalSearchParams<Record<string, string | string[] | undefined>>();
    const viewQuery = resolveQuestCatalogViewQuery(params[QUEST_CATALOG_VIEW_PARAM]);
    const [viewMode, setViewModeState] = useState<QuestCatalogViewMode>(
        Platform.OS === 'web' ? 'list' : viewQuery ?? 'list',
    );
    const appliedQuery = useRef<QuestCatalogViewMode | null>(Platform.OS === 'web' ? null : viewQuery);
    const changeCallback = useRef(onChange);
    changeCallback.current = onChange;
    const viewQueryRef = useRef(viewQuery);
    viewQueryRef.current = viewQuery;

    useEffect(() => {
        if (!isFocused || viewQuery === appliedQuery.current) return;
        appliedQuery.current = viewQuery;
        if (viewQuery) setViewModeState(viewQuery);
    }, [isFocused, viewQuery]);

    const setViewMode = useCallback((mode: QuestCatalogViewMode) => {
        setViewModeState(mode);
        changeCallback.current();
    }, []);

    // Функциональный тогл: не зависит от замкнутого viewMode, поэтому не залипает
    // на устаревшем значении при повторных тапах на Android (F-10).
    const toggleViewMode = useCallback(() => {
        setViewModeState((current) => (current === 'map' ? 'list' : 'map'));
        changeCallback.current();
    }, []);

    // Передача среза с секции (#3653) — новое намерение, даже если адрес тот же, что и
    // в прошлый раз (`/quests?view=map` после ручного переключения на список).
    const applyUrlView = useCallback(() => {
        appliedQuery.current = viewQueryRef.current;
        setViewModeState(viewQueryRef.current ?? 'list');
    }, []);

    return { viewMode, setViewMode, toggleViewMode, applyUrlView };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { loadExpoLocation, type QuestCatalogLocation } from './QuestsScreen.helpers';
import type { QuestCatalogLocationMode, QuestCatalogLocationResult } from './questCatalogLocation';

/** Сайт сам о геолокации не спрашивает: нужен уже выданный браузеру доступ. */
async function canLocateSilently(): Promise<boolean> {
    if (Platform.OS !== 'web') return true;
    return (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted';
}

/**
 * Единственный владелец позиции игрока на экранах квестов: каталог и `/quests/map`.
 * Новый запрос отменяет прежний, поэтому параллельных вопросов о геолокации нет.
 * Сам запрос и тексты приходят отдельным чанком (#2389); его сбой — исключение.
 */
export function useQuestVisitorLocation() {
    const [userLoc, setUserLoc] = useState<QuestCatalogLocation | null>(null);
    // #3379 (е): тексты точности позиции приходят с чанком запроса позиции.
    const [describeLocation, setDescribeLocation] = useState<((accuracyMeters: number | null | undefined) => string) | null>(null);
    const ticketRef = useRef(0);
    const manualRef = useRef<Promise<QuestCatalogLocationResult | null> | null>(null);
    const cancel = useCallback(() => { ticketRef.current += 1; manualRef.current = null; }, []);
    useEffect(() => cancel, [cancel]);

    /** Позицию применяет вызывающий: автовход меняет её вместе с выбором «Рядом». */
    const locate = useCallback(async (mode: QuestCatalogLocationMode) => {
        const ticket = ++ticketRef.current;
        const isCancelled = () => ticket !== ticketRef.current;
        if (mode === 'auto' && (!(await canLocateSilently()) || isCancelled())) return null;
        // Оба чанка — параллельно: expo-location не ждёт загрузки модуля запроса.
        const [geo] = await Promise.all([import('./questCatalogGeoModules'), loadExpoLocation()]);
        if (mode === 'manual') setDescribeLocation(() => geo.describeQuestLocationQuality);
        const result = await geo.requestQuestCatalogLocation(isCancelled, mode);
        return isCancelled() ? null : result;
    }, []);

    const request = useCallback((mode: QuestCatalogLocationMode) => {
        const pending = locate(mode);
        manualRef.current = mode === 'manual' ? pending : null;
        const release = () => { if (manualRef.current === pending) manualRef.current = null; };
        pending.then(release, release);
        return pending;
    }, [locate]);

    /** Кнопка «Моё местоположение» на карте; отказ — исключение, карта покажет тост. */
    const requestForMap = useCallback(async () => {
        // Идущий запрос «Рядом» не отменяем: его ответ годится и карте.
        const result = await (manualRef.current ?? request('manual'));
        if (!result) return;
        if ('failure' in result) throw new Error(result.failure);
        setUserLoc(result.coords);
    }, [request]);

    return { userLoc, setUserLoc, describeLocation, request, requestForMap, cancel };
}

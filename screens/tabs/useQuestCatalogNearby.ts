import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { ALL_QUESTS_ID, DEFAULT_NEARBY_RADIUS_KM, NEARBY_ID, filterNearbyQuests } from './QuestsScreen.helpers';
import type { QuestMeta } from './questsShared';
import { useQuestVisitorLocation } from './useQuestVisitorLocation';

/** Сколько телефон держит скелет в ожидании позиции, чтобы выдача не сменилась на глазах. */
const NEARBY_HOLD_MS = 1200;

type QuestCatalogNearbyOptions = {
    /** Каталог открыт как есть: телефон, список, никаких условий и ни одного выбора. */
    untouched: boolean;
    selectionRestored: boolean;
    isFocused: boolean;
    placeId: string;
    viewMode: 'list' | 'map';
    quests: QuestMeta[];
    /** Загрузка каталога закончилась, в том числе сбоем: иначе скелет закрыл бы ошибку. */
    questsReady: boolean;
    select: (id: string, persistedId?: string) => Promise<void>;
    /** Снять место, сохранив подборку. */
    leavePlace: () => void;
};

/**
 * «Рядом» каталога (#5467): тихий вход при открытии с телефона, ручной выбор и позиция
 * для карты. Один эффект — один запрос: режим вычисляется из места и вида.
 */
export function useQuestCatalogNearby({
    untouched, selectionRestored, isFocused, placeId, viewMode, quests, questsReady, select, leavePlace,
}: QuestCatalogNearbyOptions) {
    const { userLoc, setUserLoc, describeLocation, request, requestForMap, cancel } = useQuestVisitorLocation();
    const [geoRequesting, setGeoRequesting] = useState(false);
    /** Текст над выдачей. `failed` — отказ; пустая строка при нём — отказ без причины. */
    const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);
    const [requestVersion, setRequestVersion] = useState(0);
    const locatedVersionRef = useRef<number | null>(null);
    const mapAttemptedRef = useRef(false);
    const autoTriedRef = useRef(false);
    const [autoPending, setAutoPending] = useState(true);
    const latest = useRef({ isFocused, autoPending, leavePlace, viewMode });
    latest.current = { isFocused, autoPending, leavePlace, viewMode };

    const mode = placeId === NEARBY_ID ? 'nearby'
        : viewMode === 'map' ? 'map'
            : untouched && selectionRestored ? 'auto' : null;

    useEffect(() => { if (viewMode !== 'map') mapAttemptedRef.current = false; }, [viewMode]);

    useEffect(() => {
        let cancelled = false;
        const stop = () => { cancelled = true; cancel(); };

        if (mode === 'auto') {
            if (autoTriedRef.current) return undefined;
            autoTriedRef.current = true;
            let settled = false;
            void (async () => {
                const result = await request('auto').catch(() => null);
                if (cancelled) return;
                settled = true;
                // На сайте уже показанный каталог под рукой человека не подменяется.
                if (result && 'coords' in result && (Platform.OS !== 'web' || latest.current.autoPending)) {
                    locatedVersionRef.current = requestVersion;
                    setUserLoc(result.coords);
                    void select(NEARBY_ID, ALL_QUESTS_ID);
                }
                setAutoPending(false);
            })();
            return () => {
                stop();
                if (settled) return;
                // Ушёл с вкладки до ответа — это не отказ от «Рядом», попробуем при возврате.
                if (latest.current.isFocused) setAutoPending(false);
                else autoTriedRef.current = false;
            };
        }

        const skip = mode === null
            || (mode === 'map' && mapAttemptedRef.current)
            // Автовход уже определил позицию для этого же выбора.
            || (mode === 'nearby' && locatedVersionRef.current === requestVersion);
        if (skip) { setGeoRequesting(false); return undefined; }
        // Отказ «Рядом» на открытой карте не должен сразу спрашивать позицию второй раз,
        // а отказ в списке не отменяет запрос при открытии карты.
        const markMapAttempt = () => { mapAttemptedRef.current = latest.current.viewMode === 'map'; };
        markMapAttempt();
        const nearby = mode === 'nearby';
        setGeoRequesting(nearby);
        void (async () => {
            let failure = '';
            try {
                const result = await request('manual');
                if (!result || cancelled) return;
                if ('coords' in result) {
                    if (nearby) locatedVersionRef.current = requestVersion;
                    setUserLoc(result.coords);
                    // Позиция для карты снимает отказ, но не пояснение о пустом радиусе.
                    setNotice((current) => (nearby || current?.failed ? null : current));
                    return;
                }
                failure = result.failure;
            } catch (error) {
                // Сюда доходит только сбой загрузки самого чанка. Текст не берётся из
                // упавшего гео-чанка: его показывает запасной блок панели (#5416).
                console.warn('Error requesting nearby location', error);
            } finally {
                if (!cancelled && nearby) setGeoRequesting(false);
            }
            if (cancelled || !nearby) return;
            markMapAttempt();
            // #3605: отказ снимает только «Рядом» — подборка остаётся.
            latest.current.leavePlace();
            setNotice({ text: failure, failed: true });
        })();
        return stop;
    }, [mode, requestVersion, request, cancel, select, setUserLoc]);

    const nearbyQuests = useMemo(
        () => (userLoc && quests.length ? filterNearbyQuests(quests, userLoc, DEFAULT_NEARBY_RADIUS_KM) : null),
        [userLoc, quests],
    );

    // Рядом пусто — показываем весь каталог от человека, а не пустой экран. До смены
    // выбора держим скелет: иначе на кадр мелькнуло бы «ничего не найдено».
    const nearbyEmpty = placeId === NEARBY_ID && questsReady && nearbyQuests?.length === 0;
    useEffect(() => {
        if (!nearbyEmpty) return;
        latest.current.leavePlace();
        Promise.resolve(import('./questCatalogGeoModules')).then(
            (geo) => setNotice({ text: geo.describeQuestNearbyEmpty(DEFAULT_NEARBY_RADIUS_KM), failed: false }),
            () => {},
        );
    }, [nearbyEmpty]);

    const holdingForAuto = untouched && autoPending;
    useEffect(() => {
        if (!holdingForAuto || !questsReady) return undefined;
        const timer = setTimeout(() => setAutoPending(false), NEARBY_HOLD_MS);
        return () => clearTimeout(timer);
    }, [holdingForAuto, questsReady]);

    /** Новый выбор снимает прежнее сообщение; «Рядом» заново определяет позицию. */
    const resetForSelection = useCallback((id?: string) => {
        setGeoRequesting(false);
        setNotice(null);
        if (id !== NEARBY_ID) return;
        setUserLoc(null);
        setRequestVersion((current) => current + 1);
    }, [setUserLoc]);

    return {
        userLoc, setUserLoc, describeLocation, geoRequesting, notice, nearbyQuests, resetForSelection,
        requestUserLocation: requestForMap,
        holdCatalog: holdingForAuto || nearbyEmpty,
    };
}

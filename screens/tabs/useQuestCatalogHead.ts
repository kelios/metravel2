import { useEffect, useState } from 'react';

import { translate as i18nT } from '@/i18n';
import { importWithRetry } from '@/utils/chunkReload';
import { ALL_QUESTS_ID } from '@/utils/questCatalogSelection';

export type QuestCatalogHeadInput = {
    /** Главное условие: подборка, иначе место. */
    selectedCityId: string;
    selectedCityName: string | null;
    searchPlaceName: string | null;
    themeLabel: string | null;
    countryName: string | null;
    nearbyCount: number | null;
    hasUserLoc: boolean;
    mapAreaActive: boolean;
    /** Итоговая выдача — пересечение условий. */
    questsCount: number;
};

export type QuestCatalogHead = { title: string; description: string };

type HeadBuilder = (input: QuestCatalogHeadInput) => QuestCatalogHead;
let loadedBuilder: HeadBuilder | null = null;

/**
 * Заголовок и описание вкладки каталога. Статический HTML, краулер и обычный заход —
 * полный каталог: его заголовок (#1618 — байт в байт со статическим `/quests`) и
 * описание собираются здесь. Подписи суженного каталога (`questCatalogHead.ts`)
 * нужны только после выбора условия и грузятся тогда же, а не лежат в стартовом
 * `__shared:quests-catalog`; до ответа чанка вкладка держит заголовок полного каталога.
 */
export function useQuestCatalogHead(input: QuestCatalogHeadInput, enabled: boolean): QuestCatalogHead {
    const narrowed = enabled && (input.selectedCityId !== ALL_QUESTS_ID || input.mapAreaActive);
    const [builder, setBuilder] = useState<HeadBuilder | null>(() => loadedBuilder);

    useEffect(() => {
        if (!narrowed || builder) return undefined;
        let cancelled = false;
        importWithRetry(() => import('./questCatalogNarrowedModules')).then(({ buildQuestCatalogHead }) => {
            loadedBuilder = buildQuestCatalogHead;
            if (!cancelled) setBuilder(() => buildQuestCatalogHead);
        }, () => {});
        return () => { cancelled = true; };
    }, [narrowed, builder]);

    if (narrowed && builder) return builder(input);
    return {
        title: i18nT('quests:screens.tabs.QuestsScreen.catalogTitleDefault'),
        description: i18nT('quests:screens.tabs.QuestsScreen.issleduyte_goroda_i_parki_s_oflayn_kvestami__76e12a53'),
    };
}

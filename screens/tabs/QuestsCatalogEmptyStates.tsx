import EmptyState from '@/components/ui/EmptyState';
import QuestLandingLoadError from '@/components/quests/QuestLandingLoadError';
import {
    BIKE_FILTER_ID, COMPLETED_BY_OTHERS_FILTER_ID, COMPLETED_FILTER_ID, KIDS_FILTER_ID, NEARBY_ID, REVIEWED_FILTER_ID,
    UNCOMPLETED_FILTER_ID,
} from '@/utils/questCatalogSelection';
import type { QuestCatalogConditionsModel } from './questCatalogResults';
import { getQuestCatalogHeading } from './QuestsScreen.helpers';
import { pluralizeQuest } from './questsShared';
import { QuestRequestRow, useQuestRequest } from './useQuestRequest';
import { translate as i18nT } from '@/i18n'

// #4371: «Показать ещё» едет этим же ленивым чанком — у обоих одно условие (клиент,
// после данных каталога), а отдельный файл чанка вышел бы за `total.maxFiles`.
export { default as QuestsShowMore } from './QuestsShowMore';

// Срезы своих прохождений и отзывов: квесты в каталоге есть, пуст только срез — просить нечего.
const PERSONAL_SLICES = [COMPLETED_FILTER_ID, COMPLETED_BY_OTHERS_FILTER_ID, UNCOMPLETED_FILTER_ID, REVIEWED_FILTER_ID];
const MAX_QUOTED_SEARCH = 24;
const quoteSearch = (search: string) => {
    const chars = [...search];
    return chars.length > MAX_QUOTED_SEARCH ? `${chars.slice(0, MAX_QUOTED_SEARCH).join('').trimEnd()}…` : search;
};

/** Место и подборка словами — для просьбы о квесте; «рядом» и область карты места не называют. */
function describeFilters(model: QuestCatalogConditionsModel | undefined): string {
    if (!model) return '';
    const place = model.mapAreaActive || model.placeId === NEARBY_ID ? null : model.placeName;
    const slice = model.sliceId && getQuestCatalogHeading({
        selectedCityId: model.sliceId, selectedCityName: null, themeLabel: model.themeLabel ?? undefined,
        searchActive: false, searchApproximate: false, isMapAreaActive: false,
        nearbyId: NEARBY_ID, kidsFilterId: KIDS_FILTER_ID, bikeFilterId: BIKE_FILTER_ID,
    });
    return [place, slice].filter(Boolean).join(', ');
}

type Props = {
    styles: React.ComponentProps<typeof QuestLandingLoadError>['styles'];
    /** #3379: чанк движка поиска не загрузился и после повторов — ошибка с «Повторить». */
    retrySearch?: () => void;
    routeProofUnavailable?: 'failed' | 'offline';
    retryRouteProof?: () => void;
    searchActive: boolean;
    empty: boolean;
    isMapAreaActive: boolean;
    nearbyWithLocation: boolean;
    citySelected: boolean;
    completedSlice: boolean;
    /** #3605: выдача собрана из двух и больше условий (место, подборка, поиск). */
    combinedConditions?: boolean;
    conditions?: QuestCatalogConditionsModel;
    /** #5536: сколько квестов тот же запрос даёт по всему каталогу; `searchApproximate` — только похожие. */
    searchTotal?: number;
    searchApproximate?: boolean;
    isMobile: boolean;
    onClearSearch: () => void;
    onResetFilters: () => void;
    /** По умолчанию — очистить поиск и сбросить место с подборкой. */
    onClearConditions?: () => void;
};

/**
 * Пустые состояния каталога квестов (#3379 (е)). Все они клиентские — ждут
 * гидратации (`dataLoaded`) или действия посетителя, — поэтому живут ленивым
 * чанком, а не в стартовом `__shared:quests-catalog`.
 */
export default function QuestsCatalogEmptyStates({
    styles,
    retrySearch,
    routeProofUnavailable,
    retryRouteProof,
    searchActive,
    empty,
    isMapAreaActive,
    nearbyWithLocation,
    citySelected,
    completedSlice,
    combinedConditions = false,
    conditions,
    searchTotal = 0,
    searchApproximate = false,
    isMobile,
    onClearSearch,
    onResetFilters,
    onClearConditions,
}: Props) {
    const search = conditions?.searchTerm.trim() ?? '';
    const request = useQuestRequest(search, describeFilters(conditions));
    if (routeProofUnavailable) return <EmptyState
        density="compact"
        icon="filter"
        title={routeProofUnavailable === 'failed' ? i18nT('quests:routeProof.failed') : i18nT('quests:routeProof.offline')}
        description={i18nT('quests:routeProof.note')}
        variant="empty"
        action={routeProofUnavailable === 'failed' && retryRouteProof ? {
            label: i18nT('quests:routeProof.retry'), onPress: retryRouteProof,
        } : {
            label: i18nT('quests:screens.tabs.QuestsContentPanel.intersectionEmptyAction'), onPress: onResetFilters,
        }}
    />;
    if (retrySearch) return <QuestLandingLoadError styles={styles} onRetry={retrySearch} />;
    // #3605: пустое пересечение объясняется отдельно — условия видны над выдачей,
    // каждое снимается там же; здесь — выход «сбросить все».
    if (combinedConditions && empty) {
        const personalSlice = Boolean(conditions?.sliceId && PERSONAL_SLICES.includes(conditions.sliceId));
        const elsewhere = searchActive && searchTotal > 0;
        const resetAll = {
            label: i18nT('quests:screens.tabs.QuestsContentPanel.intersectionEmptyAction'),
            onPress: onClearConditions ?? (() => { onClearSearch(); onResetFilters(); }),
        };
        // #5536: запрос находит квесты вне выбранных условий — показать их, не стирая запрос.
        const showAll = {
            label: i18nT('quests:screens.tabs.QuestsContentPanel.intersectionShowAll', { value1: pluralizeQuest(searchTotal) }),
            onPress: onResetFilters,
        };
        const nowhere = searchActive && !elsewhere;
        return (
            <>
                <EmptyState
                    density="compact"
                    icon="filter"
                    title={i18nT('quests:screens.tabs.QuestsContentPanel.intersectionEmptyTitle')}
                    description={elsewhere
                        ? i18nT(searchApproximate
                            ? 'quests:screens.tabs.QuestsContentPanel.intersectionElsewhereApproximate'
                            : 'quests:screens.tabs.QuestsContentPanel.intersectionElsewhere',
                        { value1: quoteSearch(search), value2: pluralizeQuest(searchTotal) })
                        : i18nT('quests:screens.tabs.QuestsContentPanel.intersectionEmptyDescription')}
                    variant="empty"
                    action={nowhere ? request.action : elsewhere ? showAll : resetAll}
                    secondaryAction={nowhere ? resetAll : personalSlice ? undefined : request.action}
                />
                {request.dialog}
            </>
        );
    }
    // Нечёткая выдача: сетка похожих на месте, а просьба — строкой над ней.
    if (searchApproximate && !empty) return <QuestRequestRow request={request} />;
    return (
        <>
            {searchActive && empty && (
                <EmptyState
                    density="compact"
                    icon="search"
                    title={i18nT('quests:screens.tabs.QuestsContentPanel.nichego_ne_naydeno_21857ccf')}
                    description={i18nT('quests:screens.tabs.QuestsContentPanel.poprobuyte_drugoe_nazvanie_ili_gorod_980ce716')}
                    variant="empty"
                    action={request.action}
                    secondaryAction={{
                        label: i18nT('quests:screens.tabs.QuestsContentPanel.ochistit_poisk_c6fc5f29'),
                        onPress: onClearSearch,
                    }}
                />
            )}

            {!searchActive && empty && (isMapAreaActive || nearbyWithLocation) && (
                <EmptyState
                    density="compact"
                    icon="map-pin"
                    title={i18nT('quests:screens.tabs.QuestsContentPanel.ryadom_nichego_ne_naydeno_271dd8e7')}
                    description={i18nT('quests:screens.tabs.QuestsContentPanel.posmotrite_kvesty_v_drugih_gorodah_ili_vyber_720d6ffd')}
                    variant="empty"
                />
            )}

            {!searchActive && !citySelected && (
                <EmptyState
                    density="compact"
                    icon="compass"
                    title={i18nT('quests:screens.tabs.QuestsContentPanel.vyberite_gorod_023bdfab')}
                    description={isMobile ? i18nT('quests:screens.tabs.QuestsContentPanel.nazhmite_gorod_chtoby_vybrat_bdb9cf3e') : i18nT('quests:screens.tabs.QuestsContentPanel.vyberite_gorod_iz_spiska_sleva_3a187f1e')}
                    variant="empty"
                />
            )}

            {/* «Пройденные» — единственный срез, который может оказаться пустым при
                живом фильтре: пустая сетка без объяснения выглядела бы как
                сломанный каталог, поэтому здесь явное состояние с выходом обратно. */}
            {!searchActive && !isMapAreaActive && completedSlice && empty && (
                <EmptyState
                    density="compact"
                    icon="check-circle"
                    title={i18nT('quests:screens.tabs.QuestsContentPanel.completedEmptyTitle')}
                    description={i18nT('quests:screens.tabs.QuestsContentPanel.completedEmptyDescription')}
                    variant="empty"
                    action={{
                        label: i18nT('quests:screens.tabs.QuestsContentPanel.completedEmptyAction'),
                        onPress: onResetFilters,
                    }}
                />
            )}
            {request.dialog}
        </>
    );
}

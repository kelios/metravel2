import { searchInputAccessibilityProps } from '@/utils/webProps'
import { Component, Suspense, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Platform,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    View,
} from 'react-native';
import type { ListRenderItemInfo, NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance, TextInputInstance } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { useQuestGridCardWidth } from '@/hooks/useQuestCatalogResponsiveModel';
import { useQuestPlayersCount } from '@/hooks/useQuestPlayersCount';

import QuestCard from './QuestCard';
import { QuestsCountPlaceholder, QuestsGridSkeleton } from './QuestsCatalogPlaceholders';
import { ALL_QUESTS_ID, COMPLETED_BY_OTHERS_FILTER_ID, COMPLETED_FILTER_ID, countQuestCompletions, getQuestCatalogHeading, QUEST_REQUEST_ROW_STYLE, parseThemeSelectionId } from './QuestsScreen.helpers';
import { getQuestLocationQuality, type QuestCatalogLocation } from './QuestsScreen.helpers';
import { getQuestThemeById } from '@/utils/questThemes';
import QuestsMobileToolbar, { QuestFilterToolbarActions } from './QuestsMobileToolbar';
import QuestsSeoIntroFaq from './QuestsSeoIntroFaq';
import { QuestPageColumns } from '@/components/quests/QuestPageColumns';
import { pluralizeCities, pluralizeCompletions, pluralizeCountries, pluralizePlayers, pluralizeQuest, type QuestMeta, type QuestSortOrder, type QuestThemeEntry } from './questsShared';
import { countQuestCatalogScale, isCatalogCompletionsPublic, isCatalogPlayersPublic } from '@/utils/questPublicStatsPolicy';
import QuestsSortChips, { EMPTY_SORT_ORDERS } from './QuestsSortChips';
import { countQuestCatalogConditions, type QuestCatalogConditionsModel } from './questCatalogResults';
import { useQuestCatalogScrollReset } from './useQuestCatalogScrollReset';

import { translate as i18nT } from '@/i18n'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'
import { webDataSetProps } from '@/utils/webProps'
import { lazyWithRetry } from '@/utils/chunkReload'

// Отказ чанка после выката лечится общей перезагрузкой (`chunkReloadGuard`), а не
// корневым ErrorBoundary: в чанке лежит и экран ошибки поиска с «Повторить» (#3379).
const QuestsCatalogEmptyStates = lazyWithRetry(() => import('./QuestsCatalogEmptyStates'));
// Ряд условий и сообщение о местоположении появляются только после действия
// посетителя (ссылки с условиями, запроса геолокации) — тоже ленивыми чанками.
// Ряд условий грузится одним чанком с заголовком и записью адреса суженного каталога
// (questCatalogNarrowedModules). Сообщение о позиции — из гео-чанка, но отказ этого
// чанка показывает запасной текст из каталога, а не роняет экран (#5416).
const QuestsActiveConditions = lazyWithRetry(() =>
    Promise.resolve(import('./questCatalogNarrowedModules')).then((m) => ({ default: m.QuestsActiveConditions })));
const QuestsKidsGamesLine = lazyWithRetry(() =>
    Promise.resolve(import('./questCatalogNarrowedModules')).then((m) => ({ default: m.QuestsKidsGamesLine })));
const QuestsGeoMessage = lazyWithRetry(() =>
    Promise.resolve(import('./questCatalogGeoModules')).then((m) => ({ default: m.QuestsGeoMessage })));

/** Запасной текст, когда `questCatalogGeoModules` не загрузился. Тот же ключ, что у `QuestsGeoMessage`. */
function QuestGeoFailureNotice({
    message, failed, usesFilterDrawer, styles, colors, onFocusSearch, onOpenFilterDrawer,
}: {
    message: string;
    failed: boolean;
    usesFilterDrawer: boolean;
    styles: Record<string, any>;
    colors: { primary: string };
    onFocusSearch: () => void;
    onOpenFilterDrawer: () => void;
}) {
    return (
        <View style={styles.nearbyCtaBlock}>
            <Text style={styles.geoMessageText} testID="quests-geo-message">
                {message || i18nT('quests:screens.tabs.QuestsScreen.ne_udalos_opredelit_mestopolozhenie_proverte_34451827')}
            </Text>
            {failed ? (
                <View style={styles.geoFallbackActions} testID="quests-geo-fallback">
                    <Pressable style={styles.resetFiltersChip} onPress={onFocusSearch} accessibilityRole="button"
                        hitSlop={8} testID="quests-geo-fallback-search">
                        <Feather name="search" size={14} color={colors.primary} />
                        <Text style={styles.resetFiltersChipText}>{i18nT('quests:screens.tabs.QuestsContentPanel.geoFallbackSearch')}</Text>
                    </Pressable>
                    {usesFilterDrawer ? (
                        <Pressable style={styles.resetFiltersChip} onPress={onOpenFilterDrawer} accessibilityRole="button"
                            hitSlop={8} testID="quests-geo-fallback-city">
                            <Feather name="map-pin" size={14} color={colors.primary} />
                            <Text style={styles.resetFiltersChipText}>{i18nT('quests:screens.tabs.QuestsContentPanel.vybrat_gorod_0bc4253e')}</Text>
                        </Pressable>
                    ) : null}
                </View>
            ) : null}
        </View>
    );
}

class QuestGeoChunkBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    render() {
        return this.state.failed ? this.props.fallback : this.props.children;
    }
}
// #4371: «Показать ещё» живёт под первой порцией сетки и нужна после действия
// посетителя — кнопка, событие аналитики и перенос фокуса едут ленивым чанком. Чанк
// общий с пустыми состояниями: отдельный файл вышел бы за потолок `total.maxFiles`.
const QuestsShowMore = lazyWithRetry(() => Promise.resolve(import('./QuestsCatalogEmptyStates')).then((module) => ({ default: module.QuestsShowMore })));

type QuestsContentPanelProps = {
    styles: any;
    colors: any;
    dataLoaded: boolean;
    /** #3379: есть только пока чанк движка поиска не загрузился и после повторов. */
    retrySearch?: () => void;
    routeProofUnavailable?: 'failed' | 'offline';
    retryRouteProof?: () => void;
    viewMode: 'list' | 'map';
    /** Главное условие: подборка, иначе место — по нему заголовок и статистика. */
    selectedCityId: string | null;
    /** #3605: место выдачи («Рядом» с расстояниями на карточках) и подборка. */
    placeId?: string | null;
    sliceId?: string | null;
    /** #3605: активные условия выдачи; два и больше — ряд над результатами. */
    conditions?: QuestCatalogConditionsModel;
    selectedCityName: string | null;
    nearbyId: string;
    kidsFilterId?: string;
    bikeFilterId?: string;
    searchQuery: string;
    /** Применённый (debounce) поисковый терм: по нему живёт список. */
    appliedSearchTerm?: string;
    /** #3239: точных совпадений нет, в выдаче — ближайшие по написанию квесты. */
    searchApproximate?: boolean;
    /** #5536: сколько квестов тот же запрос даёт по всему каталогу, без места и подборки. */
    searchTotal?: number;
    /** #3228: клик по карточке — аналитика с признаком порядка выдачи. */
    onQuestOpen?: (questId: string, position: number) => void;
    onSearchChange: (text: string) => void;
    /** @deprecated Radius selection is no longer shown in the quest catalog. */
    nearbyRadiusKm?: number;
    questsAll: (QuestMeta & { _distanceKm?: number })[];
    questCardWidth: number;
    /** Есть ли в текущем срезе достаточно прохождений, чтобы предлагать сортировку. */
    availableSortOrders?: QuestSortOrder[];
    activeSortOrder?: QuestSortOrder;
    onSelectSortOrder?: (order: QuestSortOrder) => void;
    /** Режим карты (#2389): ленивый `QuestsMapSection`, рисуется только при `viewMode === 'map'`. */
    mapSlot?: React.ReactNode;
    userLoc: (Omit<QuestCatalogLocation, 'accuracyMeters'> & { accuracyMeters?: number | null }) | null;
    isMapAreaActive: boolean;
    /** Текст над выдачей; пустая строка при `geoFailed` — отказ без причины, текст даёт `QuestsGeoMessage`. */
    geoMessage: string | null;
    /** #3653: геолокация не удалась — под сообщением выход: поиск города или выбор в панели. */
    geoFailed?: boolean;
    geoRequesting: boolean;
    radiiLg: number;
    isMobile: boolean;
    usesFilterDrawer?: boolean;
    filtersActive: boolean;
    onResetFilters: () => void;
    onShowKids?: () => void;
    onShowBike?: () => void;
    themeChips?: QuestThemeEntry[];
    onShowTheme?: (selectionId: string) => void;
    onShowNearby: () => void;
    onOpenFilterDrawer: () => void;
    onToggleViewMode: () => void;
    /** @deprecated Radius selection is no longer shown in the quest catalog. */
    onSetRadius?: (km: number) => void;
    /** Мягкое уведомление над списком (сейчас — просьба об отзыве, #1795). */
    noticeSlot?: React.ReactNode;
    facetsSlot?: React.ReactNode;
    facetsActive?: boolean;
    /** Route block above the grid (city page choice, #3522); hidden while searching. */
    introSlot?: React.ReactNode;
    /** Copy owned by the route below the grid (city page, #2654); hidden while searching. */
    footerSlot?: React.ReactNode;
    /**
     * #3218: размер полного каталога, известный до гидратации (данные загрузчика).
     * Плейсхолдер счётчика пишет его вместо условного числа, чтобы в серверном
     * HTML, в JSON-LD и в загруженном каталоге стояла одна цифра.
     */
    catalogTotal?: number;
};

type QuestListItem = QuestMeta & { _distanceKm?: number };

/** Сколько карточек каталога уходит в кадр за раз и когда подрастает окно. */
const QUEST_GRID_PAGE_SIZE = 24;
const QUEST_GRID_REVEAL_DISTANCE = 800;
const QUEST_GRID_SCROLL_THROTTLE = 32;
const SEO_INTRO_SLOT_PROPS = webDataSetProps({ questsSeoSlot: 'intro' });
const SEO_FAQ_SLOT_PROPS = webDataSetProps({ questsSeoSlot: 'faq' });

type QuestsNativeListProps = {
    styles: any;
    data: QuestListItem[];
    getQuestCityId: (quest: QuestListItem) => string;
    nearby: boolean;
    approximateDistance: boolean;
    cardWidth: number;
    onQuestOpen?: (questId: string, position: number) => void;
    header: React.ReactElement;
    footer: React.ReactElement;
    empty: React.ReactElement;
    /** Условия выдачи: при их смене список возвращается к началу. */
    scrollResetKey: string;
};

const questKeyExtractor = (quest: QuestListItem) => String(quest.id);

/**
 * Виртуализированный список каталога на телефоне в приложении. Отдельный компонент,
 * а не хуки панели (#4371): на web эта ветка не живёт, и `renderItem` с ключами
 * оставались в стартовом чанке каталога мёртвым кодом — хук нельзя вызвать по
 * условию, компонент можно не смонтировать, и сборка web его выбрасывает.
 */
function QuestsNativeList({ styles, data, getQuestCityId, nearby, approximateDistance, cardWidth, onQuestOpen, header, footer, empty, scrollResetKey }: QuestsNativeListProps) {
    const listRef = useQuestCatalogScrollReset<FlatList<QuestListItem>>(scrollResetKey);
    const renderQuestItem = useCallback(({ item: quest, index }: ListRenderItemInfo<QuestListItem>) => (
        <View style={styles.questVirtualizedItem}>
            <QuestCard
                clientOnly
                styles={styles}
                cityId={getQuestCityId(quest)}
                quest={quest}
                nearby={nearby}
                approximateDistance={approximateDistance}
                cardWidth={cardWidth}
                index={index}
                onOpen={onQuestOpen}
            />
        </View>
    ), [approximateDistance, cardWidth, getQuestCityId, nearby, onQuestOpen, styles]);

    return (
        <FlatList
            ref={listRef}
            data={data}
            keyExtractor={questKeyExtractor}
            renderItem={renderQuestItem}
            style={styles.questVirtualizedList}
            contentContainerStyle={styles.questVirtualizedListContent}
            ListHeaderComponent={header}
            ListFooterComponent={footer}
            ListEmptyComponent={empty}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={4}
            maxToRenderPerBatch={4}
            updateCellsBatchingPeriod={50}
            windowSize={5}
            removeClippedSubviews={Platform.OS === 'android'}
            showsVerticalScrollIndicator={false}
            testID="quests-virtualized-list"
        />
    );
}

function QuestsContentPanel({
    styles,
    colors,
    dataLoaded,
    retrySearch,
    routeProofUnavailable,
    retryRouteProof,
    viewMode,
    selectedCityId,
    placeId = selectedCityId,
    sliceId = null,
    conditions,
    selectedCityName,
    nearbyId,
    kidsFilterId = '__kids__',
    bikeFilterId = '__bike__',
    searchQuery = '',
    appliedSearchTerm,
    searchApproximate = false,
    searchTotal,
    onQuestOpen,
    onSearchChange = () => {},
    questsAll,
    questCardWidth,
    availableSortOrders = EMPTY_SORT_ORDERS,
    activeSortOrder = 'default',
    onSelectSortOrder = () => {},
    mapSlot = null,
    userLoc,
    isMapAreaActive,
    geoMessage,
    geoFailed = false,
    geoRequesting,
    radiiLg,
    isMobile,
    usesFilterDrawer = isMobile,
    filtersActive = false,
    onResetFilters,
    onShowKids = () => {},
    onShowBike = () => {},
    themeChips,
    onShowTheme,
    onShowNearby,
    onOpenFilterDrawer,
    onToggleViewMode,
    noticeSlot = null,
    facetsSlot = null,
    facetsActive = false,
    introSlot = null,
    footerSlot = null,
    catalogTotal,
}: QuestsContentPanelProps) {
    // #1826: на web сетка каталога не виртуализирована — 177 карточек уходили в
    // первый кадр одним `map`. `FlatList` здесь не годится: он списочный, а
    // каталог — сетка с переносом, и её вёрстка менять нельзя. Поэтому окно
    // растёт по мере прокрутки. Ссылки на все квесты в статическом HTML до #2766
    // клал отдельный скрытый индекс статической сборки (`injectQuestLinksIndex`),
    // а не сама сетка; с переходом `/quests` на SSR этот индекс снят.
    const [visibleCount, setVisibleCount] = useState(QUEST_GRID_PAGE_SIZE);

    // Смена набора (город, фильтр, поиск, сортировка) начинает окно заново —
    // иначе после «все квесты» узкий срез рисовался бы с раздутым окном. Ключ —
    // сама выборка, а не ссылка на массив: новый массив того же набора и порядка
    // окно не схлопывает. Сортировка в ключе с #4371: окно сверх бюджета раскрыто
    // кнопкой, и новый порядок начинается с первой порции.
    const catalogConditionsKey = [
        placeId ?? '',
        selectedCityId ?? '',
        appliedSearchTerm ?? searchQuery,
        isMapAreaActive ? 'area' : '',
        activeSortOrder,
    ].join('|');
    const catalogSelectionKey = `${catalogConditionsKey}|${questsAll.length}`;
    useEffect(() => {
        setVisibleCount(QUEST_GRID_PAGE_SIZE);
    }, [catalogSelectionKey]);
    // Прокрутку сбрасывают условия выдачи без её длины: догрузка данных читателя не двигает.
    const contentScrollRef = useQuestCatalogScrollReset<ScrollViewInstance>(catalogConditionsKey);

    const visibleQuests = useMemo(
        () => (questsAll.length <= visibleCount ? questsAll : questsAll.slice(0, visibleCount)),
        [questsAll, visibleCount],
    );

    const questsGridMounted = viewMode !== 'map' && dataLoaded && questsAll.length > 0;
    // #2005: web-сетка кладёт карточку по треку своей измеренной ширины, native — по модели.
    const { gridRef: questsGridRef, onGridLayout, cardWidth: gridCardWidth } = useQuestGridCardWidth(questCardWidth, questsGridMounted);
    // #4371: бюджет автораскрытия. Прокрутка сама раскрывает одну порцию на телефоне
    // (сетка в одну колонку) и две на более широком экране; дальше — «Показать ещё»,
    // иначе FAQ и указатель стран под сеткой уходят на десятки экранов вниз.
    const autoRevealLimit = QUEST_GRID_PAGE_SIZE * (isMobile ? 1 : 2);

    const revealMoreQuests = useCallback(() => {
        setVisibleCount((current) => (
            current >= questsAll.length || current >= autoRevealLimit ? current : current + QUEST_GRID_PAGE_SIZE
        ));
    }, [autoRevealLimit, questsAll.length]);

    // До #4371 окно росло и без прокрутки — когда сетка целиком помещалась во
    // вьюпорт (широкий экран, масштаб, узкий срез) и скролл-события не было вовсе:
    // иначе остаток каталога был недостижим. Теперь под сеткой всегда стоит
    // «Показать ещё», остаток достижим без замера высот, и тот механизм снят.
    const handleGridScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
        const distanceToEnd = contentSize.height - (contentOffset.y + layoutMeasurement.height);
        if (distanceToEnd <= QUEST_GRID_REVEAL_DISTANCE) revealMoreQuests();
    }, [revealMoreQuests]);

    // #1826: заголовок, счётчик и пустые состояния обязаны жить по тому же
    // терму, что и список. Иначе на debounce-паузе шапка уже «поиск», а список
    // ещё прежний — и при пустом прежнем наборе на 200 мс показывалось
    // «Ничего не найдено» при живых результатах.
    const searchActive = (appliedSearchTerm ?? searchQuery).trim().length > 0;

    // SEO intro + FAQ describe the whole /quests catalog. Show them on the default
    // list view (not in map mode, not while searching) so the visible copy matches
    // the crawlable static block generated for /quests.
    const showSeoContent = viewMode === 'list' && !searchActive && !filtersActive;
    // #2320: метка слота — для CSS первого кадра при сохранённом срезе
    // (`utils/questCatalogSelection.ts` → `QUEST_CATALOG_RESTORED_CLASS`).
    const seoIntroSlot = showSeoContent ? (
        <View style={styles.seoContentBlock} {...SEO_INTRO_SLOT_PROPS}>
            <QuestsSeoIntroFaq variant="intro" />
        </View>
    ) : null;
    const seoFaqSlot = showSeoContent ? (
        <View style={styles.seoContentBlock} {...SEO_FAQ_SLOT_PROPS}>
            <QuestsSeoIntroFaq variant="faq" />
        </View>
    ) : null;

    const getQuestCityId = useCallback(
        (quest: QuestListItem) => quest.cityId || selectedCityId || '',
        [selectedCityId],
    );

    const selectedTheme = getQuestThemeById(parseThemeSelectionId(selectedCityId));
    const contentTitleText = getQuestCatalogHeading({
        selectedCityId, selectedCityName, nearbyId, kidsFilterId, bikeFilterId,
        searchActive, searchApproximate, isMapAreaActive, themeLabel: selectedTheme?.label,
    });

    // Рядом с числом квестов — число прохождений: оно растёт с каждым новым
    // прохождением, тогда как число квестов среза повторное прохождение уже
    // пройденного квеста не меняет. В срезе «Пройдено другими» свои прохождения
    // в сумму не входят.
    const completionsTotal = useMemo(
        () => countQuestCompletions(questsAll, { excludeMine: selectedCityId === COMPLETED_BY_OTHERS_FILTER_ID }),
        [questsAll, selectedCityId],
    );
    // Число игроков — одно на весь каталог (#2761), поэтому оно стоит только
    // в полном срезе: рядом с числом квестов города оно читалось бы как игроки
    // этого города. Запрос идёт после каталога и не спорит с ним за сеть.
    const isFullCatalog = selectedCityId === ALL_QUESTS_ID && !searchActive && !isMapAreaActive && !filtersActive;
    const playersCount = useQuestPlayersCount(dataLoaded && isFullCatalog);
    // Пороги — `utils/questPublicStatsPolicy.ts` (#2906): прохождения и игроки
    // показываются, как только они есть; без числа игроков (ошибка, офлайн)
    // прохождения всё равно видны. Масштаб — города и страны — только в полном
    // каталоге, где прохождений ещё нет.
    const showCompletions = isCatalogCompletionsPublic(completionsTotal);
    const showPlayers = isFullCatalog && isCatalogPlayersPublic(playersCount);
    const catalogScale = useMemo(
        () => (isFullCatalog && !showCompletions ? countQuestCatalogScale(questsAll) : null),
        [isFullCatalog, questsAll, showCompletions],
    );
    const countText = [
        pluralizeQuest(questsAll.length),
        showCompletions ? pluralizeCompletions(completionsTotal) : null,
        showPlayers && playersCount ? pluralizePlayers(playersCount) : null,
        catalogScale && catalogScale.cities > 0 ? pluralizeCities(catalogScale.cities) : null,
        catalogScale && catalogScale.countries > 0 ? pluralizeCountries(catalogScale.countries) : null,
    ].filter(Boolean).join(' · ');

    const sortChips = dataLoaded ? (
        <QuestsSortChips
            styles={styles}
            colors={colors}
            availableSortOrders={availableSortOrders}
            activeSortOrder={activeSortOrder}
            onSelectSortOrder={onSelectSortOrder}
            touchTarget={isMobile}
        />
    ) : null;
    // При известном фильтре сброс доступен и во время загрузки: поздняя
    // вставка первого чипа сдвигала всю мобильную ленту (#3398).
    const showResetChip = !searchActive && filtersActive;

    // На телефоне заголовок с количеством живёт в начале прокручиваемого списка,
    // а не в липкой шапке: шапка обязана укладываться в ~20% вьюпорта.
    const titleBlock = (
        <View
            style={isMobile ? styles.mobileTitleRow : [
                styles.contentTitleBlock,
                filtersActive && styles.filteredContentTitleBlock,
            ]}
            testID={isMobile ? 'quests-mobile-title' : undefined}
            // #3870: первый кадр (узкая разметка до гидратации) узнаёт по метке
            // двухэтажный ряд среза — `app/global.css`, «Quests catalog hydration layout».
            {...(isMobile ? webDataSetProps({ questsTitleStacked: filtersActive }) : null)}
        >
            <Text
                style={styles.contentTitle}
                numberOfLines={2}
                accessibilityRole="header"
                {...({ 'aria-level': 1 } as Record<string, unknown>)}
                testID="quests-content-title"
            >
                {contentTitleText}
            </Text>
            <View style={styles.contentCountRow} testID="quests-count-row">
                {!dataLoaded && (
                    <QuestsCountPlaceholder
                        styles={styles}
                        // Чип резервируется только для полного каталога: там он есть всегда, а в
                        // срезе города или фильтра прохождений может не набраться.
                        withSortChip={!isMobile && selectedCityId === ALL_QUESTS_ID && !isMapAreaActive}
                        count={catalogTotal}
                    />
                )}
                {dataLoaded && <Text style={styles.contentCount} numberOfLines={Platform.OS === 'web' && !isMobile ? 1 : undefined}>{countText}</Text>}
                {!isMobile && showResetChip && (
                    <Pressable
                        style={styles.resetFiltersChip}
                        onPress={onResetFilters}
                        accessibilityRole="button"
                        accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.sbrosit_filtry_i_pokazat_vse_kvesty_79d935b0')}
                        hitSlop={8}
                        testID="quests-reset-filters"
                    >
                        <Feather name="x" size={14} color={colors.primary} />
                        <Text style={styles.resetFiltersChipText}>{i18nT('quests:screens.tabs.QuestsContentPanel.vse_kvesty_1c003efd')}</Text>
                    </Pressable>
                )}
                {!isMobile && sortChips ? (
                    <View style={styles.sortChipSlot} testID="quests-sort-slot">{sortChips}</View>
                ) : null}
            </View>
        </View>
    );

    const clearSearch = useCallback(() => onSearchChange(''), [onSearchChange]);
    const searchInputRef = useRef<TextInputInstance | null>(null);
    const focusSearch = useCallback(() => searchInputRef.current?.focus(), []);

    const searchField = (
    <View style={[styles.searchRow, usesFilterDrawer && !isMobile && styles.tabletFilterSearch]} testID="quests-search-row">
        <Feather name="search" size={16} color={colors.textMuted} />
        <TextInput
            ref={searchInputRef}
            {...searchInputAccessibilityProps()}
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={onSearchChange}
            placeholder={i18nT('quests:screens.tabs.QuestsContentPanel.poisk_po_nazvaniyu_gorodu_ili_syuzhetu_cb3eef48')}
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            clearButtonMode="never"
            accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.poisk_kvestov_po_nazvaniyu_gorodu_ili_syuzhe_8ff547ba')}
            testID="quests-search-input"
        />
        {searchActive && (
            <Pressable
                style={styles.searchClearBtn}
                onPress={clearSearch}
                accessibilityRole="button"
                accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.ochistit_poisk_c6fc5f29')}
                hitSlop={8}
                testID="quests-search-clear"
            >
                <Feather name="x" size={16} color={colors.textMuted} />
            </Pressable>
        )}
    </View>
    );

    const contentHeader = isMobile ? (
        <QuestsMobileToolbar
            styles={styles}
            colors={colors}
            searchField={searchField}
            sortChips={sortChips}
            viewMode={viewMode}
            onToggleViewMode={onToggleViewMode}
            onOpenFilterDrawer={onOpenFilterDrawer}
            selectedCityId={placeId}
            selectedSliceId={sliceId}
            kidsFilterId={kidsFilterId}
            bikeFilterId={bikeFilterId}
            nearbyId={nearbyId}
            onShowKids={onShowKids}
            onShowBike={onShowBike}
            themeChips={themeChips}
            onShowTheme={onShowTheme}
            onShowNearby={onShowNearby}
            geoRequesting={geoRequesting}
            showResetChip={showResetChip}
            showPrintableScenario={showSeoContent}
            onResetFilters={onResetFilters}
        />
    ) : (
        <View style={styles.contentHeader} testID="quests-content-header">
            {titleBlock}
            {usesFilterDrawer ? (
                <View style={styles.tabletFilterToolbar}>
                    <View style={styles.mobileSearchSlot}>{searchField}</View>
                    <QuestFilterToolbarActions {...{ styles, colors, viewMode, onToggleViewMode, onOpenFilterDrawer }} />
                </View>
            ) : searchField}
        </View>
    );
    const mobileTitleBlock = isMobile ? titleBlock : null;
    const conditionCount = conditions ? countQuestCatalogConditions(conditions) : 0;
    const showConditions = conditionCount >= 2;
    const conditionsRow = conditions && showConditions ? (
        <Suspense fallback={null}>
            <QuestsActiveConditions model={conditions} styles={styles} colors={colors} />
        </Suspense>
    ) : null;

    const geoFailureNotice = (
        <QuestGeoFailureNotice
            message={geoMessage ?? ''}
            failed={geoFailed}
            usesFilterDrawer={Boolean(usesFilterDrawer)}
            styles={styles}
            colors={colors}
            onFocusSearch={focusSearch}
            onOpenFilterDrawer={onOpenFilterDrawer}
        />
    );
    const geoMessageBlock = geoMessage || geoFailed ? (
        <QuestGeoChunkBoundary fallback={geoFailureNotice}>
            <Suspense fallback={null}>
                <QuestsGeoMessage message={geoMessage ?? ''} failed={geoFailed} usesFilterDrawer={usesFilterDrawer} styles={styles}
                    colors={colors} onFocusSearch={focusSearch} onOpenFilterDrawer={onOpenFilterDrawer} />
            </Suspense>
        </QuestGeoChunkBoundary>
    ) : null;

    // Сетка web и native FlatList используют одни пустые/загрузочные состояния.
    // На native они остаются в ListEmptyComponent: корень списка и поле поиска
    // не перемонтируются, когда поиск сужает выдачу до нуля.
    // Пустые состояния и сбой поиска — ленивый чанк (#3379): все они клиентские.
    const emptyStates = routeProofUnavailable || retrySearch || (dataLoaded && (questsAll.length === 0 || searchApproximate || (!searchActive && !selectedCityId))) ? (
        <Suspense fallback={searchApproximate ? <View style={QUEST_REQUEST_ROW_STYLE} /> : null}>
            <QuestsCatalogEmptyStates
                styles={styles}
                retrySearch={retrySearch}
                routeProofUnavailable={routeProofUnavailable}
                retryRouteProof={retryRouteProof}
                searchActive={searchActive}
                empty={questsAll.length === 0}
                isMapAreaActive={isMapAreaActive}
                nearbyWithLocation={placeId === nearbyId && !!userLoc}
                citySelected={!!selectedCityId}
                completedSlice={selectedCityId === COMPLETED_FILTER_ID}
                conditions={conditions}
                searchTotal={searchTotal}
                searchApproximate={searchApproximate}
                combinedConditions={(facetsActive || showConditions) && !(placeId === nearbyId && !userLoc)}
                isMobile={isMobile}
                onClearSearch={clearSearch}
                onResetFilters={onResetFilters}
            />
        </Suspense>
    ) : null;
    const listEmptyContent = (
        <>
            {emptyStates}

            {!searchActive && !isMapAreaActive && placeId === nearbyId && !userLoc && geoRequesting && dataLoaded && (
                <View style={styles.mapLoading} testID="quests-nearby-loading">
                    <ActivityIndicator color={colors.primary} />
                </View>
            )}

            {!dataLoaded && !routeProofUnavailable && <QuestsGridSkeleton styles={styles} radius={radiiLg} />}
        </>
    );

    const inner = (
        <>
            {contentHeader}

            {mobileTitleBlock}

            {Platform.OS === 'web' ? (
                <View testID="quests-active-conditions-slot" {...webDataSetProps({ conditionsActive: showConditions })}>
                    {conditionsRow}
                </View>
            ) : conditionsRow}

            {facetsSlot}
            {noticeSlot}

            <View
                style={[styles.contentBody, viewMode === 'map' && isMobile && styles.contentBodyMap]}
                testID="quests-content-body"
                {...SCREEN_CONTENT_FIRST_PROPS}
            >
                {geoMessageBlock}

                <QuestPageColumns>
                {viewMode === 'map' ? (routeProofUnavailable || retrySearch ? emptyStates : (
                    <View style={styles.mapSection}>
                        <Suspense fallback={<View style={styles.mapLoading}><ActivityIndicator color={colors.primary} /></View>}>
                            {mapSlot}
                        </Suspense>
                    </View>
                )) : (
                    <>
                        {searchActive ? null : introSlot}

                        {listEmptyContent}

                        {dataLoaded && questsAll.length > 0 && (
                            <View ref={questsGridRef} style={styles.questsGrid} onLayout={onGridLayout} testID="quests-grid">
                                {visibleQuests.map((quest, index) => (
                                    <QuestCard
                                        key={quest.id}
                                        clientOnly
                                        styles={styles}
                                        cityId={getQuestCityId(quest)}
                                        quest={quest}
                                        nearby={placeId === nearbyId && !!userLoc && !isMapAreaActive}
                                        approximateDistance={getQuestLocationQuality(userLoc?.accuracyMeters) !== 'precise'}
                                        cardWidth={gridCardWidth}
                                        index={index}
                                        onOpen={onQuestOpen}
                                    />
                                ))}
                            </View>
                        )}

                        {dataLoaded && questsAll.length > QUEST_GRID_PAGE_SIZE && (
                            <Suspense fallback={null}>
                                <QuestsShowMore
                                    visibleCount={visibleCount}
                                    total={questsAll.length}
                                    pageSize={QUEST_GRID_PAGE_SIZE}
                                    onReveal={setVisibleCount}
                                    gridRef={questsGridRef}
                                    fullWidth={isMobile}
                                />
                            </Suspense>
                        )}

                        {/* #4278: под выдачей среза «С детьми» — вход в игры в дорогу (только web). */}
                        {Platform.OS === 'web' && dataLoaded && !searchActive && selectedCityId === kidsFilterId ? (
                            <Suspense fallback={null}>
                                <QuestsKidsGamesLine />
                            </Suspense>
                        ) : null}

                        {/* Keep the complete catalog guide in HTML, but let
                            visitors choose a quest before reading the guide. */}
                        {seoIntroSlot}
                        {seoFaqSlot}

                        {searchActive ? null : footerSlot}
                    </>
                )}
                </QuestPageColumns>
            </View>
        </>
    );

    if (Platform.OS !== 'web' && isMobile && viewMode === 'list') {
        return (
            <View style={styles.content} testID="quests-content">
                {contentHeader}
                <QuestsNativeList
                    styles={styles}
                    data={dataLoaded ? questsAll : []}
                    getQuestCityId={getQuestCityId}
                    nearby={placeId === nearbyId && !!userLoc && !isMapAreaActive}
                    approximateDistance={getQuestLocationQuality(userLoc?.accuracyMeters) !== 'precise'}
                    cardWidth={questCardWidth}
                    onQuestOpen={onQuestOpen}
                    header={
                        <>
                            {mobileTitleBlock}
                            {conditionsRow}
                            {geoMessageBlock}
                            {searchActive ? null : introSlot}
                            {searchApproximate && questsAll.length > 0 ? emptyStates : null}
                        </>
                    }
                    footer={<>{seoIntroSlot}{seoFaqSlot}{searchActive ? null : footerSlot}</>}
                    empty={listEmptyContent}
                    scrollResetKey={catalogConditionsKey}
                />
            </View>
        );
    }

    // На native в режиме карты НЕ оборачиваем в ScrollView: WebView-Leaflet
    // (scrollEnabled) внутри вертикального ScrollView перехватывает жест, из-за
    // чего шапка с тоглом «список ↔ карта» становилась недосягаема — переключение
    // обратно на список не срабатывало (F-10). Карта живёт фиксированным блоком,
    // шапка с тоглом всегда сверху и кликабельна.
    if (Platform.OS !== 'web' && isMobile && viewMode === 'map') {
        return <View style={[styles.content, { flex: 1 }]} testID="quests-content">{inner}</View>;
    }

    return (
        <ScrollView
            ref={contentScrollRef}
            style={styles.content}
            contentContainerStyle={{ flexGrow: 1 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onScroll={handleGridScroll}
            scrollEventThrottle={QUEST_GRID_SCROLL_THROTTLE}
            testID="quests-content"
        >
            {inner}
        </ScrollView>
    );
}

/**
 * #1826: Done gate требует границу мемоизации и здесь. Во время набора она
 * ничего не отбивает (`searchQuery` меняется на каждый символ — так и должно
 * быть, поле обязано оставаться мгновенным), но снимает лишние проходы по
 * панели на посторонних рендерах экрана: геолокация, фокус, тема.
 */
export default memo(QuestsContentPanel)

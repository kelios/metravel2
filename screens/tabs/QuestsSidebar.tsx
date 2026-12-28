import { memo, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import { useScrollBottomPadding } from '@/components/layout/bottomChromeInset';
import NavigationIcon from '@/components/layout/NavigationIcon';
import CatalogFilterCloseButton from '@/components/layout/CatalogFilterCloseButton';
import type { NavigationIconName } from '@/constants/navigationIcons';
import type { ThemedColors } from '@/hooks/useTheme';

import type { City, NearbyCity, QuestThemeEntry } from './questsShared';
import { pluralizeQuest } from './questsShared';
import { COMPLETED_BY_OTHERS_FILTER_ID, COMPLETED_FILTER_ID, REVIEWED_FILTER_ID, UNCOMPLETED_FILTER_ID } from './QuestsScreen.helpers';
import { countQuestCountry, OTHER_COUNTRY_CODE } from './useQuestCountrySelection';
import { toCountrySelectionId } from '@/utils/questCatalogSelection';
import { getQuestThemeDefinitionById } from '@/utils/questThemeRegistry';
import { translate as i18nT } from '@/i18n'
import { webTitleRef } from '@/utils/webProps'
import { getQuestsSidebarStyles, type QuestsSidebarStyles } from './QuestsSidebar.styles';
import { getQuestCatalogSidebarGeometry } from './QuestsStyleMetrics';
import QuestRouteFilterControls from './QuestRouteFilterControls';

const EMPTY_THEMES: QuestThemeEntry[] = [];
const isSecondaryTheme = (entry: QuestThemeEntry) => getQuestThemeDefinitionById(entry.id)?.secondary === true;

type SidebarActionButtonProps = {
    styles: QuestsSidebarStyles;
    colors: ThemedColors;
    isMobile: boolean;
    icon: NavigationIconName;
    label: string;
    active?: boolean;
    disabled?: boolean;
    onPress: () => void;
    accessibilityLabel: string;
    accessibilityState?: Record<string, boolean>;
    testID?: string;
    labelAlign?: 'start' | 'end';
};

// Иконка-действие в шапке сайдбара. На мобильном — квадратная icon-only кнопка
// (подпись только в accessibilityLabel/title). На вебе — та же квадратная
// кнопка, а подпись при наведении всплывает отдельным чипом ПОД ней: чип
// абсолютный и не трогает раскладку ряда, поэтому кнопка не меняет размер и не
// может уехать из-под курсора (иначе hover сбрасывался бы и кнопка дёргалась).
function SidebarActionButton({
    styles,
    colors,
    isMobile,
    icon,
    label,
    active = false,
    disabled = false,
    onPress,
    accessibilityLabel,
    accessibilityState,
    testID,
    labelAlign = 'start',
}: SidebarActionButtonProps) {
    const [hovered, setHovered] = useState(false);
    const iconColor = active ? colors.textOnPrimary : colors.text;

    if (isMobile) {
        return (
            <Pressable
                ref={webTitleRef(label)}
                style={[
                    styles.sidebarActionIconBtn,
                    active && styles.sidebarActionIconBtnActive,
                    disabled && styles.sidebarActionIconBtnDisabled,
                ]}
                onPress={onPress}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel}
                accessibilityState={accessibilityState}
                testID={testID}
            >
                <NavigationIcon name={icon} size={18} color={iconColor} />
            </Pressable>
        );
    }

    const isOpen = hovered && !disabled;
    // Чип-подсказка — только web-аффорданс наведения: скрыт он лишь веб-стилем
    // `opacity: 0` (QuestsSidebar.styles.ts), а на native iPad (не-overlay ширина)
    // абсолютные чипы всех кнопок рисовались всегда и налезали друг на друга
    // («Показ… Рядом Д… Развернуть все»). На native подпись остаётся в
    // accessibilityLabel, как у icon-only кнопки мобильной ветки.
    const showHoverLabel = Platform.OS === 'web';
    return (
        <Pressable
            style={[
                styles.sidebarActionPill,
                active && styles.sidebarActionPillActive,
                disabled && styles.sidebarActionIconBtnDisabled,
            ]}
            onPress={onPress}
            disabled={disabled}
            onHoverIn={() => setHovered(true)}
            onHoverOut={() => setHovered(false)}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={accessibilityState}
            testID={testID}
        >
            <NavigationIcon name={icon} size={18} color={iconColor} />
            {showHoverLabel && (
                <View
                    pointerEvents="none"
                    style={[
                        styles.sidebarActionPillLabelWrap,
                        labelAlign === 'end'
                            ? styles.sidebarActionPillLabelWrapEnd
                            : styles.sidebarActionPillLabelWrapStart,
                        isOpen && styles.sidebarActionPillLabelWrapOpen,
                    ]}
                >
                    <Text numberOfLines={1} style={styles.sidebarActionPillLabel}>
                        {label}
                    </Text>
                </View>
            )}
        </Pressable>
    );
}

type SidebarFilterRowProps = {
    styles: QuestsSidebarStyles;
    colors: ThemedColors;
    iconSize: number;
    icon: NavigationIconName;
    label: string;
    count?: number;
    active: boolean;
    onPress: () => void;
    accessibilityLabel: string;
    testID?: string;
};

// Строка выбора в списке сайдбара: виртуальный срез (отзывы, прохождения),
// город и «Все квесты страны» — одна разметка с собственной иконкой, иначе
// строки разъезжались бы в разметке и состояниях. Выбор — toggle-кнопка:
// `accessibilityState` react-native-web в ARIA не переводит, поэтому состояние
// объявляет прямой `aria-pressed` (та же причина, что у `components/ui/Chip.tsx`).
function SidebarFilterRow({
    styles,
    colors,
    iconSize,
    icon,
    label,
    count,
    active,
    onPress,
    accessibilityLabel,
    testID,
}: SidebarFilterRowProps) {
    return (
        <Pressable
            onPress={onPress}
            style={[styles.cityItem, active && styles.cityItemActive]}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ selected: active }}
            aria-pressed={active}
            testID={testID}
        >
            <View style={styles.cityItemLeft}>
                <View style={[styles.cityItemIcon, active && styles.cityItemIconActive]}>
                    <NavigationIcon name={icon} size={iconSize} color={active ? colors.textOnPrimary : colors.textMuted} />
                </View>
                <Text style={[styles.cityItemText, active && styles.cityItemTextActive]}>
                    {label}
                </Text>
            </View>
            {count !== undefined && <View style={[styles.cityItemCount, active && styles.cityItemCountActive]}>
                <Text style={[styles.cityItemCountText, active && styles.cityItemCountTextActive]}>
                    {count}
                </Text>
            </View>}
        </Pressable>
    );
}

type CountryGroup = {
    code: string;
    name: string;
    cities: (City | NearbyCity)[];
};

type QuestsSidebarProps = {
    colors: ThemedColors;
    screenWidth: number;
    testID?: string;
    viewMode: 'list' | 'map';
    /** Место каталога: «Все», «Рядом», город или страна. */
    selectedCityId: string | null;
    /** #3605: подборка (дети, вело, тема, отзывы, личные срезы) — второе независимое условие. */
    selectedSliceId?: string | null;
    hasScopedPlace?: boolean;
    /**
     * Страна, в которой лежит активный выбор (её город или она целиком), — из
     * `useQuestCountrySelection`, того же вывода, что раскрывает страну выбора.
     */
    activeCountryCode: string | null;
    nearbyRequesting: boolean;
    nearbyId: string;
    kidsFilterId: string;
    bikeFilterId: string;
    /** Тематические подборки с квестами (#2377); пустой список — строк нет. */
    themes?: QuestThemeEntry[];
    /** Личные срезы каталога показываются только вошедшему игроку (#1791). */
    showCompletedFilter?: boolean;
    showCompletedByOthersFilter?: boolean;
    showUncompletedFilter?: boolean;
    areAllCountryGroupsCollapsed: boolean;
    collapsedCountryCodes: Record<string, boolean>;
    citiesByCountry: CountryGroup[];
    cityQuestCountById: Record<string, number>;
    /** Verified route counts have no authority while the live projection is unavailable. */
    countsAvailable?: boolean;
    spacingMd: number;
    onSelectCity: (id: string) => void;
    onSetViewMode: (mode: 'list' | 'map') => void;
    onToggleCountryGroup: (code: string) => void;
    onToggleAllCountryGroups: () => void;
    onCloseDrawer?: () => void;
    facetsSlot?: React.ReactNode;
    routeProofControls?: Omit<React.ComponentProps<typeof QuestRouteFilterControls>, 'styles'>;
};

function QuestsSidebar({
    colors,
    screenWidth,
    testID,
    viewMode,
    selectedCityId,
    selectedSliceId = null,
    hasScopedPlace = false,
    activeCountryCode,
    nearbyRequesting,
    nearbyId,
    kidsFilterId,
    bikeFilterId,
    themes = EMPTY_THEMES,
    showCompletedFilter = false,
    showCompletedByOthersFilter = false,
    showUncompletedFilter = false,
    areAllCountryGroupsCollapsed,
    collapsedCountryCodes,
    citiesByCountry,
    cityQuestCountById,
    countsAvailable = true,
    spacingMd,
    onSelectCity,
    onSetViewMode,
    onToggleCountryGroup,
    onToggleAllCountryGroups,
    onCloseDrawer,
    facetsSlot,
    routeProofControls,
}: QuestsSidebarProps) {
    const styles = useMemo(() => getQuestsSidebarStyles(colors, screenWidth), [colors, screenWidth]);
    const { overlay: isMobile } = getQuestCatalogSidebarGeometry(screenWidth);
    // На native и шторка, и колонка планшета доходят до низа экрана, а док лежит поверх.
    // На web низ панели уже `var(--mt-dock-h)`, второй резерв был бы двойным (#5402).
    const dockScrollPadding = useScrollBottomPadding(spacingMd);
    const listBottomPadding = Platform.OS === 'web' ? spacingMd : dockScrollPadding;
    const iconSize = isMobile ? 16 : 18;
    const hasCountryGroups = citiesByCountry.length > 0;
    const isNearbySelected = selectedCityId === nearbyId;
    const isSliceSelected = (id: string) => selectedSliceId === id || selectedCityId === id;
    const isKidsSelected = isSliceSelected(kidsFilterId);
    const isBikeSelected = isSliceSelected(bikeFilterId);
    const reviewedQuestCount = cityQuestCountById[REVIEWED_FILTER_ID] || 0;
    const isReviewedSelected = isSliceSelected(REVIEWED_FILTER_ID);
    const countLabel = (count: number) => countsAvailable ? pluralizeQuest(count) : i18nT('quests:routeProof.countsPending');
    const countValue = (count: number) => countsAvailable ? count : undefined;
    const completedQuestCount = cityQuestCountById[COMPLETED_FILTER_ID] || 0;
    const completedByOthersQuestCount = cityQuestCountById[COMPLETED_BY_OTHERS_FILTER_ID] || 0;
    const uncompletedQuestCount = cityQuestCountById[UNCOMPLETED_FILTER_ID] || 0;
    const isCompletedSelected = isSliceSelected(COMPLETED_FILTER_ID);
    const isCompletedByOthersSelected = isSliceSelected(COMPLETED_BY_OTHERS_FILTER_ID);
    const isUncompletedSelected = isSliceSelected(UNCOMPLETED_FILTER_ID);
    // Жанры и формат свёрнуты: десять строк подборок уводили бы страны за первый
    // экран шторки. Выбранная подборка держит группу раскрытой.
    const [secondaryThemesOpen, setSecondaryThemesOpen] = useState(false);
    const visibleThemes = themes.filter((entry) => (cityQuestCountById[entry.selectionId] || 0) > 0 || isSliceSelected(entry.selectionId));
    const secondaryThemes = visibleThemes.filter(isSecondaryTheme);
    const secondaryThemeSelected = secondaryThemes.some((entry) => isSliceSelected(entry.selectionId));
    const secondaryExpanded = secondaryThemesOpen || secondaryThemeSelected;
    const renderThemeRow = (entry: QuestThemeEntry) => {
        const count = cityQuestCountById[entry.selectionId] || 0;
        return (
            <SidebarFilterRow
                key={entry.selectionId}
                styles={styles}
                colors={colors}
                iconSize={iconSize}
                icon={entry.icon}
                label={entry.label}
                count={countValue(count)}
                active={isSliceSelected(entry.selectionId)}
                onPress={() => onSelectCity(entry.selectionId)}
                accessibilityLabel={i18nT('quests:screens.tabs.QuestsSidebar.themeA11y', { value1: entry.label, value2: countLabel(count) })}
                testID={`quests-sidebar-theme-${entry.id}`}
            />
        );
    };
    const mapActionActive = viewMode === 'map';
    const mapActionLabel = viewMode === 'map' ? i18nT('quests:screens.tabs.QuestsSidebar.pokazat_kvesty_spiskom_0029a3b3') : i18nT('quests:screens.tabs.QuestsSidebar.pokazat_kvesty_na_karte_d06a6df4');
    const toggleAllLabel = areAllCountryGroupsCollapsed ? i18nT('quests:screens.tabs.QuestsSidebar.razvernut_vse_strany_58a7fc2c') : i18nT('quests:screens.tabs.QuestsSidebar.svernut_vse_strany_ee35b08d');
    const nearbyQuestCount = cityQuestCountById[nearbyId];
    const nearbyAccessibilityLabel = countsAvailable && typeof nearbyQuestCount === 'number'
        ? i18nT('quests:screens.tabs.QuestsSidebar.ryadom_so_mnoy_value1_3b987cd8', { value1: pluralizeQuest(nearbyQuestCount) })
        : i18nT('quests:screens.tabs.QuestsSidebar.ryadom_so_mnoy_28d9b150');
    const title = i18nT('quests:screens.tabs.QuestsSidebar.priklyucheniya_32619ed3');
    const closeLabel = i18nT('quests:screens.tabs.QuestsSidebar.zakryt_menyu_8f129c26');
    const isWeb = Platform.OS === 'web';

    return (
        <View style={styles.sidebar} testID={testID}>
            <View style={styles.sidebarHeader}>
                <View style={styles.sidebarTitleRow}>
                    <Text accessibilityRole="header" aria-level={2} style={styles.sidebarTitle}>{title}</Text>
                    {onCloseDrawer && (isWeb ? (
                        <CatalogFilterCloseButton label={closeLabel} onPress={onCloseDrawer} />
                    ) : (
                        <Pressable
                            onPress={onCloseDrawer}
                            style={styles.sidebarCloseBtn}
                            accessibilityRole="button"
                            accessibilityLabel={closeLabel}
                            hitSlop={8}
                        >
                            <Feather name="x" size={20} color={colors.text} />
                        </Pressable>
                    ))}
                </View>
                <Text style={styles.sidebarSubtitle}>
                    {i18nT('quests:screens.tabs.QuestsSidebar.raskroy_tayny_gorodov_cherez_zagadki_i_legen_d6d8c5ad')}</Text>
                <View style={styles.sidebarActions}>
                    <SidebarActionButton
                        styles={styles}
                        colors={colors}
                        isMobile={isMobile}
                        icon={viewMode === 'map' ? 'list' : 'map'}
                        label={viewMode === 'map' ? i18nT('quests:screens.tabs.QuestsSidebar.pokazat_spiskom_b48809cc') : i18nT('quests:screens.tabs.QuestsSidebar.pokazat_na_karte_6180ef1d')}
                        active={mapActionActive}
                        onPress={() => onSetViewMode(viewMode === 'map' ? 'list' : 'map')}
                        accessibilityLabel={mapActionLabel}
                        accessibilityState={{ selected: mapActionActive }}
                        testID="quests-sidebar-toggle-view-mode"
                    />
                    <SidebarActionButton
                        styles={styles}
                        colors={colors}
                        isMobile={isMobile}
                        icon="navigation"
                        label={i18nT('quests:screens.tabs.QuestsSidebar.ryadom_so_mnoy_28d9b150')}
                        active={isNearbySelected}
                        disabled={nearbyRequesting}
                        onPress={() => onSelectCity(nearbyId)}
                        accessibilityLabel={nearbyAccessibilityLabel}
                        accessibilityState={{ selected: isNearbySelected, disabled: nearbyRequesting }}
                        testID="quests-sidebar-nearby-button"
                    />
                    <SidebarActionButton
                        styles={styles}
                        colors={colors}
                        isMobile={isMobile}
                        icon="smile"
                        label={i18nT('quests:screens.tabs.QuestsSidebar.dlya_detey_1655148c')}
                        active={isKidsSelected}
                        disabled={!isKidsSelected && countsAvailable && cityQuestCountById[kidsFilterId] === 0}
                        onPress={() => onSelectCity(kidsFilterId)}
                        accessibilityLabel={i18nT('quests:screens.tabs.QuestsSidebar.kvesty_dlya_detey_value1_29205187', { value1: countLabel(cityQuestCountById[kidsFilterId] || 0) })}
                        accessibilityState={{ selected: isKidsSelected, disabled: !isKidsSelected && countsAvailable && cityQuestCountById[kidsFilterId] === 0 }}
                        testID="quests-sidebar-kids-button"
                    />
                    <SidebarActionButton
                        styles={styles}
                        colors={colors}
                        isMobile={isMobile}
                        icon="bike"
                        label={i18nT('quests:screens.tabs.QuestsSidebar.veloLabel')}
                        active={isBikeSelected}
                        disabled={!isBikeSelected && countsAvailable && cityQuestCountById[bikeFilterId] === 0}
                        onPress={() => onSelectCity(bikeFilterId)}
                        accessibilityLabel={i18nT('quests:screens.tabs.QuestsSidebar.veloA11y', { value1: countLabel(cityQuestCountById[bikeFilterId] || 0) })}
                        accessibilityState={{ selected: isBikeSelected, disabled: !isBikeSelected && countsAvailable && cityQuestCountById[bikeFilterId] === 0 }}
                        testID="quests-sidebar-bike-button"
                        labelAlign="end"
                    />
                    <SidebarActionButton
                        styles={styles}
                        colors={colors}
                        isMobile={isMobile}
                        icon={areAllCountryGroupsCollapsed ? 'chevrons-down' : 'chevrons-up'}
                        label={areAllCountryGroupsCollapsed ? i18nT('quests:screens.tabs.QuestsSidebar.razvernut_vse_d7cac57a') : i18nT('quests:screens.tabs.QuestsSidebar.svernut_vse_c847c584')}
                        disabled={!hasCountryGroups}
                        onPress={onToggleAllCountryGroups}
                        accessibilityLabel={toggleAllLabel}
                        accessibilityState={{ expanded: !areAllCountryGroupsCollapsed, disabled: !hasCountryGroups }}
                        testID="quests-sidebar-toggle-all-countries"
                        labelAlign="end"
                    />
                </View>
            </View>

            <ScrollView
                style={styles.sidebarScroll}
                contentContainerStyle={{ paddingBottom: listBottomPadding }}
                showsVerticalScrollIndicator
                testID="quests-sidebar-scroll"
            >
                {facetsSlot}
                {routeProofControls && <View style={styles.cityListSection}><QuestRouteFilterControls styles={styles} {...routeProofControls} /></View>}
                {(reviewedQuestCount > 0 || isReviewedSelected) && (
                    <SidebarFilterRow
                        styles={styles}
                        colors={colors}
                        iconSize={iconSize}
                        icon="message-circle"
                        label={i18nT('quests:screens.tabs.QuestsSidebar.reviewedLabel')}
                        count={countValue(reviewedQuestCount)}
                        active={isReviewedSelected}
                        onPress={() => onSelectCity(REVIEWED_FILTER_ID)}
                        accessibilityLabel={i18nT('quests:screens.tabs.QuestsSidebar.reviewedA11y', { value1: countLabel(reviewedQuestCount) })}
                        testID="quests-sidebar-reviewed-button"
                    />
                )}
                {showCompletedFilter && (!hasScopedPlace || completedQuestCount > 0 || isCompletedSelected) && (
                    <SidebarFilterRow
                        styles={styles}
                        colors={colors}
                        iconSize={iconSize}
                        icon="check-circle"
                        label={i18nT('quests:screens.tabs.QuestsSidebar.completedLabel')}
                        count={countValue(completedQuestCount)}
                        active={isCompletedSelected}
                        onPress={() => onSelectCity(COMPLETED_FILTER_ID)}
                        accessibilityLabel={i18nT('quests:screens.tabs.QuestsSidebar.completedA11y', { value1: countLabel(completedQuestCount) })}
                        testID="quests-sidebar-completed-button"
                    />
                )}
                {showCompletedByOthersFilter && (!hasScopedPlace || completedByOthersQuestCount > 0 || isCompletedByOthersSelected) && (
                    <SidebarFilterRow
                        styles={styles}
                        colors={colors}
                        iconSize={iconSize}
                        icon="users"
                        label={i18nT('quests:screens.tabs.QuestsSidebar.completedByOthersLabel')}
                        count={countValue(completedByOthersQuestCount)}
                        active={isCompletedByOthersSelected}
                        onPress={() => onSelectCity(COMPLETED_BY_OTHERS_FILTER_ID)}
                        accessibilityLabel={i18nT('quests:screens.tabs.QuestsSidebar.completedByOthersA11y', { value1: countLabel(completedByOthersQuestCount) })}
                        testID="quests-sidebar-completed-by-others-button"
                    />
                )}
                {showUncompletedFilter && (!hasScopedPlace || uncompletedQuestCount > 0 || isUncompletedSelected) && (
                    <SidebarFilterRow
                        styles={styles}
                        colors={colors}
                        iconSize={iconSize}
                        icon="circle"
                        label={i18nT('quests:screens.tabs.QuestsSidebar.uncompletedLabel')}
                        count={countValue(uncompletedQuestCount)}
                        active={isUncompletedSelected}
                        onPress={() => onSelectCity(UNCOMPLETED_FILTER_ID)}
                        accessibilityLabel={i18nT('quests:screens.tabs.QuestsSidebar.uncompletedA11y', { value1: countLabel(uncompletedQuestCount) })}
                        testID="quests-sidebar-uncompleted-button"
                    />
                )}
                {visibleThemes.filter((entry) => !isSecondaryTheme(entry)).map(renderThemeRow)}
                {secondaryThemes.length > 0 && (
                    <View style={styles.countryList}>
                        <Pressable
                            onPress={() => setSecondaryThemesOpen(!secondaryExpanded)}
                            disabled={secondaryThemeSelected}
                            style={styles.countryHeader}
                            accessibilityRole="button"
                            accessibilityLabel={i18nT('quests:screens.tabs.QuestsSidebar.secondaryThemes')}
                            accessibilityState={{ expanded: secondaryExpanded, disabled: secondaryThemeSelected }}
                            aria-expanded={secondaryExpanded}
                            testID="quests-sidebar-secondary-themes"
                        >
                            <View style={styles.countryLabelPress}>
                                <Text style={styles.countryLabel} numberOfLines={1}>
                                    {i18nT('quests:screens.tabs.QuestsSidebar.secondaryThemes')}
                                </Text>
                            </View>
                            <View style={styles.countryHeaderActions}>
                                <Feather name={secondaryExpanded ? 'chevron-down' : 'chevron-right'} size={16} color={colors.textMuted} />
                            </View>
                        </Pressable>
                        {secondaryExpanded && secondaryThemes.map(renderThemeRow)}
                    </View>
                )}
                <View style={styles.countryList}>
                    {citiesByCountry.map((group) => {
                        const isCollapsed = collapsedCountryCodes[group.code] ?? true;
                        const countryQuestCount = countQuestCountry(group, cityQuestCountById);
                        const countryQuestLabel = countLabel(countryQuestCount);
                        const countrySelectionId = toCountrySelectionId(group.code);
                        const isCountrySelected = selectedCityId === countrySelectionId;
                        // Строка страны только раскрывает и сворачивает; обзор страны — первым пунктом
                        // списка (паттерн аккордеон-навигации). У страны из одного города этот город и
                        // есть вся страна, а у сборной группы без кода страны «всей страны» нет.
                        const showAllCountryItem = group.code !== OTHER_COUNTRY_CODE && group.cities.length > 1;
                        // После сворачивания выбор внутри страны иначе не виден.
                        const showActiveMarker = isCollapsed && activeCountryCode === group.code;
                        // #3607: one whole phrase per state — a verb glued to «группу» and a
                        // country name cannot agree in Polish (or any locale with cases).
                        const collapseLabelParams = { value1: group.name || group.code, value2: countryQuestLabel };
                        const collapseLabel = isCollapsed
                            ? i18nT('quests:screens.tabs.QuestsSidebar.showCountryQuests', collapseLabelParams)
                            : i18nT('quests:screens.tabs.QuestsSidebar.hideCountryQuests', collapseLabelParams);
                        return (
                            <View key={group.code} style={styles.cityListSection}>
                                <Pressable
                                    onPress={() => onToggleCountryGroup(group.code)}
                                    style={styles.countryHeader}
                                    accessibilityRole="button"
                                    accessibilityLabel={showActiveMarker
                                        ? i18nT('quests:screens.tabs.QuestsSidebar.countryHasSelection', { value1: collapseLabel })
                                        : collapseLabel}
                                    accessibilityState={{ expanded: !isCollapsed }}
                                    aria-expanded={!isCollapsed}
                                    testID={`quests-country-toggle-${group.code}`}
                                >
                                    <View style={styles.countryLabelPress}>
                                        <Text style={[styles.countryLabel, showActiveMarker && styles.countryLabelActive]} numberOfLines={1}>
                                            {group.name}
                                        </Text>
                                    </View>
                                    <View style={styles.countryHeaderActions}>
                                        {showActiveMarker && (
                                            <View style={styles.countryActiveDot} testID={`quests-country-active-${group.code}`} />
                                        )}
                                        {countsAvailable && <Text style={styles.countryCount}>{countryQuestLabel}</Text>}
                                        <Feather
                                            name={isCollapsed ? 'chevron-right' : 'chevron-down'}
                                            size={16}
                                            color={colors.textMuted}
                                        />
                                    </View>
                                </Pressable>
                                {!isCollapsed && showAllCountryItem && (
                                    <SidebarFilterRow
                                        styles={styles}
                                        colors={colors}
                                        iconSize={iconSize}
                                        label={i18nT('quests:screens.tabs.QuestsSidebar.countryAllQuests')}
                                        count={countValue(countryQuestCount)}
                                        active={isCountrySelected}
                                        icon="globe"
                                        accessibilityLabel={i18nT('quests:screens.tabs.QuestsSidebar.countryLandingA11y', { value1: group.name || group.code, value2: countryQuestLabel })}
                                        testID={`quests-country-all-${group.code}`}
                                        onPress={() => onSelectCity(countrySelectionId)}
                                    />
                                )}
                                {!isCollapsed && group.cities.map((city) => {
                                    const count = cityQuestCountById[city.id] || 0;
                                    const isActive = selectedCityId === city.id;
                                    return (
                                        <SidebarFilterRow
                                            key={city.id}
                                            styles={styles}
                                            colors={colors}
                                            iconSize={iconSize}
                                            label={city.name}
                                            count={countValue(count)}
                                            active={isActive}
                                            icon={isActive ? 'compass' : 'map-pin'}
                                            accessibilityLabel={`${city.name}, ${countLabel(count)}`}
                                            onPress={() => onSelectCity(city.id)}
                                        />
                                    );
                                })}
                            </View>
                        );
                    })}
                </View>
            </ScrollView>
        </View>
    );
}

/**
 * #1826: сайдбар не зависит от строки поиска, но перерисовывался на каждое
 * нажатие вместе со всем экраном. Пропсы приходят из мемоизированных значений
 * экрана, поэтому граница мемоизации здесь действительно держит.
 */
export default memo(QuestsSidebar)

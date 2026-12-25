import { useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import Feather from '@expo/vector-icons/Feather';

import LinkPressable from '@/components/ui/LinkPressable';
import NavigationIcon from '@/components/layout/NavigationIcon';
import { QUEST_PUBLIC_NAV_LAYOUT } from '@/components/quests/questPageColumnsLayout';
import { translate as i18nT } from '@/i18n';
import { webTitleRef } from '@/utils/webProps';
import { breakpointLayoutProps } from '@/utils/breakpointLayout';
import { sendAnalyticsEvent } from '@/utils/analytics';
import type { QuestThemeEntry } from './questsShared';

const EMPTY_THEMES: QuestThemeEntry[] = [];

/**
 * Липкая шапка каталога квестов на телефоне.
 *
 * Правило проекта: фиксированная шапка на мобильном не выше ~20% вьюпорта
 * (390×844 → низ не ниже 169px вместе с глобальной шапкой 64px). Прежняя
 * компоновка — заголовок в две строки, пять квадратных кнопок, чипы в два ряда
 * и поиск — занимала 201px, низ уезжал на 265px. Здесь в шапке остаются только
 * два ряда:
 *
 * 1. поиск + «карта/список» + «выбрать город» — действия, нужные в любой точке
 *    прокрутки;
 * 2. горизонтальная лента чипов: «Рядом со мной», сброс, «Для детей», подборки
 *    («для кого квест» раньше жанров), «Вело» и порядок каталога. Подпись видна
 *    прямо на чипе — раньше «детские», «вело» и «рядом» были безымянными
 *    иконками, которые угадывались только по `accessibilityLabel`.
 *
 * Заголовок с количеством квестов уходит в начало списка (`QuestsContentPanel`)
 * и прокручивается вместе с ним.
 */

type QuestsMobileToolbarProps = {
    styles: any;
    colors: any;
    searchField: ReactNode;
    sortChips: ReactNode;
    viewMode: 'list' | 'map';
    onToggleViewMode: () => void;
    onOpenFilterDrawer: () => void;
    selectedCityId: string | null;
    /** #3605: подборка — отдельное условие рядом с местом. */
    selectedSliceId?: string | null;
    kidsFilterId: string;
    bikeFilterId: string;
    nearbyId: string;
    onShowKids: () => void;
    onShowBike: () => void;
    /** Чипы тематических подборок (#2377): только темы с квестами. */
    themeChips?: QuestThemeEntry[];
    onShowTheme?: (selectionId: string) => void;
    onShowNearby: () => void;
    geoRequesting: boolean;
    showResetChip: boolean;
    showPrintableScenario?: boolean;
    onResetFilters: () => void;
};

type ToolbarChipProps = {
    styles: any;
    icon: ReactNode;
    label: string;
    onPress: () => void;
    accessibilityLabel: string;
    testID: string;
    active?: boolean;
    disabled?: boolean;
};

export function QuestFilterToolbarActions({ styles, colors, viewMode, onToggleViewMode, onOpenFilterDrawer }: Pick<
    QuestsMobileToolbarProps, 'styles' | 'colors' | 'viewMode' | 'onToggleViewMode' | 'onOpenFilterDrawer'
>) {
    const viewLabel = viewMode === 'map'
        ? i18nT('quests:screens.tabs.QuestsContentPanel.pokazat_spisok_kvestov_a0806030')
        : i18nT('quests:screens.tabs.QuestsContentPanel.pokazat_kvesty_na_karte_afca9878');
    const filtersLabel = i18nT('home:components.mainPage.StickySearchBar.otkryt_filtry_8dcfd76a');
    return (
        <View {...breakpointLayoutProps(QUEST_PUBLIC_NAV_LAYOUT, 'catalogToolbar')} style={styles.headerToggleRow} testID="quests-mobile-controls">
            <Pressable
                style={[styles.headerIconBtn, viewMode === 'map' && styles.headerIconBtnActive]}
                onPress={onToggleViewMode}
                accessibilityRole="button"
                accessibilityLabel={viewLabel}
                ref={webTitleRef(viewLabel)}
                testID="quests-toggle-view-mode"
            >
                <Feather name={viewMode === 'map' ? 'list' : 'map'} size={18} color={viewMode === 'map' ? colors.textOnPrimary : colors.text} />
            </Pressable>
            <Pressable
                style={styles.headerIconBtn}
                onPress={onOpenFilterDrawer}
                accessibilityRole="button"
                accessibilityLabel={filtersLabel}
                ref={webTitleRef(filtersLabel)}
                testID="quests-open-filters"
            >
                <Feather name="filter" size={18} color={colors.text} />
            </Pressable>
        </View>
    );
}

/**
 * Чип ленты: прозрачная зона касания 44px, внутри — пилюля 32px. `hitSlop`
 * не годится: RN-web Pressable его не поддерживает, и на mobile web касание
 * сжималось бы до видимой пилюли.
 */
function ToolbarChip({
    styles,
    icon,
    label,
    onPress,
    accessibilityLabel,
    testID,
    active = false,
    disabled = false,
}: ToolbarChipProps) {
    return (
        <Pressable
            style={styles.mobileChipHit}
            onPress={onPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ selected: active, disabled }}
            testID={testID}
        >
            <View style={[styles.sortChip, active && styles.sortChipActive, disabled && styles.headerIconBtnDisabled]}>
                {icon}
                <Text style={[styles.sortChipText, active && styles.sortChipTextActive]}>{label}</Text>
            </View>
        </Pressable>
    );
}

function QuestsMobileToolbar({
    styles,
    colors,
    searchField,
    sortChips,
    viewMode,
    onToggleViewMode,
    onOpenFilterDrawer,
    selectedCityId,
    selectedSliceId = null,
    kidsFilterId,
    bikeFilterId,
    nearbyId,
    onShowKids,
    onShowBike,
    themeChips = EMPTY_THEMES,
    onShowTheme = () => {},
    onShowNearby,
    geoRequesting,
    showResetChip,
    showPrintableScenario = false,
    onResetFilters,
}: QuestsMobileToolbarProps) {
    const scroller = useRef<ScrollViewInstance>(null);
    const [viewportWidth, setViewportWidth] = useState(0);
    const [chipWidth, setChipWidth] = useState(0);
    const [chipOffset, setChipOffset] = useState(0);
    const web = Platform.OS === 'web';
    const hasMoreChips = web && viewportWidth > 0 && chipWidth > viewportWidth + 1;
    const atEnd = chipOffset + viewportWidth >= chipWidth - 1;

    const kidsActive = (selectedSliceId ?? selectedCityId) === kidsFilterId;
    const bikeActive = (selectedSliceId ?? selectedCityId) === bikeFilterId;
    const nearbyActive = selectedCityId === nearbyId;
    const chipIconColor = (active: boolean) => (active ? colors.textOnPrimary : colors.primary);

    return (
        <View style={styles.contentHeader} testID="quests-content-header">
            <View style={styles.mobileToolbarRow} testID="quests-mobile-toolbar-row">
                <View style={styles.mobileSearchSlot}>{searchField}</View>
                <QuestFilterToolbarActions {...{ styles, colors, viewMode, onToggleViewMode, onOpenFilterDrawer }} />
            </View>

            <View style={web ? styles.mobileChipRow : undefined}>
            <ScrollView
                ref={scroller}
                horizontal
                onLayout={web ? (event) => setViewportWidth(event.nativeEvent.layout.width) : undefined}
                onContentSizeChange={web ? (width) => setChipWidth(width) : undefined}
                onScroll={web ? (event) => setChipOffset(event.nativeEvent.contentOffset.x) : undefined}
                onFocus={web ? ({ target }) => {
                    const chip = target as unknown as HTMLElement;
                    if (chip.matches?.(':focus-visible')) {
                        chip.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
                    }
                } : undefined}
                scrollEventThrottle={32}
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={web ? styles.mobileChipScroller : styles.mobileChipScrollerNative}
                contentContainerStyle={styles.mobileChipScrollerContent}
                testID="quests-mobile-chips"
            >
                {/* Первым всегда: сброс встаёт после него, чтобы чип не уезжал из-под пальца. */}
                <ToolbarChip
                    styles={styles}
                    active={nearbyActive}
                    disabled={geoRequesting}
                    icon={<Feather name="navigation" size={14} color={chipIconColor(nearbyActive)} />}
                    label={i18nT('quests:screens.tabs.QuestsSidebar.ryadom_so_mnoy_28d9b150')}
                    onPress={onShowNearby}
                    accessibilityLabel={geoRequesting ? i18nT('quests:screens.tabs.QuestsContentPanel.ischem_kvesty_ryadom_so_mnoy_f5a72f30') : i18nT('quests:screens.tabs.QuestsContentPanel.pokazat_kvesty_ryadom_so_mnoy_d7a7ee55')}
                    testID="quests-show-nearby"
                />
                {showResetChip && (
                    <ToolbarChip
                        styles={styles}
                        icon={<Feather name="x" size={14} color={colors.primary} />}
                        label={i18nT('quests:screens.tabs.QuestsContentPanel.vse_kvesty_1c003efd')}
                        onPress={onResetFilters}
                        accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.sbrosit_filtry_i_pokazat_vse_kvesty_79d935b0')}
                        testID="quests-reset-filters"
                    />
                )}
                <ToolbarChip
                    styles={styles}
                    active={kidsActive}
                    icon={<Feather name="smile" size={14} color={chipIconColor(kidsActive)} />}
                    label={i18nT('quests:screens.tabs.QuestsSidebar.dlya_detey_1655148c')}
                    onPress={onShowKids}
                    accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.pokazat_kvesty_dlya_detey_dd437d45')}
                    testID="quests-show-kids"
                />
                {themeChips.map((entry) => {
                    const active = (selectedSliceId ?? selectedCityId) === entry.selectionId;
                    return (
                        <ToolbarChip
                            key={entry.selectionId}
                            styles={styles}
                            active={active}
                            icon={<NavigationIcon name={entry.icon} size={14} color={chipIconColor(active)} />}
                            label={entry.label}
                            onPress={() => {
                                // No query, coordinates, or visitor identifiers. Existing analytics consent gate.
                                if (web && !active) void sendAnalyticsEvent('quest_catalog_theme_open');
                                onShowTheme(entry.selectionId);
                            }}
                            accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.themeShowA11y', { value1: entry.label })}
                            testID={`quests-show-theme-${entry.id}`}
                        />
                    );
                })}
                <ToolbarChip
                    styles={styles}
                    active={bikeActive}
                    icon={<NavigationIcon name="bike" size={14} color={chipIconColor(bikeActive)} />}
                    label={i18nT('quests:screens.tabs.QuestsSidebar.veloLabel')}
                    onPress={onShowBike}
                    accessibilityLabel={i18nT('quests:screens.tabs.QuestsContentPanel.veloShowA11y')}
                    testID="quests-show-bike"
                />
                {showPrintableScenario && (
                    <LinkPressable
                        href="/quests/scenario"
                        style={styles.mobileChipHit}
                        accessibilityLabel={i18nT('quests:screens.tabs.QuestsSeoIntroFaq.scenarioLink')}
                        testID="quests-print-scenario-shortcut"
                    >
                        <View style={styles.sortChip}>
                            <Feather name="printer" size={14} color={colors.primary} />
                            <Text style={styles.sortChipText}>
                                {i18nT('quests:components.quests.questWizardShell.pechat_76bdeffe')}
                            </Text>
                        </View>
                    </LinkPressable>
                )}
                {sortChips}
            </ScrollView>
            {hasMoreChips && (
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={i18nT(atEnd ? 'quests:screens.tabs.QuestsContentPanel.chipsBack' : 'quests:screens.tabs.QuestsContentPanel.chipsMore')}
                    onPress={() => {
                        if (!atEnd) void sendAnalyticsEvent('quest_catalog_theme_reveal');
                        scroller.current?.scrollTo({ x: atEnd ? 0 : chipOffset + Math.max(1, viewportWidth - 44), animated: true });
                    }}
                    style={styles.mobileChipStepper}
                    testID="quests-mobile-chips-step"
                >
                    <Feather name={atEnd ? 'chevrons-left' : 'chevron-right'} size={18} color={colors.text} />
                </Pressable>
            )}
            </View>
        </View>
    );
}

// Без memo: `searchField` и `sortChips` — свежие узлы на каждый рендер панели.
export default QuestsMobileToolbar;

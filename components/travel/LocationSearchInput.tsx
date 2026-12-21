import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
    type ViewInstance,
    type ScrollViewInstance,
    View,
    Text,
    TextInput,
    StyleSheet,
    Pressable,
    ActivityIndicator,
    ScrollView,
    Platform,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { ADDRESS_SEARCH_MIN_LENGTH, type AddressSearchResult } from '@/api/addressSearch';
import type { LocationSearchResult } from '@/api/geoQueries';
import { useAddressLookup } from '@/hooks/useAddressLookup';
import {
    ADDRESS_SEARCH_OSM_ATTRIBUTION,
    addressSearchFailureMessage,
    addressSearchResultDetails,
    addressSearchSubmitHint,
} from '@/components/MapPage/addressSearchPresentation';
import { addressSearchKindLabel } from '@/components/MapPage/addressSearchKind';
import { translate as i18nT } from '@/i18n'
import { resolveLocationSearchPlace } from './locationSearchPlace';


const isWeb = Platform.OS === 'web' || typeof document !== 'undefined';

interface LocationSearchInputProps {
    onLocationSelect: (result: LocationSearchResult) => void;
    placeholder?: string;
    autoFocus?: boolean;
    // Native-only: ссылка на родительский ScrollView. На фокусе инпута/появлении
    // результатов подскролливаем его так, чтобы инпут и выпадашка не прятались за
    // софт-клавиатурой (F-13). На web не используется — клавиатуры нет.
    scrollViewRef?: React.RefObject<ScrollViewInstance | null>;
    // Native-only: текущее вертикальное смещение того же ScrollView (обновляется
    // родителем через onScroll). Нужно, чтобы из window-координат инпута вычислить
    // абсолютную позицию в контенте для scrollTo.
    scrollOffsetRef?: React.RefObject<number>;
}

/**
 * Поиск места по названию вместо ручного клика (мастер статьи, заметка).
 *
 * #4449: поиск — только свой шлюз `POST /api/routing/address-search/` (общий
 * кэш с планировщиком #4118); публичный Nominatim автодополнение запрещает,
 * запасного пути на него нет. Правила те же, что у планировщика
 * (`useAddressLookup`): подсказки на лету — только без кириллицы, Enter или
 * «Найти» — один явный поиск для любой письменности. Отказ шлюза — ошибка с
 * «Повторить», не «ничего не найдено». Страну выбранной точки дорисовывает обратный геокод по
 * выбору (`resolveLocationSearchPlace`), потребитель получает прежнюю форму
 * `LocationSearchResult`.
 */
const LocationSearchInput: React.FC<LocationSearchInputProps> = ({
    onLocationSelect,
    placeholder = i18nT('travel:components.travel.LocationSearchInput.poisk_mesta_na_karte_3bddba6d'),
    autoFocus = false,
    scrollViewRef,
    scrollOffsetRef,
}) => {
    const colors = useThemedColors();
    const styles = useMemo(() => createStyles(colors), [colors]);

    const [query, setQuery] = useState('');
    const [showResults, setShowResults] = useState(false);
    const [resolving, setResolving] = useState(false);
    const resolvingRef = useRef(false);
    const mountedRef = useRef(true);
    useEffect(() => () => { mountedRef.current = false; }, []);
    const debouncedQuery = useDebouncedValue(query, 500);

    const containerRef = useRef<ViewInstance>(null);
    const isFocusedRef = useRef(false);

    // Native-only keyboard avoidance: подскролливаем родительский ScrollView так,
    // чтобы инпут поиска оказался в верхней части видимой области, а выпадашка
    // результатов уместилась над клавиатурой. На web — no-op (нет клавиатуры).
    // Используем measure() (window-координаты), а НЕ measureLayout(nodeHandle):
    // на RN 0.84/Fabric measureLayout с findNodeHandle бросает «must be called with
    // a ref to a native component» и scrollTo не вызывается → инпут остаётся под
    // клавиатурой. measure() архитектурно-независим и не требует чужого узла (F-13).
    const scrollInputIntoView = useCallback(() => {
        if (isWeb || !scrollViewRef?.current) return;
        // Двойной rAF: дать клавиатуре начать анимацию (adjustResize усаживает окно),
        // чтобы measure() вернул уже актуальные координаты.
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                const container = containerRef.current;
                const scroll = scrollViewRef.current;
                if (!container || !scroll || typeof container.measure !== 'function') return;
                // Узел самого ScrollView для measure() (совместимо со старой и новой
                // архитектурой). Его window-top — точка отсчёта для позиции инпута.
                const scrollNode = (
                    typeof (scroll as { getScrollableNode?: () => { measure?: unknown } }).getScrollableNode ===
                    'function'
                        ? (scroll as { getScrollableNode: () => { measure?: unknown } }).getScrollableNode()
                        : scroll
                ) as { measure?: (cb: (x: number, y: number, w: number, h: number, px: number, py: number) => void) => void };
                const applyScroll = (scrollTopWindowY: number) => {
                    container.measure((_x, _y, _w, _h, _pageX, pageY) => {
                        if (!Number.isFinite(pageY)) return;
                        const currentOffset = scrollOffsetRef?.current ?? 0;
                        // Позиция инпута в контенте = текущий скролл + (окно-Y инпута −
                        // окно-Y верха ScrollView). Небольшой отступ сверху оставляет
                        // подпись над инпутом видимой. Так инпут встаёт у верхней
                        // кромки области, а выпадашка помещается над клавиатурой (F-13).
                        const inputContentY = currentOffset + (pageY - scrollTopWindowY);
                        const targetY = Math.max(0, inputContentY - DESIGN_TOKENS.spacing.lg);
                        scroll.scrollTo({ y: targetY, animated: true });
                    });
                };
                if (typeof scrollNode?.measure === 'function') {
                    scrollNode.measure((_sx, _sy, _sw, _sh, _spx, scrollPageY) => {
                        applyScroll(Number.isFinite(scrollPageY) ? scrollPageY : 0);
                    });
                } else {
                    applyScroll(0);
                }
            });
        });
    }, [scrollViewRef, scrollOffsetRef]);

    const handleFocus = useCallback(() => {
        isFocusedRef.current = true;
        scrollInputIntoView();
    }, [scrollInputIntoView]);

    const handleBlur = useCallback(() => {
        isFocusedRef.current = false;
    }, []);

    const lookup = useAddressLookup({
        query,
        liveQuery: debouncedQuery,
        liveEnabled: true,
    });
    const { results, isError } = lookup;
    const isLoading = lookup.loading || resolving;

    const error = isError ? addressSearchFailureMessage(lookup.error) : null;

    // Показываем выпадашку, как только дебаунс догнал ввод. Ответ явного
    // поиска показывает `handleSubmit`, и догнавший ввод дебаунс его не прячет
    // (Enter на «Ош» до конца паузы ввода); выбор и очистка закрывают список
    // сами, и прежний задебаунсенный текст его снова не открывает.
    const searchShown = lookup.mode === 'search';
    useEffect(() => {
        if (searchShown || debouncedQuery !== query) return;
        setShowResults(debouncedQuery.trim().length >= ADDRESS_SEARCH_MIN_LENGTH);
    }, [debouncedQuery, query, searchShown]);

    const submitLookup = lookup.submit;
    const handleSubmit = useCallback(() => {
        if (submitLookup()) setShowResults(true);
    }, [submitLookup]);

    // Инпут подтягиваем к верху видимой области ОДИН раз — на фокусе (см. handleFocus).
    // Повторный scrollInputIntoView на приход каждого результата раньше складывался
    // с фокус-скроллом и уводил инпут выше вьюпорта. Выпадашка (maxHeight 300) рендерится
    // под инпутом и помещается над клавиатурой без дополнительного скролла (F-13).
    // Докручиваем только один раз при ПЕРВОМ появлении результатов, если инпут ещё
    // не был спозиционирован (напр. результаты пришли до срабатывания фокус-скролла).
    const didScrollForResultsRef = useRef(false);
    useEffect(() => {
        if (isWeb) return;
        if (!showResults) {
            didScrollForResultsRef.current = false;
            return;
        }
        if (isFocusedRef.current && !didScrollForResultsRef.current) {
            didScrollForResultsRef.current = true;
            scrollInputIntoView();
        }
    }, [showResults, scrollInputIntoView]);

    // Один выбор — одна попытка: повторное нажатие во время обратного геокода
    // не добавляет вторую точку.
    const handleResultSelect = useCallback(async (result: AddressSearchResult) => {
        if (resolvingRef.current) return;
        resolvingRef.current = true;
        setResolving(true);
        setShowResults(false);
        try {
            const place = await resolveLocationSearchPlace(result);
            if (!mountedRef.current) return;
            onLocationSelect(place);
            setQuery('');
        } finally {
            resolvingRef.current = false;
            if (mountedRef.current) setResolving(false);
        }
    }, [onLocationSelect]);

    const handleClear = useCallback(() => {
        setQuery('');
        setShowResults(false);
    }, []);

    return (
        <View ref={containerRef} style={styles.container}>
            <View style={styles.inputWrapper}>
                <Feather name="search" size={18} color={colors.textMuted} style={styles.searchIcon} />
                <TextInput
                    style={styles.input}
                    value={query}
                    onChangeText={setQuery}
                    onFocus={handleFocus}
                    onBlur={handleBlur}
                    placeholder={placeholder}
                    placeholderTextColor={colors.textMuted}
                    autoFocus={autoFocus}
                    autoCapitalize="none"
                    autoCorrect={false}
                    onSubmitEditing={handleSubmit}
                    returnKeyType="search"
                    {...(isWeb ? { blurOnSubmit: false } : null)}
                />
                {lookup.canSubmit && !isLoading && lookup.mode === 'suggest' && (
                    <Pressable
                        testID="location-search-submit"
                        onPress={handleSubmit}
                        style={styles.clearButton}
                        accessibilityRole="button"
                        accessibilityLabel={i18nT('map:addressSearch.submit.action')}
                    >
                        <Feather name="search" size={18} color={colors.primaryDark} />
                    </Pressable>
                )}
                {isLoading && (
                    <ActivityIndicator size="small" color={colors.primaryDark} style={styles.spinner} />
                )}
                {query.length > 0 && !isLoading && (
                    <Pressable
                        testID="location-clear-button"
                        onPress={handleClear}
                        style={styles.clearButton}
                        accessibilityRole="button"
                        accessibilityLabel={i18nT('travel:components.travel.LocationSearchInput.ochistit_pole_poiska_2b82d7d3')}
                    >
                        <Feather name="x" size={18} color={colors.textMuted} />
                    </Pressable>
                )}
            </View>

            {query.trim().length > 0 && query.trim().length < ADDRESS_SEARCH_MIN_LENGTH && !isLoading && !error
                && !lookup.awaitingSubmit && lookup.mode === 'suggest' && (
                <Text style={styles.minCharsHint}>{i18nT('travel:components.travel.LocationSearchInput.vvedite_minimum_3_simvola_dlya_poiska_acf04c20')}</Text>
            )}

            {!!error && showResults && !isLoading && (
                <View style={styles.errorContainer} testID="location-search-error">
                    <Feather name="alert-circle" size={16} color={colors.danger} />
                    <Text style={styles.errorText}>{error}</Text>
                    <Pressable
                        testID="location-search-retry"
                        onPress={lookup.retry}
                        disabled={lookup.coolingDown}
                        style={[styles.retryButton, lookup.coolingDown && styles.retryButtonDisabled]}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: lookup.coolingDown }}
                        accessibilityLabel={i18nT('map:components.MapPage.AddressSearch.povtorit_poisk_6e2f285c')}
                    >
                        <Feather name="refresh-cw" size={14} color={colors.primaryDark} />
                        <Text style={styles.retryText}>{i18nT('map:components.MapPage.AddressSearch.povtorit_0281f28d')}</Text>
                    </Pressable>
                </View>
            )}

            {showResults && !isError && results.length > 0 && (
                <ScrollView
                    testID="location-results"
                    style={styles.resultsContainer}
                    nestedScrollEnabled
                >
                    {results.map((result, index) => {
                        const kind = addressSearchKindLabel(result);
                        const details = addressSearchResultDetails(result);
                        return (
                            <Pressable
                                key={result.id}
                                testID={`location-result-${index}`}
                                accessibilityRole="button"
                                accessibilityLabel={[result.name, kind, details].filter(Boolean).join(', ')}
                                style={({ pressed }) => [
                                    styles.resultItem,
                                    pressed && styles.resultItemPressed,
                                ]}
                                onPress={() => { void handleResultSelect(result); }}
                            >
                                <Feather name="map-pin" size={16} color={colors.primaryDark} style={styles.resultIcon} />
                                <View style={styles.resultTextContainer}>
                                    <Text style={styles.resultTitle} numberOfLines={1}>
                                        {result.name}
                                        {kind ? <Text style={styles.resultKind}>{` · ${kind}`}</Text> : null}
                                    </Text>
                                    {details ? (
                                        <Text style={styles.resultAddress} numberOfLines={1}>
                                            {details}
                                        </Text>
                                    ) : null}
                                </View>
                                <Feather name="chevron-right" size={16} color={colors.textMuted} />
                            </Pressable>
                        );
                    })}
                    <Text style={styles.attribution}>{ADDRESS_SEARCH_OSM_ATTRIBUTION}</Text>
                </ScrollView>
            )}

            {lookup.awaitingSubmit && !isLoading && !error && (
                <Text style={styles.minCharsHint} testID="location-search-submit-hint">{addressSearchSubmitHint()}</Text>
            )}

            {showResults && lookup.settled && results.length === 0 && !isLoading && (
                <View style={styles.emptyContainer}>
                    <Feather name="search" size={24} color={colors.textMuted} />
                    <Text style={styles.emptyText}>{i18nT('travel:components.travel.LocationSearchInput.nichego_ne_naydeno_bb50273b')}</Text>
                    <Text style={styles.emptyHint}>
                        {lookup.mode === 'search'
                            ? i18nT('travel:components.travel.LocationSearchInput.poprobuyte_izmenit_zapros_0f704303')
                            : addressSearchSubmitHint()}
                    </Text>
                </View>
            )}
        </View>
    );
};

const createStyles = (colors: ReturnType<typeof useThemedColors>) => StyleSheet.create({
    container: {
        width: '100%',
        marginBottom: DESIGN_TOKENS.spacing.md,
    },
    inputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderRadius: DESIGN_TOKENS.radii.md,
        borderWidth: 1,
        borderColor: colors.border,
        paddingHorizontal: DESIGN_TOKENS.spacing.sm,
        minHeight: 44,
    },
    searchIcon: {
        marginRight: DESIGN_TOKENS.spacing.xs,
    },
    input: {
        flex: 1,
        fontSize: DESIGN_TOKENS.typography.sizes.sm,
        color: colors.text,
        paddingVertical: DESIGN_TOKENS.spacing.sm,
    },
    spinner: {
        marginLeft: DESIGN_TOKENS.spacing.xs,
    },
    clearButton: {
        padding: DESIGN_TOKENS.spacing.xs,
        marginLeft: DESIGN_TOKENS.spacing.xs,
    },
    errorContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: DESIGN_TOKENS.spacing.xs,
        marginTop: DESIGN_TOKENS.spacing.xs,
        padding: DESIGN_TOKENS.spacing.sm,
        backgroundColor: colors.dangerSoft ?? colors.surface,
        borderRadius: DESIGN_TOKENS.radii.sm,
    },
    minCharsHint: {
        marginTop: DESIGN_TOKENS.spacing.xs,
        fontSize: DESIGN_TOKENS.typography.sizes.xs,
        color: colors.textMuted,
    },
    errorText: {
        flex: 1,
        fontSize: DESIGN_TOKENS.typography.sizes.xs,
        color: colors.danger,
    },
    retryButton: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: DESIGN_TOKENS.spacing.xxs,
        minHeight: 44,
        paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    },
    retryButtonDisabled: {
        opacity: 0.5,
    },
    attribution: {
        fontSize: 10,
        color: colors.textMuted,
        paddingHorizontal: DESIGN_TOKENS.spacing.sm,
        paddingVertical: DESIGN_TOKENS.spacing.xxs,
    },
    retryText: {
        fontSize: DESIGN_TOKENS.typography.sizes.xs,
        fontWeight: '600',
        color: colors.primaryDark,
    },
    resultsContainer: {
        marginTop: DESIGN_TOKENS.spacing.xs,
        maxHeight: 300,
        backgroundColor: colors.surface,
        borderRadius: DESIGN_TOKENS.radii.md,
        borderWidth: 1,
        borderColor: colors.border,
        ...(Platform.OS === 'web'
            ? ({ boxShadow: colors.boxShadows?.medium ?? '0 2px 6px rgba(0,0,0,0.08)' } as any)
            : {}),
    },
    resultItem: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: DESIGN_TOKENS.spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: colors.borderLight,
    },
    resultItemPressed: {
        backgroundColor: colors.primarySoft,
    },
    resultIcon: {
        marginRight: DESIGN_TOKENS.spacing.sm,
    },
    resultTextContainer: {
        flex: 1,
        minWidth: 0,
    },
    resultTitle: {
        fontSize: DESIGN_TOKENS.typography.sizes.sm,
        fontWeight: '600',
        color: colors.text,
        marginBottom: 2,
    },
    resultKind: {
        fontWeight: '400',
        color: colors.textMuted,
    },
    resultAddress: {
        fontSize: DESIGN_TOKENS.typography.sizes.xs,
        color: colors.textMuted,
    },
    emptyContainer: {
        alignItems: 'center',
        padding: DESIGN_TOKENS.spacing.lg,
        marginTop: DESIGN_TOKENS.spacing.xs,
        backgroundColor: colors.surface,
        borderRadius: DESIGN_TOKENS.radii.md,
        borderWidth: 1,
        borderColor: colors.border,
    },
    emptyText: {
        fontSize: DESIGN_TOKENS.typography.sizes.sm,
        fontWeight: '600',
        color: colors.textMuted,
        marginTop: DESIGN_TOKENS.spacing.sm,
    },
    emptyHint: {
        fontSize: DESIGN_TOKENS.typography.sizes.xs,
        color: colors.textMuted,
        marginTop: DESIGN_TOKENS.spacing.xxs,
    },
});

export default React.memo(LocationSearchInput);

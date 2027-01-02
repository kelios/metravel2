import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
    View,
    Text,
    TextInput,
    StyleSheet,
    Pressable,
    ActivityIndicator,
    ScrollView,
    Platform,
} from 'react-native';
import { KeyboardFieldGroup } from '@/components/ui/KeyboardFormScrollView';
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
        // `start`: выпадающий список открывается под полем и занимает место до клавиатуры (F-13).
        <KeyboardFieldGroup align="start" style={styles.container}>
            <View style={styles.inputWrapper}>
                <Feather name="search" size={18} color={colors.textMuted} style={styles.searchIcon} />
                <TextInput
                    style={styles.input}
                    value={query}
                    onChangeText={setQuery}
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
        </KeyboardFieldGroup>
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

import React, { useCallback, useEffect, useId, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native'

import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { ADDRESS_SEARCH_MIN_LENGTH, type AddressSearchResult } from '@/api/addressSearch'
import { useAddressLookup } from '@/hooks/useAddressLookup'
import type { LatLng } from '@/types/coordinates'
import { CoordinateConverter } from '@/utils/coordinateConverter'
import MapIcon from './MapIcon'
import IconButton from '@/components/ui/IconButton'
import { KeyboardFieldGroup } from '@/components/ui/KeyboardFormScrollView'
import { translatePlural, translate as i18nT } from '@/i18n'
import { addressSearchKindLabel } from './addressSearchKind'
import {
  addressSearchFailureMessage,
  addressSearchResultDetails,
  addressSearchSubmitHint,
  ADDRESS_SEARCH_OSM_ATTRIBUTION,
} from './addressSearchPresentation'
import { searchInputAccessibilityProps, webAccessibilityProps, webViewKeyboardProps } from '@/utils/webProps'


// Совпадает с порогом внутри `useAddressSearchQuery`: здесь он нужен только для
// подсказки «введите минимум N символов» и состояний выпадашки.
const MIN_QUERY_LENGTH = ADDRESS_SEARCH_MIN_LENGTH
const SEARCH_DEBOUNCE_MS = 500
const RESULTS_MAX_HEIGHT = 200
export const ADDRESS_SEARCH_FIELD_HEIGHT = 44

const BELARUS_BBOX = { latMin: 50, latMax: 57.5, lngMin: 22, lngMax: 33.5 }

function isInBelarusBox(c: LatLng) {
  return (
    c.lat >= BELARUS_BBOX.latMin &&
    c.lat <= BELARUS_BBOX.latMax &&
    c.lng >= BELARUS_BBOX.lngMin &&
    c.lng <= BELARUS_BBOX.lngMax
  )
}

/**
 * Parses "lat, lng" (or "lat; lng") input. Returns coords or null.
 * Search is constrained to Belarus on the server, so ambiguous inputs prefer
 * the interpretation falling inside the Belarus bounding box.
 */
function parseCoordinatesInput(query: string): LatLng | null {
  const parts = query
    .replace(/;/g, ',')
    .split(',')
    .map((p) => p.trim())
  if (parts.length !== 2) return null
  const [a, b] = parts.map(Number)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null

  const candidateLatLng: LatLng = { lat: a, lng: b }
  const candidateLngLat: LatLng = { lat: b, lng: a }
  const validLatLng = CoordinateConverter.isValid(candidateLatLng)
  const validLngLat = CoordinateConverter.isValid(candidateLngLat)
  if (!validLatLng && !validLngLat) return null

  if (validLatLng && !validLngLat) return candidateLatLng
  if (!validLatLng && validLngLat) return candidateLngLat

  const aInBox = isInBelarusBox(candidateLatLng)
  const bInBox = isInBelarusBox(candidateLngLat)
  if (aInBox && !bInBox) return candidateLatLng
  if (!aInBox && bInBox) return candidateLngLat

  // Both valid + neither (or both) in box: lat is typically larger magnitude in Belarus.
  return Math.abs(candidateLatLng.lat) >= Math.abs(candidateLatLng.lng)
    ? candidateLatLng
    : candidateLngLat
}

interface AddressSearchProps {
  placeholder?: string
  onAddressSelect: (address: string, coords: LatLng) => boolean | void
  value?: string
  label?: string
  enableCoordinateInput?: boolean
  onClear?: () => void
  dense?: boolean
  draft?: AddressDraft
  inlineResults?: boolean
  testID?: string
  /** Центр, к которому смещается выдача явного поиска (`search`, #4449). */
  focus?: LatLng | null
}

export type AddressDraft = {
  text: string | null
  onChange: (text: string | null) => void
  inputRef?: React.RefObject<TextInputInstance | null>
}

const AddressSearch: React.FC<AddressSearchProps> = ({
  placeholder = i18nT('map:components.MapPage.AddressSearch.vvedite_adres_9750381d'),
  onAddressSelect,
  value = '',
  label,
  enableCoordinateInput = false,
  onClear,
  dense = false,
  draft: webDraft,
  inlineResults = false,
  testID,
  focus = null,
}) => {
  const isWeb = Platform.OS === 'web'
  const draft = isWeb ? webDraft : undefined
  const [localQuery, setLocalQuery] = useState(value)
  const query = draft ? (draft.text ?? value) : localQuery
  const [showResults, setShowResults] = useState(false)
  const [lookupRequested, setLookupRequested] = useState(false)
  const [activeResultId, setActiveResultId] = useState<string>()
  const id = useId()
  const inputId = `address-input-${id}`
  const listId = `address-list-${id}`
  const searchEnabled = lookupRequested && (!draft || draft.text !== null)
  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS)
  const trimmedQuery = debouncedQuery.trim()
  const isCurrentQuery = trimmedQuery === query.trim()
  const colors = useThemedColors()
  const styles = useMemo(() => getStyles(colors, dense), [colors, dense])

  // #4118/#4449: подсказки «Старт/Финиш» карты и форм точки поездки — только
  // свой шлюз `POST /api/routing/address-search/`; публичный Nominatim для
  // автодополнения запрещён, запасного пути на него нет. На лету — Photon и
  // только без кириллицы; Enter без активного варианта и «Найти» — один явный
  // поиск (`search`, Nominatim) для любой письменности (`useAddressLookup`).
  // Ключ кэша общий для всех полей и держит локаль интерфейса.
  const lookup = useAddressLookup({
    query,
    liveQuery: debouncedQuery,
    liveEnabled: searchEnabled && (!isWeb || isCurrentQuery),
    // Native держит прежний список, пока дебаунс не догнал ввод (без мигания).
    requireCurrentLive: isWeb,
    focus,
  })
  const { results, loading, isError, error } = lookup
  const searchShown = lookup.mode === 'search'

  const handleQueryChange = useCallback((text: string) => {
    if (draft) draft.onChange(text === value ? null : text)
    else setLocalQuery(text)
    setLookupRequested(true)
    if (isWeb || text.trim().length < MIN_QUERY_LENGTH) setShowResults(isWeb)
    setActiveResultId(undefined)
  }, [draft, isWeb, value])

  const closeResults = useCallback(() => {
    setShowResults(false)
    setActiveResultId(undefined)
  }, [])

  const confirmAddress = useCallback(
    (address: string, coordinates: LatLng) => {
      if (onAddressSelect(address, coordinates) === false && isWeb) return
      if (draft) draft.onChange(null)
      else setLocalQuery(address)
      setLookupRequested(false)
      closeResults()
    },
    [closeResults, draft, isWeb, onAddressSelect],
  )

  const handleSelectResult = (result: AddressSearchResult) => {
    confirmAddress(result.label, { lat: result.lat, lng: result.lng })
  }

  const handleClear = useCallback(() => {
    if (draft) draft.onChange(null)
    else setLocalQuery('')
    setLookupRequested(false)
    closeResults()
    onClear?.()
  }, [closeResults, draft, onClear])

  const trySubmitCoords = useCallback(() => {
    if (!enableCoordinateInput) return false
    const coords = parseCoordinatesInput(query)
    if (!coords) return false
    const address = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
    if (isWeb) confirmAddress(address, coords)
    else {
      closeResults()
      onAddressSelect(address, coords)
    }
    return true
  }, [closeResults, confirmAddress, enableCoordinateInput, isWeb, onAddressSelect, query])

  const submitLookup = lookup.submit
  const handleSubmit = useCallback(() => {
    if (trySubmitCoords()) return
    if (!submitLookup()) return
    setLookupRequested(true)
    setShowResults(true)
    setActiveResultId(undefined)
  }, [submitLookup, trySubmitCoords])

  useEffect(() => {
    setLocalQuery(value)
    setLookupRequested(false)
    closeResults()
  }, [closeResults, value])

  // Ответ явного поиска относится к тексту поля, а не к задебаунсенному вводу.
  const isShownQuery = searchShown || isCurrentQuery
  const hasResults = searchEnabled && isShownQuery && !isError && results.length > 0
  const nativeResultsAvailable = searchEnabled && results.length > 0
  const expanded = showResults && (isWeb ? hasResults : results.length > 0)
  const activeIndex = isWeb && expanded ? results.findIndex(item => item.id === activeResultId) : -1
  const activeOptionId = activeIndex < 0 ? undefined : `${listId}-${activeResultId}`

  useEffect(() => {
    if (!isWeb && nativeResultsAvailable) setShowResults(true)
  }, [isWeb, nativeResultsAvailable, results.length, trimmedQuery.length])

  useEffect(() => {
    if (isWeb && activeOptionId) {
      document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' })
    }
  }, [activeOptionId, isWeb])

  const handleWebKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.target !== document.getElementById(inputId) || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    switch (event.key) {
      case 'Tab':
        closeResults()
        break
      case 'Escape':
        if (!showResults) return
        event.preventDefault()
        closeResults()
        break
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!hasResults) return
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        const from = activeIndex < 0 && step < 0 ? 0 : activeIndex
        const nextIndex = (from + step + results.length) % results.length
        setShowResults(true)
        setActiveResultId(results[nextIndex].id)
        break
      }
      case 'Enter':
        if (activeIndex < 0) return
        event.preventDefault()
        handleSelectResult(results[activeIndex])
        break
    }
  }

  const showErrorState = (!isWeb || showResults) && !loading && isError && searchEnabled
  const showEmptyState =
    (!isWeb || (showResults && isShownQuery)) &&
    !loading &&
    searchEnabled &&
    lookup.settled &&
    results.length === 0
  // Кириллица без Enter (подсказок на лету нет) или пустые подсказки на
  // латинице: явный поиск может найти то, чего нет в подсказках.
  const showSubmitHint =
    !loading && !isError && searchEnabled &&
    (lookup.awaitingSubmit || (showEmptyState && !searchShown))
  const showMinCharsHint =
    !loading &&
    searchEnabled &&
    !lookup.awaitingSubmit &&
    !searchShown &&
    query.trim().length > 0 &&
    query.trim().length < MIN_QUERY_LENGTH
  // Только пока пользователь правит поле: подтверждённый адрес искать нечего.
  const showSubmitButton = searchEnabled && lookup.canSubmit && !loading && !searchShown

  return (
    // `start`: результаты открываются под полем и занимают место до клавиатуры (#5557).
    <KeyboardFieldGroup
      align="start"
      style={styles.container}
      {...webViewKeyboardProps({ onKeyDownCapture: handleWebKeyDown })}
    >
      {label && <Text style={styles.label}>{label}</Text>}

      <View style={styles.inputContainer}>
        <MapIcon
          name="search"
          size={20}
          color={colors.textMuted}
          style={styles.searchIcon}
        />

        <TextInput
          ref={draft?.inputRef}
          testID={testID}
          nativeID={isWeb ? inputId : undefined}
          style={styles.input}
          value={query}
          onChangeText={handleQueryChange}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          onFocus={() => { if (isWeb || nativeResultsAvailable) setShowResults(true) }}
          onSubmitEditing={handleSubmit}
          // Web: фокус остаётся в поле, чтобы стрелки шли по ответу поиска.
          {...(isWeb ? { blurOnSubmit: false } : null)}
          accessibilityLabel={placeholder}
          {...searchInputAccessibilityProps({ expanded, listId, activeOptionId })}
          returnKeyType="search"
        />

        {loading && (
          <ActivityIndicator size="small" color={colors.primaryDark} style={styles.loader} />
        )}

        {showSubmitButton && (
          <IconButton
            testID={testID ? `${testID}-submit` : 'address-search-submit'}
            icon={<MapIcon name="search" size={18} color={colors.primaryDark} />}
            label={i18nT('map:addressSearch.submit.action')}
            size="sm"
            onPress={handleSubmit}
            style={styles.clearButton}
          />
        )}

        {query.length > 0 && !loading && (
          <IconButton
            icon={<MapIcon name="close" size={20} color={colors.textMuted} />}
            label={i18nT('map:components.MapPage.AddressSearch.ochistit_poisk_14a2d114')}
            size="sm"
            onPress={handleClear}
            style={styles.clearButton}
          />
        )}
      </View>

      {expanded && (
        <View style={[styles.resultsContainer, !inlineResults && styles.resultsOverlay]}>
          <View
            nativeID={isWeb ? listId : undefined}
            accessibilityRole={isWeb ? 'listbox' : 'list'}
            accessibilityLabel={i18nT('map:components.MapPage.AddressSearch.rezultaty_poiska_adresa_cf35a8de')}
          >
            <FlatList
              data={results}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => {
                const kind = addressSearchKindLabel(item)
                const details = addressSearchResultDetails(item)
                return (
                  <Pressable
                    style={({ pressed }) => [
                      styles.resultItem,
                      (pressed || (isWeb && activeResultId === item.id)) && styles.resultItemPressed,
                    ]}
                    onPress={() => handleSelectResult(item)}
                    {...(isWeb ? webAccessibilityProps({
                      role: 'option',
                      id: `${listId}-${item.id}`,
                      tabIndex: -1,
                      'aria-selected': activeResultId === item.id,
                    }) : { accessibilityRole: 'button' as const })}
                    accessibilityLabel={[item.name, kind, details].filter(Boolean).join(', ')}
                  >
                    <MapIcon name="place" size={18} color={colors.primaryDark} />
                    <View style={styles.resultBody}>
                      <Text style={styles.resultText} numberOfLines={2}>
                        {item.name}
                        {kind ? <Text style={styles.resultKind}>{` · ${kind}`}</Text> : null}
                      </Text>
                      {details ? (
                        <Text style={styles.resultDetails} numberOfLines={1}>{details}</Text>
                      ) : null}
                    </View>
                  </Pressable>
                )
              }}
              style={styles.resultsList}
              keyboardShouldPersistTaps="handled"
            />
          </View>
          <Text style={styles.attribution}>{ADDRESS_SEARCH_OSM_ATTRIBUTION}</Text>
        </View>
      )}

      {showErrorState && (
        <View style={styles.errorResults}>
          <Text style={styles.errorResultsText}>
            {addressSearchFailureMessage(error)}</Text>
          <Pressable
            onPress={lookup.retry}
            disabled={lookup.coolingDown}
            style={({ pressed }) => [
              styles.retryButton,
              (pressed || lookup.coolingDown) && styles.retryButtonPressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ disabled: lookup.coolingDown }}
            accessibilityLabel={i18nT('map:components.MapPage.AddressSearch.povtorit_poisk_6e2f285c')}
          >
            <MapIcon name="refresh" size={14} color={colors.primaryDark} />
            <Text style={styles.retryText}>{i18nT('map:components.MapPage.AddressSearch.povtorit_0281f28d')}</Text>
          </Pressable>
        </View>
      )}

      {showEmptyState && (
        <View style={styles.emptyResults}>
          <Text style={styles.emptyResultsText}>
            {i18nT('map:components.MapPage.AddressSearch.nichego_ne_naydeno_po_zaprosu_965e0048')}{query.trim()}»
          </Text>
        </View>
      )}

      {showSubmitHint && (
        <Text style={styles.minCharsHint} testID="address-search-submit-hint">{addressSearchSubmitHint()}</Text>
      )}

      {showMinCharsHint && (
        <Text style={styles.minCharsHint}>
          {translatePlural('map:components.MapPage.AddressSearch.vvedite_minimum_b27f28ab', MIN_QUERY_LENGTH, { value1: MIN_QUERY_LENGTH })}</Text>
      )}
    </KeyboardFieldGroup>
  )
}

const getStyles = (colors: ThemedColors, dense: boolean) =>
  StyleSheet.create({
    container: { width: '100%', position: 'relative', zIndex: 10 },
    label: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: 8 },
    inputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: dense ? 10 : 12,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: dense ? 10 : 12,
      // Строка не может быть ниже кнопки очистки: её тач-таргет 44dp, а всё,
      // что вылезает за родителя, на Android до пальца не доходит (#1274).
      height: ADDRESS_SEARCH_FIELD_HEIGHT,
    },
    searchIcon: { marginRight: dense ? 6 : 8 },
    input: {
      flex: 1,
      fontSize: dense ? 13 : 14,
      color: colors.text,
      paddingVertical: 0,
      ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
    },
    loader: { marginLeft: dense ? 6 : 8 },
    clearButton: {
      marginLeft: dense ? 6 : 8,
      padding: 0,
      // Размер не переопределяем: `IconButton size="sm"` сам держит 44dp, а
      // прежние 28/32 перебивали его в меньшую сторону (#1280).
      backgroundColor: 'transparent',
      shadowColor: 'transparent',
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
      ...(Platform.OS === 'web' ? ({ boxShadow: 'none' } as any) : null),
      marginHorizontal: 0,
    },
    resultsContainer: {
      marginTop: 4,
      backgroundColor: colors.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      ...colors.shadows.medium,
    },
    resultsOverlay: {
      position: 'absolute',
      top: '100%',
      left: 0,
      right: 0,
      zIndex: 1000,
    },
    resultsList: { maxHeight: RESULTS_MAX_HEIGHT },
    resultItem: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 12,
      gap: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    resultItemPressed: { backgroundColor: colors.mutedBackground },
    resultBody: { flex: 1, gap: 2 },
    resultText: { fontSize: 13, color: colors.text },
    resultKind: { color: colors.textMuted },
    resultDetails: { fontSize: 12, color: colors.textMuted },
    attribution: {
      fontSize: 10,
      color: colors.textMuted,
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    emptyResults: { marginTop: 6, paddingHorizontal: 4 },
    emptyResultsText: { fontSize: 12, color: colors.textMuted, fontStyle: 'italic' },
    errorResults: {
      marginTop: 6,
      paddingHorizontal: 4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    errorResultsText: { flex: 1, fontSize: 12, color: colors.danger },
    retryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 4,
      paddingHorizontal: 8,
      borderRadius: 8,
      backgroundColor: colors.primarySoft,
    },
    retryButtonPressed: { opacity: 0.7 },
    retryText: { fontSize: 12, fontWeight: '600', color: colors.primaryText },
    minCharsHint: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 4,
      paddingHorizontal: 4,
    },
  })

export default React.memo(AddressSearch)

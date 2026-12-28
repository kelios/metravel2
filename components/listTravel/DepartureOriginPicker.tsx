import React, { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputKeyPressEvent,
  type ViewInstance,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import EdgeFadeScrollRow from '@/components/ui/EdgeFadeScrollRow'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import { DESIGN_TOKENS, NATIVE_SHADOW_COLOR } from '@/constants/designSystem'
import { useDepartureOrigin } from '@/hooks/useDepartureOrigin'
import { useMapCitySearch } from '@/hooks/map/useMapCitySearch'
import { addressSearchFailureText } from '@/components/MapPage/addressSearchPresentation'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'
import { globalFocusStyles } from '@/styles/globalFocus'
import type { MapCitySearchResult } from '@/types/mapUi'
import {
  departureCityLabel,
  matchDepartureCities,
  shortGeocoderCityLabel,
  type DepartureCity,
} from '@/utils/departureCities'
import { departureOriginNameFromLabel } from '@/utils/departureOrigin'
import { openExternalUrl } from '@/utils/externalLinks'
import { recoverWebFocus } from '@/utils/webFocusRecovery'
import { DepartureOriginChoiceContext } from './departureOriginChoiceContext'
import { DepartureOriginRowContext } from './departureOriginRowContext'
import { SearchCatalogPageContext } from './searchCatalogPageContext'

const NOOP = () => {}
// #3500: роль «ссылка» несёт настоящий `href` (web — `<a>` в новой вкладке).
const osmCreditLinkProps = webLinkPressProps({
  href: 'https://www.openstreetmap.org/copyright',
  external: true,
  openNative: (url) => { void openExternalUrl(url) },
})

/**
 * #3567, #3918: «Расстояния от» — один выбор для каталога, главной и карты.
 * Город — точка отсчёта расстояний на карточках, сортировки «Ближе…» и центр
 * радиуса карты; по месту он ничего не фильтрует.
 *
 * Свёрнуто — одна строка-чип «Расстояния от: <город>» и крестик; в ряду
 * каталога (`DepartureOriginRowContext`) — «Откуда едем» или город, подпись при
 * городе только там, где хватает ширины. Редактор —
 * тоже одна строка: поле, лента подсказок с прокруткой и «Отмена». Он
 * сразу предлагает популярные города и сужает их при вводе без сети
 * (`utils/departureCities.ts`); публичный геокодер вызывается только явным
 * «Найти … среди всех городов» или Enter без совпадений: автодополнение по
 * Nominatim запрещено его правилами. В каталоге выбор включает сортировку
 * «Ближе · <город>» (`DepartureOriginChoiceContext`).
 */
type DepartureOriginPickerProps = {
  /**
   * Свой обработчик выбора (карта: город → центр радиуса, снять текст «Что
   * ищем», перевести вид). Без него выбор просто становится текущим городом.
   */
  onChoose?: (city: MapCitySearchResult) => void
  openRequested?: boolean
  onOpenRequestHandled?: () => void
  /**
   * Фон под редактором — в него затухает край ленты подсказок. По умолчанию
   * фон страницы; панель карты лежит на `colors.surface` и передаёт его.
   */
  fadeColor?: string
}

function DepartureOriginPicker({ onChoose, openRequested, onOpenRequestHandled, fadeColor }: DepartureOriginPickerProps = {}) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const origin = useDepartureOrigin()
  const catalogPage = useContext(SearchCatalogPageContext)
  const onCatalogChoice = useContext(DepartureOriginChoiceContext)
  const row = useContext(DepartureOriginRowContext)
  const onEditorToggle = row?.onEditingChange
  // В ряду каталога «Откуда едем» говорит само за себя, подпись нужна выбранному городу.
  const showLabel = !row || row.labelled
  const setOrigin = useDepartureOriginStore((state) => state.setOrigin)
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState('')
  const editorTrigger = useRef<ViewInstance>(null)
  const citySearch = useMapCitySearch({ query, enabled: editing, onSelect: NOOP })
  // Без memo: 12 городов — дёшево, а названия — переводы, и компонент уже
  // перерисовывается при смене языка (reactive-locale плагин видит i18nT).
  const localMatches = editing ? matchDepartureCities(query) : []

  useEffect(() => {
    onEditorToggle?.(editing)
  }, [editing, onEditorToggle])
  useEffect(() => () => onEditorToggle?.(false), [onEditorToggle])

  useEffect(() => {
    if (!openRequested) return
    setEditing(true)
    onOpenRequestHandled?.()
  }, [openRequested, onOpenRequestHandled])

  const close = useCallback(() => {
    setEditing(false)
    setQuery('')
    if (Platform.OS === 'web') {
      requestAnimationFrame(() => { recoverWebFocus(editorTrigger.current) })
    }
  }, [])

  const choose = useCallback(
    (city: MapCitySearchResult) => {
      if (onChoose) onChoose(city)
      else {
        catalogPage?.dismiss()
        setOrigin({ name: departureOriginNameFromLabel(city.label), lat: city.lat, lng: city.lng })
        onCatalogChoice?.('choose')
      }
      close()
    },
    [catalogPage, close, onCatalogChoice, onChoose, setOrigin],
  )

  // Подпись — короткое имя: из неё же `departureOriginNameFromLabel` берёт город.
  const chooseLocal = useCallback(
    (city: DepartureCity) => choose({ id: `local:${city.id}`, label: city.name, lat: city.lat, lng: city.lng }),
    [choose],
  )

  const clearOrigin = useCallback(() => {
    catalogPage?.dismiss()
    setOrigin(null)
    if (!onChoose) onCatalogChoice?.('clear')
  }, [catalogPage, onCatalogChoice, onChoose, setOrigin])

  const canSearch = query.trim().length >= 3
  const submit = useCallback(() => {
    const first = query.trim() ? matchDepartureCities(query)[0] : undefined
    if (first) chooseLocal(first)
    else if (canSearch) citySearch.request()
  }, [canSearch, chooseLocal, citySearch, query])

  const handleKeyPress = useCallback(
    (event: TextInputKeyPressEvent) => {
      if (Platform.OS === 'web' && event.nativeEvent.key === 'Escape') close()
    },
    [close],
  )

  const geocoderResults = useMemo(() => {
    const seen = new Set<string>()
    return citySearch.results
      .map((city) => ({ city, label: shortGeocoderCityLabel(city.label) }))
      .filter(({ label }) => {
        if (!label || seen.has(label)) return false
        seen.add(label)
        return true
      })
  }, [citySearch.results])

  const label = i18nT('travel:components.listTravel.DepartureOriginPicker.label')
  if (!editing) {
    // #3918: одна «таблетка» в ряду управления каталогом — подпись, город и
    // снятие внутри общей рамки. Две кнопки рядом, а не вложенные: `<button>`
    // внутри `<button>` на web недопустим. Внешний `host` без своего
    // выравнивания держит позицию, которую задаёт родитель (по центру на главной),
    // а таблетка внутри не растягивается на всю ширину панели карты.
    return (
      <View style={styles.host} testID="departure-origin-picker">
        <View style={[styles.pill, origin && styles.pillActive]}>
          <Pressable
            ref={editorTrigger}
            testID={origin ? 'departure-origin-change' : 'departure-origin-choose'}
            accessibilityRole="button"
            // Без видимой подписи её произносит имя кнопки; видимый город в нём же.
            accessibilityLabel={!showLabel && origin ? `${label} ${origin.name}` : undefined}
            accessibilityHint={i18nT('travel:components.listTravel.DepartureOriginPicker.hint')}
            onPress={() => setEditing(true)}
            style={({ pressed }) => [styles.trigger, origin && styles.triggerWithClear, globalFocusStyles.focusable, pressed && styles.triggerPressed]}
          >
            <Feather name="navigation" size={14} color={origin ? colors.primaryText : colors.textMuted} />
            {showLabel ? <Text style={styles.label} numberOfLines={1}>{label}</Text> : null}
            {origin ? (
              <Text style={[styles.city, row && styles.cityInRow]} numberOfLines={1} testID="departure-origin-name">{origin.name}</Text>
            ) : (
              <Text style={styles.action} numberOfLines={1}>
                {row
                  ? i18nT('travel:components.listTravel.DepartureOriginPicker.chooseShort')
                  : i18nT('travel:components.listTravel.DepartureOriginPicker.choose')}
              </Text>
            )}
            <Feather name="chevron-down" size={14} color={colors.textMuted} />
          </Pressable>
          {origin ? (
            <Pressable
              testID="departure-origin-clear"
              accessibilityRole="button"
              accessibilityLabel={i18nT('travel:components.listTravel.DepartureOriginPicker.clear')}
              onPress={clearOrigin}
              style={({ pressed }) => [styles.clear, globalFocusStyles.focusable, pressed && styles.triggerPressed]}
            >
              <Feather name="x" size={14} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>
    )
  }

  const placeholder = i18nT('travel:components.listTravel.DepartureOriginPicker.placeholder')
  const trimmedQuery = query.trim()
  // Всё, что редактор предлагает после поля, — одна лента с прокруткой: подсказки,
  // поиск по всем городам, его статус и ответ геокодера. Пояснение и «Часто
  // выбирают» не занимают строк — их озвучивают подсказка поля и подпись ленты.
  const strip: React.ReactElement[] = []
  localMatches.forEach((city) => {
    strip.push(
      <Chip
        key={`local-${city.id}`}
        testID={`departure-origin-suggestion-${city.id}`}
        label={departureCityLabel(city)}
        selected={origin?.name === city.name}
        onPress={() => chooseLocal(city)}
      />,
    )
  })
  // После ответа или ошибки тот же запрос уже активен: повтор — «Повторить».
  if (citySearch.status === 'idle' || citySearch.status === 'pending') {
    strip.push(
      <Button
        key="search"
        testID="departure-origin-search"
        label={i18nT('travel:components.listTravel.DepartureOriginPicker.search', { query: trimmedQuery })}
        variant="ghost"
        size="sm"
        onPress={citySearch.request}
        disabled={citySearch.coolingDown || citySearch.status === 'pending'}
      />,
    )
  }
  if (citySearch.status === 'pending') {
    strip.push(
      <Text key="pending" style={styles.status} accessibilityLiveRegion="polite">
        {i18nT('travel:components.listTravel.DepartureOriginPicker.pending')}
      </Text>,
    )
  }
  if (citySearch.status === 'error') {
    strip.push(
      <Text key="error" style={styles.status} accessibilityLiveRegion="polite">
        {/* #4449: лимит шлюза называется прямо, а не «город не найден». */}
        {citySearch.failure === 'limited'
          ? addressSearchFailureText('limited')
          : i18nT('travel:components.listTravel.DepartureOriginPicker.error')}
      </Text>,
      <Button key="retry" testID="departure-origin-retry" label={i18nT('travel:components.listTravel.DepartureOriginPicker.retry')} variant="ghost" size="sm" onPress={citySearch.retry} disabled={citySearch.coolingDown} />,
    )
  }
  if (citySearch.status === 'settled' && geocoderResults.length === 0) {
    strip.push(
      <Text key="empty" style={styles.status} accessibilityLiveRegion="polite">
        {i18nT('travel:components.listTravel.DepartureOriginPicker.empty')}
      </Text>,
    )
  }
  if (geocoderResults.length > 0) {
    geocoderResults.forEach(({ city, label: shortLabel }, index) => {
      strip.push(
        <Chip
          key={`geo-${city.id}`}
          testID={`departure-origin-result-${index}`}
          label={shortLabel}
          onPress={() => choose(city)}
        />,
      )
    })
    strip.push(
      <Pressable
        key="credit"
        testID="departure-origin-credit"
        {...osmCreditLinkProps}
        accessibilityRole="link"
        style={[styles.creditLink, globalFocusStyles.focusable]}
      >
        <Text style={styles.credit}>{i18nT('map:placeSearch.citySource')}</Text>
      </Pressable>,
    )
  }
  return (
    <View style={styles.panel} testID="departure-origin-editor">
      <TextInput
        testID="departure-origin-input"
        style={styles.input}
        value={query}
        onChangeText={setQuery}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={placeholder}
        accessibilityHint={i18nT('travel:components.listTravel.DepartureOriginPicker.hint')}
        autoFocus
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={submit}
        onKeyPress={handleKeyPress}
      />
      {strip.length > 0 ? (
        <View
          style={styles.strip}
          testID="departure-origin-suggestions"
          role="group"
          accessibilityLabel={trimmedQuery ? undefined : i18nT('travel:components.listTravel.DepartureOriginPicker.popular')}
        >
          <EdgeFadeScrollRow
            contentContainerStyle={styles.stripContent}
            fadeColor={fadeColor ?? colors.background}
            keyboardShouldPersistTaps="handled"
            // Android: внутри ленты каталога внешний горизонтальный ряд иначе забирает жест себе.
            nestedScrollEnabled
            contentKey={strip.map((node) => node.key).join('|')}
          >
            {strip}
          </EdgeFadeScrollRow>
        </View>
      ) : (
        <View style={styles.strip} />
      )}
      <Button testID="departure-origin-cancel" label={i18nT('travel:components.listTravel.DepartureOriginPicker.cancel')} variant="ghost" size="sm" onPress={close} />
    </View>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    host: {
      flexShrink: 1,
      minWidth: 0,
      maxWidth: '100%',
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      flexShrink: 1,
      minWidth: 0,
      maxWidth: '100%',
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      borderRadius: DESIGN_TOKENS.radii.lg,
      // Как `Chip` рядом: фон и мягкая тень без рамки — одна высота ряда.
      backgroundColor: colors.surface,
      ...Platform.select({
        web: { boxShadow: DESIGN_TOKENS.shadows.light } as object,
        // Без рамки таблетку на native отделяет от фона только тень, как у `Chip`.
        default: {
          shadowColor: NATIVE_SHADOW_COLOR,
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.04,
          shadowRadius: 3,
          elevation: 1,
        },
      }),
    },
    pillActive: {
      backgroundColor: colors.primarySoft,
    },
    trigger: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      minWidth: 0,
      gap: DESIGN_TOKENS.spacing.xs,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.lg,
      ...Platform.select({ web: { cursor: 'pointer' } as object }),
    },
    triggerWithClear: {
      paddingRight: DESIGN_TOKENS.spacing.xs,
    },
    clear: {
      alignItems: 'center',
      justifyContent: 'center',
      width: DESIGN_TOKENS.touchTarget.minWidth,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      borderRadius: DESIGN_TOKENS.radii.lg,
      ...Platform.select({ web: { cursor: 'pointer' } as object }),
    },
    triggerPressed: {
      opacity: 0.8,
    },
    panel: {
      // Одна строка: поле, лента подсказок (сжимается и листается), «Отмена».
      // В ряду каталога ширину строки задаёт `CatalogControlsRow`.
      flexDirection: 'row',
      alignItems: 'center',
      width: '100%',
      minWidth: 280,
      gap: DESIGN_TOKENS.spacing.xs,
    },
    label: {
      color: colors.textMuted,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      flexShrink: 0,
    },
    city: {
      color: colors.text,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: DESIGN_TOKENS.typography.weights.semibold,
      flexShrink: 1,
      minWidth: 0,
    },
    // Длинное название не выталкивает быстрые фильтры из ряда.
    cityInRow: {
      maxWidth: 140,
    },
    action: {
      color: colors.primaryText,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: DESIGN_TOKENS.typography.weights.semibold,
      flexShrink: 1,
      minWidth: 0,
    },
    // Поле и лента делят узкую строку: обе сжимаются от своей базы, поле —
    // не уже 120 px, иначе на телефоне городам осталось бы 12–40 px.
    input: {
      flexGrow: 0,
      flexBasis: 220,
      flexShrink: 1,
      minWidth: 120,
      minHeight: 40,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: DESIGN_TOKENS.radii.sm,
      paddingHorizontal: DESIGN_TOKENS.spacing.sm,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    strip: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 160,
      minWidth: 0,
    },
    stripContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
    },
    status: {
      color: colors.textMuted,
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      paddingHorizontal: DESIGN_TOKENS.spacing.xs,
    },
    creditLink: {
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      justifyContent: 'center',
    },
    credit: {
      color: colors.textMuted,
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      textDecorationLine: 'underline',
      paddingVertical: DESIGN_TOKENS.spacing.xs,
    },
  })

export default memo(DepartureOriginPicker)
// #4115: the places catalog loads the address/store sync with this chunk.
export { DepartureOriginSync } from './DepartureOriginSync'

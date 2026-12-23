import { memo } from 'react'
import {
  View,
  Text,
  Pressable,
  Platform,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  type GestureResponderEvent,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Feather from '@expo/vector-icons/Feather'

import { type TravelStatus } from '@/stores/travelStatusStore'
import ProfileCollectionHeader, {
  type ProfileCollectionBreadcrumb,
} from '@/components/profile/ProfileCollectionHeader'
import { SkeletonLoader } from '@/components/ui/SkeletonLoader'
import UnifiedTravelCard from '@/components/ui/UnifiedTravelCard'
import { useThemedColors } from '@/hooks/useTheme'
import { globalFocusStyles } from '@/styles/globalFocus'
import { cleanTravelTitle } from '@/utils/cleanTravelTitle'
import { getExplicitTravelStatusDate } from '@/utils/travelStatusCalendarDisplay'

import type { CalendarStyles } from './calendarScreen.styles'
import {
  type CalendarEntry,
  type DateEditorState,
  CARD_META_ICON_STYLE,
  TABS,
  formatCalendarFilterDate,
  getCalendarDate,
  getDateEditorSubtitle,
  getLocationLabel,
  getModerationBadge,
  getTravelPeriodLabel,
} from './calendarScreen.helpers'
import { translate as i18nT } from '@/i18n'


export function WebDateInput({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  if (Platform.OS !== 'web') return null

  return (
    <input
      type="date"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      style={{
        width: '100%',
        padding: '10px 12px',
        fontSize: 15,
        borderRadius: 8,
        border: '1px solid var(--color-border)',
        backgroundColor: 'var(--color-background)',
        color: 'var(--color-text)',
        outline: 'none',
        boxSizing: 'border-box',
      } as any}
    />
  )
}

export const CalendarTabs = memo(function CalendarTabs({
  activeTab,
  counts,
  colors,
  badgeColors,
  styles,
  onChange,
}: {
  activeTab: TravelStatus
  counts: Record<TravelStatus, number>
  colors: ReturnType<typeof useThemedColors>
  badgeColors: Record<TravelStatus, string>
  styles: CalendarStyles
  onChange: (tab: TravelStatus) => void
}) {
  return (
    <View style={styles.tabBar}>
      {TABS.map((tab) => {
        const count = counts[tab.key]
        const isActive = activeTab === tab.key
        const activeStyle = isActive
          ? { backgroundColor: badgeColors[tab.key], borderColor: badgeColors[tab.key] }
          : null

        return (
          <Pressable
            key={tab.key}
            style={[
              styles.tabButton,
              isActive && styles.tabButtonActive,
              activeStyle,
              globalFocusStyles.focusable,
            ]}
            onPress={() => onChange(tab.key)}
            accessibilityRole="button"
            accessibilityLabel={`${tab.label}${count ? `, ${count}` : ''}`}
            accessibilityState={{ selected: isActive }}
          >
            <Feather name={tab.icon} size={16} color={isActive ? colors.surface : colors.textMuted} />
            <Text style={[styles.tabButtonText, isActive && styles.tabButtonTextActive]}>
              {tab.label}
              {count > 0 ? ` (${count})` : ''}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
})

export const SelectedDateFilter = memo(function SelectedDateFilter({
  selectedDate,
  accentColor,
  accentSoftColor,
  styles,
  onClear,
}: {
  selectedDate: string | null
  accentColor: string
  accentSoftColor: string
  styles: CalendarStyles
  onClear: () => void
}) {
  if (!selectedDate) return null
  const dateLabel = formatCalendarFilterDate(selectedDate)

  return (
    <View style={styles.filterRow}>
      <Pressable
        style={[
          styles.filterChip,
          { backgroundColor: accentSoftColor, borderColor: accentColor },
          globalFocusStyles.focusable,
        ]}
        onPress={onClear}
        accessibilityRole="button"
        accessibilityLabel={i18nT('calendar:components.screens.calendar.calendarScreen_parts.sbrosit_filtr_value1_1fdbc217', { value1: dateLabel })}
      >
        <Feather name="calendar" size={14} color={accentColor} />
        <Text style={[styles.filterChipText, { color: accentColor }]}>{dateLabel}</Text>
        <Feather name="x" size={14} color={accentColor} />
      </Pressable>
    </View>
  )
})

const getRemovalActionLabel = (entry: CalendarEntry, includeTitle: boolean): string | null => {
  const title = cleanTravelTitle(entry.title, entry.country)
  if (!entry.isAuthoredTravel) {
    return includeTitle
      ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.ubrat_value1_iz_kalendarya_98ed1985', { value1: title })
      : i18nT('calendar:components.screens.calendar.calendarScreen_parts.udalit_iz_kalendarya_0cdea23e')
  }
  if (entry.status === 'planned') {
    return includeTitle
      ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.ubrat_value1_iz_planov_d4f20adb', { value1: title })
      : i18nT('calendar:components.screens.calendar.calendarScreen_parts.ubrat_iz_planov_8388e107')
  }
  if (entry.status === 'wishlist') {
    return includeTitle
      ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.ubrat_value1_iz_hochu_ef3ab915', { value1: title })
      : i18nT('calendar:components.screens.calendar.calendarScreen_parts.ubrat_iz_hochu_6185bb2e')
  }
  return null
}

export const CalendarTravelCard = memo(function CalendarTravelCard({
  entry,
  colors,
  badgeColors,
  styles,
  onOpen,
  onEditDate,
  onRemove,
}: {
  entry: CalendarEntry
  colors: ReturnType<typeof useThemedColors>
  badgeColors: Record<TravelStatus, string>
  styles: CalendarStyles
  onOpen: (url: string) => void
  onEditDate: (entry: CalendarEntry, event: GestureResponderEvent) => void
  onRemove: (entry: CalendarEntry, event: GestureResponderEvent) => void
}) {
  const calendarDate = getCalendarDate(entry)
  const hasCalendarDate = Boolean(calendarDate)
  const calendarDateLabel = calendarDate ? formatCalendarFilterDate(calendarDate) : undefined
  const accentColor = badgeColors[entry.status]
  const moderationBadge = getModerationBadge(entry.moderationState, colors)
  const location = getLocationLabel(entry)
  const travelPeriod = getTravelPeriodLabel(entry)
  const explicitDate = getExplicitTravelStatusDate(entry)
  const isWishlist = entry.status === 'wishlist'
  const removalLabel = getRemovalActionLabel(entry, true)
  const dateMetaLabel = explicitDate
    ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.data_value1_c4a5ab0c', { value1: formatCalendarFilterDate(explicitDate) })
    : isWishlist
      ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.lichnyy_status_bez_daty_fd9e801a')
    : travelPeriod
      ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.tochnaya_data_ne_ukazana_68022bfe')
      : i18nT('calendar:components.screens.calendar.calendarScreen_parts.data_ne_ukazana_cf2122a8')

  return (
    <View style={styles.cardWrap}>
      <UnifiedTravelCard
        title={cleanTravelTitle(entry.title, entry.country)}
        imageUrl={entry.imageUrl ?? null}
        metaText={location || ' '}
        onPress={() => onOpen(entry.url)}
        // #3511: тот же адрес, что открывает onOpen (`router.push(entry.url)`).
        webHref={entry.url || undefined}
        mediaFit="contain"
        heroTitleOverlay
        imageHeight={Platform.OS === 'web' ? 168 : 150}
        style={[globalFocusStyles.focusable, Platform.OS === 'web' ? ({ height: '100%' } as any) : null]}
        testID={`calendar-travel-card-${String(entry.id)}`}
        contentSlot={
          <View style={styles.cardMetaStack}>
            <View style={styles.cardMetaContent}>
              <Feather name="map-pin" size={12} color={colors.textMuted} style={CARD_META_ICON_STYLE} />
              <Text style={styles.cardMetaText} numberOfLines={1}>
                {location || ' '}
              </Text>
            </View>
            {travelPeriod && (
              <View style={styles.cardMetaContent}>
                <Feather name="clock" size={12} color={colors.textMuted} style={CARD_META_ICON_STYLE} />
                <Text style={styles.cardMetaText} numberOfLines={1}>
                  {i18nT('calendar:components.screens.calendar.calendarScreen_parts.god_mesyats_4b45d53c', { value1: travelPeriod })}</Text>
              </View>
            )}
            <View style={styles.cardMetaContent}>
              <Feather name="calendar" size={12} color={colors.textMuted} style={CARD_META_ICON_STYLE} />
              <Text style={styles.cardMetaText} numberOfLines={1}>
                {dateMetaLabel}
              </Text>
            </View>
          </View>
        }
        mediaProps={{
          blurBackground: true,
          allowCriticalWebBlur: true,
          recyclingKey: String(entry.id),
        }}
      />

      {removalLabel ? (
        <Pressable
          style={[styles.removeBadge, globalFocusStyles.focusable]}
          onPress={(event) => onRemove(entry, event)}
          accessibilityRole="button"
          accessibilityLabel={removalLabel}
          {...(Platform.OS === 'web' ? { dataSet: { cardAction: 'true' } } : null)}
        >
          <View style={styles.removeBadgeShape}>
            <Feather
              name={entry.isAuthoredTravel ? 'x' : 'trash-2'}
              size={16}
              color={entry.isAuthoredTravel ? colors.primaryDark : colors.danger}
            />
          </View>
        </Pressable>
      ) : null}

      {moderationBadge && (
        <View
          style={[
            styles.moderationBadge,
            { backgroundColor: moderationBadge.background, borderColor: moderationBadge.border },
          ]}
          accessibilityLabel={moderationBadge.label}
          {...(Platform.OS === 'web' ? ({ 'aria-label': moderationBadge.label } as any) : null)}
        >
          <Feather name={moderationBadge.icon} size={12} color={moderationBadge.text} />
          <Text style={[styles.moderationBadgeText, { color: moderationBadge.text }]}>
            {moderationBadge.label}
          </Text>
        </View>
      )}

      <Pressable
        style={[
          styles.dateBadge,
          hasCalendarDate && { backgroundColor: accentColor, borderColor: accentColor },
          !hasCalendarDate && styles.emptyDateBadge,
          !hasCalendarDate && { borderColor: accentColor },
          globalFocusStyles.focusable,
        ]}
        onPress={(event) => onEditDate(entry, event)}
        accessibilityRole="button"
        accessibilityLabel={isWishlist ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.izmenit_status_0823b656') : hasCalendarDate ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.izmenit_datu_value1_234c04d5', { value1: calendarDateLabel }) : i18nT('sharedStatic:cardAction.accessibleName', { action: i18nT('calendar:components.screens.calendar.calendarScreen_parts.dobavit_datu_6851e94d'), name: cleanTravelTitle(entry.title, entry.country) })}
        {...(Platform.OS === 'web' ? { dataSet: { cardAction: 'true' } } : null)}
      >
        <Feather name={isWishlist ? 'bookmark' : hasCalendarDate ? 'calendar' : 'plus'} size={12} color={hasCalendarDate ? colors.surface : accentColor} />
        <Text
          style={[
            styles.dateBadgeText,
            !hasCalendarDate && styles.emptyDateBadgeText,
            !hasCalendarDate && { color: accentColor },
          ]}
        >
          {isWishlist ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.status_4f449c9a') : calendarDateLabel ?? i18nT('calendarStatic:dateFallback')}
        </Text>
      </Pressable>
    </View>
  )
})

export function DateEditorModal({
  editor,
  colors,
  badgeColors,
  styles,
  onChange,
  onStatusChange,
  onClose,
  onClear,
  onRemove,
  onSave,
}: {
  editor: DateEditorState
  colors: ReturnType<typeof useThemedColors>
  badgeColors: Record<TravelStatus, string>
  styles: CalendarStyles
  onChange: (value: string) => void
  onStatusChange: (status: TravelStatus) => void
  onClose: () => void
  onClear: () => void
  onRemove: () => void
  onSave: () => void
}) {
  const item = editor?.item
  const selectedStatus = editor?.status ?? item?.status
  const canClearDate = item ? Boolean(getExplicitTravelStatusDate(item)) : false
  const removalLabel = item ? getRemovalActionLabel(item, false) : null
  const isAuthoredReset = Boolean(item?.isAuthoredTravel)
  const subtitle = getDateEditorSubtitle(selectedStatus)
  const needsDateInput = selectedStatus !== 'wishlist'

  return (
    <Modal
      visible={Boolean(editor)}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      testID="calendar-date-editor"
    >
      <KeyboardAvoidingView
        style={styles.modalKeyboardAvoider}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.modalOverlay} onPress={onClose} accessible={false}>
          <Pressable style={styles.modalSheet} onPress={(event) => event.stopPropagation()} accessible={false}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{i18nT('calendar:components.screens.calendar.calendarScreen_parts.status_v_kalendare_909c44a4')}</Text>
            <Text style={styles.modalSubtitle}>{subtitle}</Text>

            <View style={styles.statusEditorRow}>
              {TABS.map((statusOption) => {
                const isActive = selectedStatus === statusOption.key
                const accentColor = badgeColors[statusOption.key]
                return (
                  <Pressable
                    key={statusOption.key}
                    style={[
                      styles.statusEditorOption,
                      isActive && { backgroundColor: accentColor, borderColor: accentColor },
                      globalFocusStyles.focusable,
                    ]}
                    onPress={() => onStatusChange(statusOption.key)}
                    accessibilityRole="button"
                    accessibilityLabel={statusOption.label}
                    accessibilityState={{ selected: isActive }}
                  >
                    <Feather name={statusOption.icon} size={14} color={isActive ? colors.surface : colors.textMuted} />
                    <Text style={[styles.statusEditorOptionText, isActive && { color: colors.surface }]}>
                      {statusOption.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            {needsDateInput ? (
              Platform.OS === 'web' ? (
                <WebDateInput value={editor?.value ?? ''} onChange={onChange} />
              ) : (
                <TextInput
                  style={styles.dateInput}
                  value={editor?.value ?? ''}
                  onChangeText={onChange}
                  placeholder={i18nT('calendar:components.screens.calendar.calendarScreen_parts.gggg_mm_dd_8d160578')}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numbers-and-punctuation"
                  maxLength={10}
                  accessibilityLabel={i18nT('calendar:components.screens.calendar.calendarScreen_parts.data_puteshestviya_6acb7ff3')}
                />
              )
            ) : (
              <View style={styles.statusNoteBox}>
                <Feather name="bookmark" size={14} color={colors.textMuted} />
                <Text style={styles.statusNoteText}>{i18nT('calendar:components.screens.calendar.calendarScreen_parts.dlya_statusa_hochu_dostatochno_prosto_sohran_23fb4882')}</Text>
              </View>
            )}

            {!!editor?.error && <Text style={styles.dateError}>{editor.error}</Text>}

            <View style={styles.dateActions}>
              {canClearDate && (
                <Pressable
                  style={[styles.dateSecondaryButton, globalFocusStyles.focusable]}
                  onPress={onClear}
                  accessibilityRole="button"
                  accessibilityLabel={i18nT('calendar:components.screens.calendar.calendarScreen_parts.ubrat_datu_974ef33b')}
                >
                  <Text style={styles.dateSecondaryText}>{i18nT('calendar:components.screens.calendar.calendarScreen_parts.ubrat_datu_974ef33b')}</Text>
                </Pressable>
              )}
              <Pressable
                style={[styles.dateSecondaryButton, globalFocusStyles.focusable]}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={i18nT('common:action.cancel')}
              >
                <Text style={styles.dateSecondaryText}>{i18nT('common:action.cancel')}</Text>
              </Pressable>
              <Pressable
                style={[styles.datePrimaryButton, globalFocusStyles.focusable]}
                onPress={onSave}
                accessibilityRole="button"
                accessibilityLabel={needsDateInput ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.sohranit_datu_1b3c3b1d') : i18nT('calendar:components.screens.calendar.calendarScreen_parts.sohranit_status_953d4a48')}
              >
                <Text style={styles.datePrimaryText}>{needsDateInput ? i18nT('calendar:components.screens.calendar.calendarScreen_parts.sohranit_0afc03f9') : i18nT('calendar:components.screens.calendar.calendarScreen_parts.sohranit_status_953d4a48')}</Text>
              </Pressable>
            </View>

            {removalLabel && (
              <Pressable
                style={[
                  styles.dateDangerButton,
                  isAuthoredReset && { backgroundColor: colors.primaryLight, borderColor: colors.primaryAlpha30 },
                  globalFocusStyles.focusable,
                ]}
                onPress={onRemove}
                accessibilityRole="button"
                accessibilityLabel={removalLabel}
              >
                <Feather name={isAuthoredReset ? 'x' : 'trash-2'} size={16} color={isAuthoredReset ? colors.primaryDark : colors.danger} />
                <Text style={[styles.dateDangerText, isAuthoredReset && { color: colors.primaryDark }]}>{removalLabel}</Text>
              </Pressable>
            )}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  )
}

export function CalendarSkeleton({
  styles,
  seoBlock,
  onBackPress,
  breadcrumbs,
  onBreadcrumbPress,
}: {
  styles: CalendarStyles
  seoBlock: React.ReactNode
  onBackPress: () => void
  breadcrumbs?: ProfileCollectionBreadcrumb[]
  onBreadcrumbPress?: (path: string) => void
}) {
  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      {seoBlock}
      <ProfileCollectionHeader
        title={i18nT('calendar:components.screens.calendar.calendarScreen_parts.moy_kalendar_c73f20df')}
        onBackPress={onBackPress}
        breadcrumbs={breadcrumbs}
        onBreadcrumbPress={onBreadcrumbPress}
        dense
      />
      <View style={styles.skeletonWrap}>
        {Array.from({ length: 3 }).map((_, index) => (
          <SkeletonLoader key={index} width="100%" height={200} borderRadius={12} />
        ))}
      </View>
    </SafeAreaView>
  )
}

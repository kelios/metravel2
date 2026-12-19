import { useMemo, useRef } from 'react'
import { Platform, Pressable, Text, View, type ViewInstance } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import type { PlacesCatalogSort } from '@/api/places'
import type { ThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { Menu } from '@/ui/paper'
import { webAccessibilityProps } from '@/utils/webProps'
import type { PlacesStyles } from './PlacesScreen.styles'
import { PRESSED_OPACITY } from './PlacesScreen.helpers'

/** Sort control shared by the desktop results header and the compact sticky bar. */
export default function PlacesSortMenu({ visible, sort, originName, onShow, onDismiss, onSelect, styles, colors }: {
  visible: boolean
  sort: PlacesCatalogSort
  originName: string | null
  onShow: () => void
  onDismiss: () => void
  onSelect: (sort: PlacesCatalogSort) => void
  styles: PlacesStyles
  colors: ThemedColors
}) {
  const { t } = useTranslation()
  const isWeb = Platform.OS === 'web'
  const sortAnchor = useRef<ViewInstance>(null)
  const anchorStyleActive = sort !== 'default'
  const sortOptions = useMemo<{ value: PlacesCatalogSort; label: string }[]>(
    () => [
      { value: 'default', label: t('map:screens.tabs.PlacesScreen.po_umolchaniyu_bc186f34') },
      { value: 'rating', label: t('map:screens.tabs.PlacesScreen.po_reytingu_d0b00645') },
      { value: 'name', label: t('map:screens.tabs.PlacesScreen.sortByName') },
      { value: 'rating_count', label: t('map:screens.tabs.PlacesScreen.sortByRatingCount') },
      { value: 'source_count', label: t('map:screens.tabs.PlacesScreen.sortBySourceCount') },
      { value: 'distance', label: originName
        ? t('travel:components.listTravel.sortings.distanceFromCity', { city: originName })
        : t('places:catalog.chooseDistanceCity') },
    ],
    [originName, t],
  )
  const activeSortLabel =
    sortOptions.find((option) => option.value === sort)?.label ?? sortOptions[0].label
  return (
    <Menu
      visible={visible}
      onDismiss={onDismiss}
      contentStyle={styles.countryMenuContent}
      {...(isWeb ? {
        accessibilityLabel: t('map:screens.tabs.PlacesScreen.vybrat_sortirovku_c333ebd7'),
        keyboardAnchorRef: sortAnchor,
      } : null)}
      anchor={
        <Pressable
          ref={sortAnchor}
          onPress={onShow}
          accessibilityRole="button"
          accessibilityLabel={t('map:screens.tabs.PlacesScreen.sortSelection', { sort: activeSortLabel })}
          accessibilityState={{ expanded: visible }}
          {...(isWeb ? webAccessibilityProps({ 'aria-haspopup': 'menu', 'aria-expanded': visible }) : null)}
          testID="places-sort-select"
          style={({ pressed }) => [
            styles.sortSelect,
            anchorStyleActive && styles.sortSelectActive,
            pressed && PRESSED_OPACITY,
          ]}
        >
          <View style={styles.iconSlot16}>
            <Feather
              name="bar-chart-2"
              size={16}
              color={anchorStyleActive ? colors.primary : colors.textMuted}
            />
          </View>
          <Text
            style={[styles.sortSelectValue, anchorStyleActive && styles.sortSelectValueActive]}
            numberOfLines={1}
          >
            {activeSortLabel}
          </Text>
          <View style={styles.iconSlot16}>
            <Feather name="chevron-down" size={16} color={colors.textMuted} />
          </View>
        </Pressable>
      }
    >
      {sortOptions.map((option) => (
        <Menu.Item
          key={option.value}
          style={styles.countryMenuItem}
          title={option.label}
          onPress={() => onSelect(option.value)}
          accessibilityState={{ checked: sort === option.value }}
          {...(isWeb ? { role: 'menuitemradio' as const } : null)}
          leadingIcon={({ size }) => (
            <Feather
              name={sort === option.value ? 'check-circle' : 'circle'}
              size={size}
              color={sort === option.value ? colors.primary : colors.textMuted}
            />
          )}
          titleStyle={sort === option.value ? styles.countryMenuItemTextActive : styles.countryMenuItemText}
        />
      ))}
    </Menu>
  )
}

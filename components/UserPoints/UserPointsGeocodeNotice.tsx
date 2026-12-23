import React, { useMemo } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { addressSearchFailureText } from '@/components/MapPage/addressSearchPresentation'
import { asBottomDimension } from '@/components/layout/bottomChromeInset'
import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'

import type { UserPointsGeocodeState } from './useUserPointsGeocode'

type Props = {
  geocode: Pick<UserPointsGeocodeState, 'query' | 'status' | 'canLookup' | 'failure' | 'coolingDown' | 'request' | 'retry'>
  /** Нижняя граница оверлея над доком (`useScrollBottomPadding`). */
  bottomInset?: number | string
}

/**
 * #4449: поиск места на карте «Моих точек», когда в коллекции по запросу ничего
 * нет. Запрос уходит только по действию — кнопке здесь или Enter в поле поиска;
 * здесь же — «ищем», «не нашли» и отказ шлюза с повтором. Без отказа с повтором
 * лимит читался бы как «ничего не найдено».
 */
export function UserPointsGeocodeNotice({ geocode, bottomInset = 0 }: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { query, status, canLookup, failure } = geocode

  if (status === 'found' || (status === 'idle' && !canLookup)) return null

  const frame = (node: React.ReactNode) => (
    <View
      pointerEvents="box-none"
      testID="userpoints-geocode-safe"
      style={[styles.safe, { bottom: asBottomDimension(bottomInset) }]}
    >
      {node}
    </View>
  )

  if (status === 'idle') {
    return frame(
      <View style={[styles.root, styles.neutral]} testID="userpoints-geocode-prompt">
        <Button
          testID="userpoints-geocode-request"
          label={i18nT('map:addressSearch.mapLookup.action', { query })}
          variant="ghost"
          size="sm"
          icon={<Feather name="search" size={14} color={colors.primaryDark} />}
          onPress={geocode.request}
        />
      </View>
    )
  }

  if (status === 'pending') {
    return frame(
      <View style={[styles.root, styles.neutral]} testID="userpoints-geocode-pending" accessibilityLiveRegion="polite">
        <ActivityIndicator size="small" color={colors.primaryDark} />
        <Text style={styles.text}>{i18nT('map:addressSearch.mapLookup.pending', { query })}</Text>
      </View>,
    )
  }

  if (status === 'empty') {
    return frame(
      <View style={[styles.root, styles.neutral]} testID="userpoints-geocode-empty" accessibilityLiveRegion="polite">
        <Feather name="info" size={16} color={colors.textMuted} />
        <Text style={styles.text}>{i18nT('map:addressSearch.mapLookup.empty', { query })}</Text>
      </View>,
    )
  }

  return frame(
    <View style={[styles.root, styles.warning]} testID="userpoints-geocode-failure" accessibilityLiveRegion="polite">
      <Feather name="alert-circle" size={16} color={colors.warning} />
      <Text style={styles.text}>{addressSearchFailureText(failure ?? 'unavailable')}</Text>
      <Button
        testID="userpoints-geocode-retry"
        label={i18nT('map:components.UserPoints.PointsList.povtorit_0641a83c')}
        variant="ghost"
        size="sm"
        onPress={geocode.retry}
        disabled={geocode.coolingDown}
      />
    </View>,
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    safe: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    root: {
      position: 'absolute',
      top: DESIGN_TOKENS.spacing.md,
      left: DESIGN_TOKENS.spacing.md,
      right: DESIGN_TOKENS.spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      paddingLeft: DESIGN_TOKENS.spacing.md,
      paddingRight: DESIGN_TOKENS.spacing.xs,
      paddingVertical: DESIGN_TOKENS.spacing.xs,
      borderRadius: DESIGN_TOKENS.radii.md,
      borderWidth: 1,
    },
    neutral: {
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    warning: {
      borderColor: colors.warningAlpha40,
      backgroundColor: colors.warningSoft,
    },
    text: {
      flex: 1,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      color: colors.text,
    },
  })

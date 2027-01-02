import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import PublicTripDetail from '@/components/trips/PublicTripDetail'
import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import KeyboardFormScrollView from '@/components/ui/KeyboardFormScrollView'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'

export default function TripDetailScreen() {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const dockReserve = useScrollBottomPadding(DESIGN_TOKENS.spacing.xl)
  const params = useLocalSearchParams<{ id?: string }>()
  const tripId = Number(params.id)

  // Пустой footer — намеренно отдельный layout-node, а не padding ScrollView:
  // Android на реальном устройстве не оставлял contentContainer padding
  // достижимым после последней CTA. Место под клавиатурой и прокрутку к полю формы
  // «Хочу поехать» даёт KeyboardFormScrollView (#5557), footer о ней не знает.
  return (
    <KeyboardFormScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="trip-detail-scroll"
    >
      <View style={styles.inner}>
        {Number.isFinite(tripId) ? <PublicTripDetail tripId={tripId} /> : null}
      </View>
      <View
        accessible={false}
        pointerEvents="none"
        style={{ height: asBottomDimension(dockReserve) }}
        testID="trip-detail-bottom-reserve"
      />
    </KeyboardFormScrollView>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { padding: 16, alignItems: 'center' },
    inner: { width: '100%', maxWidth: 760 },
  })

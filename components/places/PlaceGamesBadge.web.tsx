import Feather from '@expo/vector-icons/Feather'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import LazyActivitySlot from '@/components/games/slot/LazyActivitySlot'
import { slotTarget } from '@/components/games/slot/slotPlacement'
import BottomSheet from '@/components/ui/BottomSheet'
import CardActionPressable from '@/components/ui/CardActionPressable'
import { Body } from '@/components/ui/Typography'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'

/** The aggregate is sufficient for a generic badge, not for claiming a coloring sheet.
 * Fetch the shared place slot only on demand; the catalog never requests per-card games.
 */
export default function PlaceGamesBadge({ id, count }: { id: string; count: number }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [open, setOpen] = useState(false)
  const target = Number.isSafeInteger(count) && count > 0 ? slotTarget('place', id) : null
  if (!target) return null
  const label = t('gamesStatic:placeGamesBadge')
  return (
    <View>
      <CardActionPressable
        onPress={() => setOpen(true)}
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        aria-haspopup="dialog"
        testID="place-games-badge"
        style={styles.button}
      >
        <View style={[styles.chip, { backgroundColor: colors.backgroundSecondary }]}>
          <Feather name="edit-3" size={16} color={colors.primaryDark} aria-hidden />
          <Text style={{ color: colors.text }}>{label}</Text>
          <Feather name="chevron-right" size={16} color={colors.textMuted} aria-hidden />
        </View>
      </CardActionPressable>
      {open && (
        <BottomSheet visible onClose={() => setOpen(false)} title={t('gamesStatic:slotTitle')}>
          <LazyActivitySlot
            target={target}
            placement="place_card"
            variant="sheet"
            pendingFallback={<Body muted>{t('gamesStatic:loading')}</Body>}
            unavailableFallback={<Body muted>{t('gamesStatic:placeGamesEmpty')}</Body>}
          />
        </BottomSheet>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  button: { minWidth: 44, minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999 },
})

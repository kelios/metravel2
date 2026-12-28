import { useSyncExternalStore } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import Button from '@/components/ui/Button'
import { Caption } from '@/components/ui/Typography'
import { guestTransferNotice, subscribeGuestTransfer } from '@/hooks/guestTravelTransfer'
import { useTranslation } from '@/i18n/LocaleProvider'

export default function GuestTransferNotice({ owner, style }: { owner: string; style: StyleProp<ViewStyle> }) {
  const { t } = useTranslation()
  const notice = useSyncExternalStore(subscribeGuestTransfer, () => guestTransferNotice(owner), () => undefined)
  if (!notice) return null
  const retry = notice.kind === 'retry'
  return (
    <View style={style}>
      <Caption style={styles.caption}>
        {retry
          ? t('sharedStatic:favorites.transferIncomplete')
          : t('travel:components.travel.FavoriteButton.sohraneno_na_etom_ustroystve_cdc5e362')}
      </Caption>
      <View style={styles.action}>
        <Button
          style={styles.button}
          size="sm"
          variant="outline"
          label={retry
            ? t('sharedStatic:favorites.retry')
            : t('travel:components.travel.OptimizedFavoriteButton.dobavit_v_hochu_poehat_c9b63a42')}
          accessibilityLabel={retry ? t('sharedStatic:favorites.retryTransfer') : undefined}
          onPress={notice.accept}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  caption: { flex: 1, minWidth: 0 },
  action: { maxWidth: '50%' },
  button: { minHeight: 44, maxWidth: 180 },
})

import { Text, View } from 'react-native'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import type { GalleryItem } from './types'

export type GalleryRecovery = {
  busy: boolean
  retry: (item: GalleryItem) => void
  replace: (item: GalleryItem) => void
  dismiss: (item: GalleryItem) => void
}

export function GalleryUploadFailure({ item, position, recovery }: {
  item: GalleryItem; position: number; recovery: GalleryRecovery
}) {
  useLocaleRevision()
  const colors = useThemedColors()
  const retry = item.failure === 'retry'
  const actionable = retry || item.failure === 'replace'
  const label = retry ? i18nT('common:gallery.retryPhoto') : i18nT('common:gallery.replacePhoto')
  const dismiss = actionable ? i18nT('common:gallery.removeLocal') : i18nT('common:action.close')
  const message = retry ? i18nT('common:gallery.temporary')
    : item.failure === 'unknown' ? i18nT('common:gallery.unconfirmed')
      : item.failure === 'replace' ? i18nT('common:gallery.invalidPhoto')
        : i18nT('travel:components.travel.gallery.ImageGallery.oshibka_zagruzki_178f1fc0')
  const accessibleName = (action: string) => i18nT('common:gallery.actionPhoto', { action, position })
  return (
    <View testID="gallery-upload-failure" style={{ width: '100%', gap: DESIGN_TOKENS.spacing.xs }}>
      <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>
        {i18nT('travel:components.travel.gallery.GalleryGrid.izobrazhenie_galerei_value1_57b84c61', { value1: position })}
        {' · '}{item.error ? item.error + ' ' : ''}{message}
      </Text>
      {actionable ? (
        <ButtonGroup>
          <Button testID="gallery-upload-dismiss" label={dismiss} accessibilityLabel={accessibleName(dismiss)}
            disabled={recovery.busy} variant="ghost" onPress={() => recovery.dismiss(item)} />
          <Button testID={retry ? 'gallery-upload-retry' : 'gallery-upload-replace'}
            label={label} accessibilityLabel={accessibleName(label)} disabled={recovery.busy}
            variant="primary" onPress={() => retry ? recovery.retry(item) : recovery.replace(item)} />
        </ButtonGroup>
      ) : (
        <Button testID="gallery-upload-dismiss" label={dismiss} accessibilityLabel={accessibleName(dismiss)}
          disabled={recovery.busy} variant="secondary" onPress={() => recovery.dismiss(item)} />
      )}
    </View>
  )
}

import Feather from '@expo/vector-icons/Feather'
import { useState } from 'react'
import { View } from 'react-native'

import Button from '@/components/ui/Button'
import { Body } from '@/components/ui/Typography'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { trackGamePdfDownload, type GameKind, type GamePdfAsset, type GameSource } from '@/utils/gameAnalytics'
import { startGameFileAction } from '@/utils/games/gameFileAction'

type PdfAnalytics = { activityId: string; kind: GameKind; source: GameSource; asset: GamePdfAsset }

export default function GamesPdfButton({ url, label, variant, accessibilityLabel, analytics, onDownloadStart }: {
  url: string; label: string; accessibilityLabel?: string; variant?: 'primary' | 'outline'; analytics: PdfAnalytics
  /** Скачивание началось: блок «В дорогу» отмечает нажатие на свой элемент (#4275). */
  onDownloadStart?: () => void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [status, setStatus] = useState<'idle' | 'started' | 'failed'>('idle')

  // Сайт качает файл в этой вкладке, приложение открывает его по адресу сайта (`gameFileAction`).
  async function download() {
    const started = await startGameFileAction(url)
    if (started) trackGamePdfDownload(analytics, analytics.asset)
    if (started) onDownloadStart?.()
    setStatus(started ? 'started' : 'failed')
  }

  return (
    <View>
      <Button
        label={label}
        accessibilityLabel={accessibilityLabel}
        variant={variant}
        size="sm"
        icon={<Feather name="download" size={16} color={variant === 'outline' ? colors.text : colors.textOnPrimary} />}
        onPress={() => { void download() }}
      />
      {status === 'failed' && <Body accessibilityRole="alert">{t('gamesStatic:pdfError')}</Body>}
      {/* #4297: браузер качает файл без смены экрана — подтверждение объявляется рядом с кнопкой. */}
      <Body variant="small" muted aria-live="polite">{status === 'started' ? t('gamesStatic:pdfStarted') : ''}</Body>
    </View>
  )
}

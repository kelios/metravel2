import Feather from '@expo/vector-icons/Feather'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import Button from '@/components/ui/Button'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { trackGamePdfDownload, type GameKind, type GamePdfAsset, type GameSource } from '@/utils/gameAnalytics'
import { startGameFileAction } from '@/utils/games/gameFileAction'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

type PdfAnalytics = { activityId: string; kind: GameKind; source: GameSource; asset: GamePdfAsset }
type PdfVariant = 'primary' | 'soft' | 'ghost'

/**
 * Скачать PDF занятия. Обычный вид — кнопка с подписью и строкой состояния под ней (страница
 * занятия, книжка в каталоге). `compact` — пилюля «⤓ PDF» высотой 32 px внутри области нажатия
 * 44×44 (#4410): второе действие карточки рядом со ссылкой на занятие. Состояние пилюля
 * показывает значком, а скринридеру объявляет скрытой строкой.
 */
export default function GamesPdfButton({ url, label, variant, accessibilityLabel, analytics, compact = false, testID, onDownloadStart }: {
  url: string; label: string; accessibilityLabel?: string; variant?: PdfVariant; analytics: PdfAnalytics
  compact?: boolean
  testID?: string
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

  if (compact) {
    const failed = status === 'failed'
    const icon = status === 'started' ? 'check' : failed ? 'alert-circle' : 'download'
    const ink = failed ? colors.danger : colors.primaryText
    return (
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? label}
          onPress={() => { void download() }}
          testID={testID}
          style={styles.hit}
        >
          {({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => (
            <View style={[styles.pill, {
              backgroundColor: colors.primaryLight,
              borderColor: hovered || pressed ? colors.primary : colors.border,
            }]}>
              <Feather name={icon} size={15} color={ink} aria-hidden />
              <Text style={[styles.pillLabel, { color: ink }]}>{label}</Text>
            </View>
          )}
        </Pressable>
        {/* #4297: браузер качает файл без смены экрана — подтверждение объявляется рядом с кнопкой. */}
        {failed
          ? <Text accessibilityRole="alert" style={styles.srOnly}>{t('gamesStatic:pdfError')}</Text>
          : <Text aria-live="polite" style={styles.srOnly}>{status === 'started' ? t('gamesStatic:pdfStarted') : ''}</Text>}
      </View>
    )
  }

  const ink = variant === 'ghost' ? colors.text : variant === 'soft' ? colors.primaryText : colors.textOnPrimary
  return (
    <View>
      <Button
        label={label}
        accessibilityLabel={accessibilityLabel}
        variant={variant}
        size="sm"
        icon={<Feather name="download" size={16} color={ink} />}
        onPress={() => { void download() }}
        testID={testID}
      />
      {status === 'failed' && <Body accessibilityRole="alert">{t('gamesStatic:pdfError')}</Body>}
      {/* #4297: браузер качает файл без смены экрана — подтверждение объявляется рядом с кнопкой. */}
      <Body variant="small" muted aria-live="polite">{status === 'started' ? t('gamesStatic:pdfStarted') : ''}</Body>
    </View>
  )
}

const styles = StyleSheet.create({
  hit: { minWidth: touchTarget.minWidth, minHeight: touchTarget.minHeight, alignItems: 'center', justifyContent: 'center' },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, height: 32,
    paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: radii.pill,
  },
  pillLabel: { fontSize: 13, lineHeight: 16, fontWeight: '600' },
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
})

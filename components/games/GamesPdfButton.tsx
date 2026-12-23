import Feather from '@expo/vector-icons/Feather'
import { useState } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { trackGamePdfDownload, type GameKind, type GamePdfAsset, type GameSource } from '@/utils/gameAnalytics'
import { isGameFilePrintAvailable, startGameFileAction, startGamePrintAction } from '@/utils/games/gameFileAction'

const { radii, spacing, touchTarget } = DESIGN_TOKENS

type PdfAnalytics = { activityId: string; kind: GameKind; source: GameSource; asset: GamePdfAsset }
type PdfVariant = 'primary' | 'soft' | 'ghost'

/**
 * Скачать PDF занятия. Обычный вид — кнопка с подписью и строкой состояния под ней (страница
 * занятия, книжка в каталоге). `compact` — пилюля «⤓ PDF» высотой 32 px внутри области нажатия
 * 44×44 (#4410): второе действие карточки рядом со ссылкой на занятие. Состояние пилюля
 * показывает значком, а скринридеру объявляет скрытой строкой.
 */
export default function GamesPdfButton({ url, label, variant, accessibilityLabel, documentTitle, analytics, compact = false, testID, onDownloadStart }: {
  url: string; label: string; accessibilityLabel?: string; variant?: PdfVariant; analytics: PdfAnalytics
  /** Title of the shared/printed PDF, so sibling native buttons don't all have the same name. */
  documentTitle?: string
  compact?: boolean
  testID?: string
  /** Скачивание началось: блок «В дорогу» отмечает нажатие на свой элемент (#4275). */
  onDownloadStart?: () => void
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [status, setStatus] = useState<'idle' | 'busy' | 'started' | 'failed'>('idle')
  const native = Platform.OS !== 'web'
  const actionLabel = native ? t('gamesStatic:pdfShareNative') : label
  const nativeName = (action: string) => documentTitle
    ? t('gamesStatic:deckAction', { action, deck: documentTitle })
    : action
  const name = native ? nativeName(actionLabel) : accessibilityLabel ?? label
  const printLabel = t('gamesStatic:pdfPrintNative')
  const successMessage = native ? '' : t('gamesStatic:pdfStarted')
  const errorMessage = native ? t('gamesStatic:pdfErrorNative') : t('gamesStatic:pdfError')
  const canPrint = native && !compact && isGameFilePrintAvailable()

  // On native the action opens the share sheet with a cached PDF.
  async function download() {
    setStatus('busy')
    const started = await startGameFileAction(url)
    if (started) trackGamePdfDownload(analytics, analytics.asset)
    if (started) onDownloadStart?.()
    setStatus(started ? 'started' : 'failed')
  }

  async function print() {
    setStatus('busy')
    const result = await startGamePrintAction(url)
    setStatus(result === 'printed' ? 'started' : result === 'cancelled' ? 'idle' : 'failed')
  }

  if (compact) {
    const failed = status === 'failed'
    const icon = status === 'started' ? 'check' : failed ? 'alert-circle' : native ? 'share' : 'download'
    const ink = failed ? colors.danger : colors.primaryText
    return (
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={name}
          disabled={status === 'busy'}
          onPress={() => { void download() }}
          testID={testID}
          style={styles.hit}
        >
          {({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => (
            <View style={[styles.pill, {
              backgroundColor: colors.primaryLight,
              borderColor: hovered || pressed ? colors.primary : colors.border,
            }]}>
              <Feather name={icon} size={16} color={ink} aria-hidden />
              <Text style={[styles.pillLabel, { color: ink }]}>{label}</Text>
            </View>
          )}
        </Pressable>
        {/* #4297: браузер качает файл без смены экрана — подтверждение объявляется рядом с кнопкой. */}
        {failed
          ? <Text accessibilityRole="alert" style={styles.srOnly}>{errorMessage}</Text>
          : <Text aria-live="polite" style={styles.srOnly}>{status === 'started' ? successMessage : ''}</Text>}
      </View>
    )
  }

  const ink = variant === 'ghost' ? colors.text : variant === 'soft' ? colors.primaryText : colors.textOnPrimary
  const fileButton = (
    <Button
      label={actionLabel}
      accessibilityLabel={name}
      disabled={status === 'busy'}
      variant={variant}
      size="sm"
      icon={<Feather name={native ? 'share' : 'download'} size={16} color={ink} />}
      onPress={() => { void download() }}
      testID={testID}
    />
  )
  return (
    <View>
      {canPrint ? (
        // Ширина по подписи: кнопка PDF стоит в чужом ряду и своей ширины не имеет.
        <ButtonGroup fill={false}>
          <Button label={printLabel} accessibilityLabel={nativeName(printLabel)} variant="soft"
            disabled={status === 'busy'} onPress={() => { void print() }} />
          {fileButton}
        </ButtonGroup>
      ) : fileButton}
      {status === 'failed' && <Body accessibilityRole="alert">{errorMessage}</Body>}
      {/* #4297: браузер качает файл без смены экрана — подтверждение объявляется рядом с кнопкой. */}
      <Body variant="small" muted aria-live="polite">{status === 'started' ? successMessage : ''}</Body>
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

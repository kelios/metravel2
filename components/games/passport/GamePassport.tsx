import Feather from '@expo/vector-icons/Feather'
import type { Href } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { formatDate, formatInteger, getActiveLocale } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { buildExplicitLoginHref } from '@/utils/authNavigation'
import { startGameFileAction } from '@/utils/games/gameFileAction'
import { buildCanonicalUrl } from '@/utils/seo'
import { shareOrCopy } from '@/utils/shareOrCopy'
import { useGamePassport } from './useGamePassport'

const { spacing, radii, touchTarget } = DESIGN_TOKENS
const STAMP_SIZE = 76

function PassportActions({ total }: { total: number }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [notice, setNotice] = useState<'pdfStarted' | 'pdfError' | 'shareCopied' | 'shareFailed' | null>(null)
  const [busy, setBusy] = useState(false)

  async function share() {
    setBusy(true)
    const text = t('gamesStatic:passportShareText', { total: formatInteger(total) })
    const url = buildCanonicalUrl('/games')
    const message = `${text} ${url}`
    const result = await shareOrCopy({
      web: { title: t('gamesStatic:passportTitle'), text, url },
      native: { message }, copyText: message,
    })
    setNotice(result === 'copied' ? 'shareCopied' : result === 'failed' || result === 'unavailable' ? 'shareFailed' : null)
    setBusy(false)
  }

  async function download() {
    const started = await startGameFileAction(`/game-passport/${getActiveLocale()}.pdf`)
    setNotice(started ? 'pdfStarted' : 'pdfError')
  }

  const messages = {
    pdfStarted: t('gamesStatic:pdfStarted'), pdfError: t('gamesStatic:pdfError'),
    shareCopied: t('gamesStatic:shareCopied'), shareFailed: t('gamesStatic:shareFailed'),
  }
  return (
    <>
      <ButtonGroup>
        <Button
          testID="game-passport-pdf" label={t('gamesStatic:passportBooklet')} variant="soft"
          icon={<Feather name="download" size={16} color={colors.primaryText} aria-hidden />}
          onPress={() => { void download() }}
        />
        <Button
          testID="game-passport-share" label={t('gamesStatic:passportShare')} variant="soft" loading={busy}
          icon={<Feather name="share-2" size={16} color={colors.primaryText} aria-hidden />}
          onPress={() => { void share() }}
        />
      </ButtonGroup>
      {notice && <Body variant="small" aria-live="polite">{messages[notice]}</Body>}
    </>
  )
}

export default function GamePassport() {
  const passport = useGamePassport()
  const { t } = useTranslation()
  const colors = useThemedColors()
  if (!passport) return null

  const { guest, stamps, activities, formats, firstHref } = passport
  const ink = colors.warningDark
  // Пороги паспорта #4291. Клиент показывает только прогресс, значки выдаёт сервер.
  const metrics = [
    { icon: 'check-circle', label: t('gamesStatic:passportActivities'), count: activities, goal: 1 },
    { icon: 'map-pin', label: t('gamesStatic:passportPlaces'), count: stamps.length, goal: 3 },
    { icon: 'grid', label: t('gamesStatic:passportFormats'), count: formats, goal: 3 },
  ] as const

  return (
    <View testID="game-passport" style={[styles.card, guest && styles.guest, {
      backgroundColor: colors.surface, borderColor: colors.border,
    }]}>
      <Heading level={2}>{t('gamesStatic:passportTitle')}</Heading>
      <Body muted>{t('gamesStatic:passportHint')}</Body>
      <View style={[styles.row, styles.page, { backgroundColor: colors.warningSoft }]}>
        {stamps.map(stamp => (
          <View key={stamp.key} testID="game-passport-stamp" style={styles.entry}>
            <View style={[styles.circle, styles.seal, { borderColor: ink }]}>
              <View style={[styles.ring, { borderColor: ink }]}>
                <Feather name="compass" size={25} color={ink} aria-hidden />
                <Body color={ink} style={styles.date}>
                  {formatDate(stamp.day, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })}
                </Body>
              </View>
            </View>
            <Body variant="small" align="center" color={ink} style={styles.place}>{stamp.label}</Body>
          </View>
        ))}
        {Array.from({ length: Math.max(0, 3 - stamps.length) }, (_, index) => (
          <View key={index} testID="game-passport-slot" aria-hidden style={[styles.circle, styles.empty, { borderColor: ink }]} />
        ))}
      </View>
      {!stamps.length && (firstHref ? (
        <LinkPressable testID="game-passport-first" href={firstHref as Href} style={styles.link}>
          <Body variant="strong" color={colors.primaryText} style={styles.label}>{t('gamesStatic:passportFirst')}</Body>
          <Feather name="arrow-right" size={18} color={colors.primaryText} aria-hidden />
        </LinkPressable>
      ) : (
        <View style={styles.link}><Body muted aria-live="polite">{t('gamesStatic:activityLoading')}</Body></View>
      ))}
      <View style={styles.metrics}>
        {metrics.map(({ icon, label, count, goal }) => (
          <View key={icon} style={styles.metric}>
            <View style={styles.progress}>
              <Feather name={icon} size={16} color={colors.primaryText} aria-hidden />
              <Body variant="strong">{`${formatInteger(Math.min(count, goal))}/${formatInteger(goal)}`}</Body>
            </View>
            <Body variant="small" align="center">{label}</Body>
          </View>
        ))}
      </View>
      <PassportActions total={stamps.length} />
      {guest && (
        <LinkPressable
          testID="game-passport-guest" style={styles.link}
          href={buildExplicitLoginHref({ redirect: '/profile?tab=overview', intent: 'profile' }) as Href}
        >
          <Feather name="user" size={16} color={colors.primaryText} aria-hidden />
          <Body color={colors.primaryText} style={styles.label}>{t('gamesStatic:passportGuest')}</Body>
        </LinkPressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, gap: spacing.sm },
  guest: { alignSelf: 'center', width: '94%', maxWidth: 480, marginVertical: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  page: { alignItems: 'flex-start', justifyContent: 'center', paddingVertical: spacing.md, borderRadius: radii.md },
  entry: { width: '30%', minWidth: STAMP_SIZE, maxWidth: 136, alignItems: 'center', gap: spacing.xs },
  circle: { width: STAMP_SIZE, height: STAMP_SIZE, borderRadius: STAMP_SIZE / 2 },
  empty: { borderWidth: 1, borderStyle: 'dashed', opacity: 0.6 },
  seal: { borderWidth: 2, padding: 2, transform: [{ rotate: '-6deg' }] },
  ring: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill, borderWidth: 1 },
  date: { fontWeight: '700', fontSize: 10, lineHeight: 16 },
  place: { width: '100%' },
  link: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, minHeight: touchTarget.minHeight },
  label: { flexShrink: 1 },
  metrics: { flexDirection: 'row', gap: spacing.xs, paddingVertical: spacing.xs },
  metric: { flex: 1, alignItems: 'center' },
  progress: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
})

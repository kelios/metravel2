import { memo, useMemo } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'

import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { AdventCampaignView, AdventDoorView } from '@/hooks/useAdventCampaign'
import type { AdventSyncState } from '@/hooks/useAdventApi'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import AdventHeader, { isAdventPrelaunch } from './AdventHeader'
import AdventWindowLegend from './AdventWindowLegend'
import AdventReminderButton from './AdventReminderButton'
import AdventBonusDoors from './AdventBonusDoors'
import AdventShareCard from './AdventShareCard'
import { adventTaskCreditsOnOpen } from '@/utils/advent/adventGames'
import { globalFocusStyles } from '@/styles/globalFocus'
import { doorName, formatDoorDate, todayDoorGiftTitle } from './adventDoorVisuals'

type Props = {
  campaign: AdventCampaignView
  streak: number
  syncState: AdventSyncState
  preview?: boolean
  /** Дверцы ещё нельзя открывать: конфиг или локальный прогресс не готовы. */
  disabled: boolean
  onPressDoor: (door: AdventDoorView) => void
}

/** Всё, кроме самого дома: дверца дня, прогресс, бонусы, шеринг и правила. */
function AdventDockContent({ campaign, streak, syncState, preview, disabled, onPressDoor }: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { todayDoor } = campaign
  const unfinished = campaign.doors.filter(door => door.state === 'opened' && !adventTaskCreditsOnOpen(door.task))

  return (
    <View style={styles.stack}>
      {todayDoor ? (
        <View style={styles.todayCard} testID="advent-today-action">
          <Text style={styles.todayDate}>{formatDoorDate(todayDoor.date)}</Text>
          <Text style={styles.todayTitle}>
            {i18nT('adventStatic:home.today', {
              value1: doorName(todayDoor),
              value2: todayDoorGiftTitle(todayDoor),
            })}
          </Text>
          <Button
            label={todayDoor.state === 'available' ? i18nT('adventStatic:home.cta') : i18nT('adventStatic:profile.cta')}
            disabled={disabled || todayDoor.state === 'locked'}
            onPress={() => onPressDoor(todayDoor)}
            testID="advent-today-open"
            labelNumberOfLines={2}
            fullWidth
          />
        </View>
      ) : null}
      <AdventHeader
        openedCount={campaign.openedCount}
        doneCount={campaign.doneCount}
        streak={streak}
        nextDoor={campaign.nextDoor}
        now={campaign.now}
        hydrated={campaign.hydrated}
        syncState={syncState}
      />
      {campaign.hydrated && !isAdventPrelaunch(campaign.openedCount, campaign.nextDoor) ? <AdventWindowLegend /> : null}
      {!preview && campaign.hydrated && campaign.openedCount > 0 ? (
        <View style={styles.unfinishedList} testID="advent-unfinished-list">
          <Text style={styles.todayTitle} accessibilityRole="header">{i18nT('adventStatic:panel.unfinished')}</Text>
          {unfinished.length === 0 ? <Text style={styles.rules}>{i18nT('adventStatic:panel.unfinishedEmpty')}</Text> : unfinished.map(door => {
            const name = doorName(door)
            const date = formatDoorDate(door.date)
            const label = door.secret ? `${name} · ${date}` : `${name} · ${date} · ${door.gift.title}`
            return <Pressable key={door.day} onPress={() => onPressDoor(door)} disabled={disabled}
              style={[styles.unfinishedRow, globalFocusStyles.focusable]} accessibilityRole="button"
              accessibilityLabel={label} testID={`advent-unfinished-${door.day}`}>
              <Text style={styles.unfinishedText}>{label}</Text>
            </Pressable>
          })}
        </View>
      ) : null}
      {!preview && campaign.hydrated ? (
        <AdventReminderButton doors={campaign.doors} todayIso={campaign.today} now={campaign.now} year={campaign.campaign.year} placement="dock" />
      ) : null}
      <AdventBonusDoors doors={campaign.doors} disabled={disabled} onPressDoor={onPressDoor} />
      {!preview && campaign.hydrated && campaign.openedCount > 0 ? (
        <AdventShareCard openedCount={campaign.openedCount} streak={streak} year={campaign.campaign.year} />
      ) : null}
      <Text style={styles.intro}>{i18nT('adventStatic:page.intro')}</Text>
      <Text style={styles.rules}>{i18nT('adventStatic:page.rules')}</Text>
    </View>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    stack: { gap: DESIGN_TOKENS.spacing.md },
    todayCard: { padding: DESIGN_TOKENS.spacing.md, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primarySoft, borderRadius: DESIGN_TOKENS.radii.lg, gap: DESIGN_TOKENS.spacing.xs },
    unfinishedList: { gap: DESIGN_TOKENS.spacing.xs },
    unfinishedRow: { minHeight: Platform.OS === 'android' ? 48 : 44, justifyContent: 'center', paddingHorizontal: DESIGN_TOKENS.spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: DESIGN_TOKENS.radii.sm },
    unfinishedText: { color: colors.text, fontSize: 13, lineHeight: 18 },
    todayDate: { fontSize: 13, lineHeight: 18, color: colors.primaryDark, fontWeight: '600' },
    todayTitle: { fontSize: 18, lineHeight: 25, color: colors.text, fontWeight: '700' },
    intro: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
    rules: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  })

export default memo(AdventDockContent)

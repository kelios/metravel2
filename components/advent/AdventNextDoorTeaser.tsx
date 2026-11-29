import { memo, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { AdventPaperPalette } from '@/constants/adventVisuals'
import { isoDateToLocalMidnight, toLocalIsoDate } from '@/constants/advent'
import type { AdventDoorView } from '@/hooks/useAdventCampaign'
import { translate as i18nT } from '@/i18n'
import { doorName } from './adventDoorVisuals'
import { doorTaskLabel } from './adventNextDoor'

type Props = {
  nextDoor: AdventDoorView
  todayIso: string
  paper: AdventPaperPalette
  children?: ReactNode
}

const dayAfter = (iso: string): string => {
  const date = isoDateToLocalMidnight(iso)
  date.setDate(date.getDate() + 1)
  return toLocalIsoDate(date)
}

/**
 * «Крючок» на следующую дверцу в листе дверцы дня (#3517): что за задание ждёт,
 * без подарка. Между бонусными дверцами бывает неделя — тогда «Следующая дверца»,
 * а не «Завтра»; дата уже в имени бонусной дверцы, отдельной строкой её не повторяем.
 */
function AdventNextDoorTeaser({ nextDoor, todayIso, paper, children }: Props) {
  const tomorrow = nextDoor.date === dayAfter(todayIso)
  return (
    <View style={[styles.box, { borderColor: paper.edge }]} testID="advent-next-door">
      <View style={styles.row}>
        <Feather name="sunrise" size={16} color={paper.gold} />
        <Text style={[styles.heading, { color: paper.ink }]}>
          {tomorrow ? i18nT('adventStatic:next.tomorrow') : i18nT('adventStatic:next.later')}
        </Text>
      </View>
      <Text style={[styles.line, { color: paper.ink }]} testID="advent-next-door-line">
        {i18nT('adventStatic:home.today', { value1: doorName(nextDoor), value2: doorTaskLabel(nextDoor) })}
      </Text>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderTopWidth: 1, paddingTop: DESIGN_TOKENS.spacing.md, gap: DESIGN_TOKENS.spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
  heading: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  line: { fontSize: 15, lineHeight: 21 },
})

export default memo(AdventNextDoorTeaser)

import { useCallback, useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import ActivitySlotCard from '@/components/games/slot/ActivitySlotCard'
import { SlotCatalogLink } from '@/components/games/slot/ActivitySlotRow'
import { useGameCatalog } from '@/components/games/useGameActivities'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useLocalCalendarDate } from '@/hooks/useLocalCalendarDate'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { getActiveLocale } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { trackGameSlotClick, trackGameSlotImpression, type GameSlotRef } from '@/utils/gameAnalytics'
import { webDataSetProps } from '@/utils/webProps'
import { selectHomeGames } from './homeGamesRules'
import { homeGamesSeason, type HomeGamesSeason } from './homeGamesSeason'
import { homeColoringPresentation } from './homeColoringMetadata'

const { spacing } = DESIGN_TOKENS

const TITLE_KEYS = {
  default: 'homeStatic:homeGames.title.default',
  winter: 'homeStatic:homeGames.title.winter',
  spring: 'homeStatic:homeGames.title.spring',
  may: 'homeStatic:homeGames.title.may',
  summer: 'homeStatic:homeGames.title.summer',
  autumn: 'homeStatic:homeGames.title.autumn',
} as const satisfies Record<HomeGamesSeason | 'default', string>

/**
 * Секция «Игры в дорогу» на главной (#4283): сезонный заголовок, до трёх карточек общего
 * каталога и ссылка «Все игры в дорогу». Карточка — общая компактная карточка занятия
 * (`ActivitySlotCard`, во всю колонку сетки, #4410). Приходит общим ленивым модулем встроек игр
 * (`gamesEmbedModules`) за рамкой `HomeGamesSlot`; в стартовый чанк главной из неё не
 * попадает ни строки.
 *
 * Пока каталог читается — ничего не рисует: место держит рамка слота (CSS-резерв
 * `homeResponsiveCss.js`). Пустой каталог или сбой — пустой маркер `data-home-games="empty"`,
 * по которому рамка снимает резерв и отступ: секции нет и места под неё нет.
 */
export default function HomeGamesSection() {
  const { t } = useTranslation()
  const today = useLocalCalendarDate()
  const catalog = useGameCatalog()
  const uiLocale = getActiveLocale()
  const items = useMemo(
    () => (catalog.data ? selectHomeGames(catalog.data, uiLocale) : null),
    [catalog.data, uiLocale],
  )
  const kinds = useMemo(() => [...new Set((items ?? []).map(item => item.kind))], [items])
  const slot = useMemo<GameSlotRef>(() => ({
    placement: 'home',
    contextType: 'catalog',
    contextId: '',
    activitiesCount: items?.length ?? 0,
    kinds,
  }), [items, kinds])
  const impression = useTrackedImpression(
    'home:catalog',
    useCallback(() => trackGameSlotImpression(slot), [slot]),
  )

  if (catalog.isPending) return null
  if (!items || items.length === 0) return <View testID="home-games-empty" {...webDataSetProps({ homeGames: 'empty' })} />

  const season = homeGamesSeason(today)
  const title = t(TITLE_KEYS[season ?? 'default'])

  return (
    <View
      ref={impression.ref}
      onLayout={impression.onLayout}
      style={styles.section}
      role="region"
      accessibilityLabel={title}
      testID="home-games"
      {...webDataSetProps({ homeGames: 'ready', homeGamesSeason: season ?? 'default' })}
    >
      <View style={styles.header}>
        <Heading level={2} align="center">{title}</Heading>
        <Body muted style={styles.subtitle}>{t('homeStatic:homeGames.subtitle')}</Body>
      </View>
      <View style={styles.rail} {...webDataSetProps({ homeGamesRail: true })}>
        {items.map((activity, index) => (
          <ActivitySlotCard
            key={`${activity.kind}:${activity.id}`}
            activity={activity}
            presentation={homeColoringPresentation(activity, uiLocale)}
            entry="slot"
            fluid
            titleLevel={3}
            testID={`home-games-card-${activity.id}`}
            onClick={() => trackGameSlotClick(slot, { activityId: activity.id, kind: activity.kind, position: index + 1 })}
          />
        ))}
      </View>
      <SlotCatalogLink
        center
        onPress={() => trackGameSlotClick(slot, { activityId: '', kind: 'catalog', position: items.length + 1 })}
        testID="home-games-catalog"
      />
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  header: { alignItems: 'center', gap: spacing.xxs },
  subtitle: { textAlign: 'center' },
  // Раскладку задаёт CSS (`homeResponsiveCss.js`, `[data-home-games-rail]`): компактные карточки
  // списком на телефоне и три колонки с 768 px. Здесь — запасной столбец без CSS.
  rail: { gap: spacing.sm },
})

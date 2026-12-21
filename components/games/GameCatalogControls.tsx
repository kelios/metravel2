import { Fragment, type ReactNode } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import NavigationIcon from '@/components/layout/NavigationIcon'
import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import EdgeFadeScrollRow from '@/components/ui/EdgeFadeScrollRow'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { NavigationIconName } from '@/constants/navigationIcons'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { trackGameCatalogFilter, type GameCatalogFilterAction } from '@/utils/gameAnalytics'
import { webAccessibilityProps } from '@/utils/webProps'
import type { GameActivity } from './gameActivity'
import {
  filterGameCatalog, GAME_CATALOG_AUDIENCES, GAME_CATALOG_SITUATIONS, visibleGameCatalogOptions,
  type GameCatalogFilters, type GameCatalogSituation,
} from './gameCatalogFilters'

const { spacing } = DESIGN_TOKENS

const ICONS: Record<GameCatalogSituation, NavigationIconName> = {
  car: 'car', walk: 'route-walk', museum: 'map-pin', waiting: 'coffee', print: 'printer',
}

/**
 * `sidebar` — колонка слева от каталога на широком web; `row` — одна прокручиваемая
 * строка над каталогом на телефоне, планшете и в приложениях. Набор и порядок фильтров
 * один, меняется только раскладка.
 */
export type GameCatalogControlsLayout = 'sidebar' | 'row'

type FilterGroup = { key: string; label: string; chips: ReactNode[] }

export default function GameCatalogControls({ games, filters, count, onChange, layout = 'row' }: {
  games: GameActivity[]
  filters: GameCatalogFilters
  count: number
  onChange: (filters: GameCatalogFilters) => void
  layout?: GameCatalogControlsLayout
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const labels = {
    'car': t('gamesStatic:catalogCar'),
    'walk': t('gamesStatic:catalogWalk'),
    'museum': t('gamesStatic:catalogMuseum'),
    'waiting': t('gamesStatic:catalogWaiting'),
    'print': t('gamesStatic:catalogPrint'),
    'age-5-7': t('gamesStatic:catalogAges3To7'),
    'age-8-10': t('gamesStatic:catalogAges8To10'),
    'age-11-14': t('gamesStatic:catalogAges11To14'),
    'couple': t('gamesStatic:catalogCouple'),
    'friends': t('gamesStatic:catalogFriends'),
    'offline': t('gamesStatic:catalogOfflineChoice'),
    'aloud': t('gamesStatic:catalogAloud'),
    'short': t('gamesStatic:catalogShort'),
  }
  const options = visibleGameCatalogOptions(games, filters)
  const isFiltered = filters.audience || filters.situation || !!filters.options?.length
  const suggestions = GAME_CATALOG_SITUATIONS
    .filter(situation => situation !== filters.situation && filterGameCatalog(games, { situation }).length > 0)
    .slice(0, 2)

  const change = (next: GameCatalogFilters, action: GameCatalogFilterAction) => {
    onChange(next)
    trackGameCatalogFilter(action, filterGameCatalog(games, next).length)
  }

  const groups: FilterGroup[] = [
    {
      key: 'situation',
      label: t('gamesStatic:catalogSituation'),
      chips: GAME_CATALOG_SITUATIONS.map(situation => (
        <Chip
          key={situation}
          label={labels[situation]}
          icon={<NavigationIcon name={ICONS[situation]} color={colors.primary} />}
          selected={filters.situation === situation}
          webPressableProps={{ 'aria-pressed': filters.situation === situation }}
          onPress={() => {
            const next = filters.situation === situation ? undefined : situation
            change({ ...filters, situation: next, options: [] }, { filter: 'situation', value: next ?? 'none' })
          }}
        />
      )),
    },
    {
      key: 'audience',
      label: t('gamesStatic:catalogAudience'),
      chips: GAME_CATALOG_AUDIENCES.map(audience => (
        <Chip
          key={audience}
          label={labels[audience]}
          selected={filters.audience === audience}
          webPressableProps={{ 'aria-pressed': filters.audience === audience }}
          onPress={() => {
            const next = filters.audience === audience ? undefined : audience
            const action: GameCatalogFilterAction = audience === 'couple' || audience === 'friends'
              ? { filter: 'audience', value: next ? audience : 'none' }
              : { filter: 'age' }
            change({ ...filters, audience: next, options: [] }, action)
          }}
        />
      )),
    },
  ]
  if (options.length > 0) {
    groups.push({
      key: 'options',
      label: t('gamesStatic:catalogFormat'),
      chips: options.map(option => {
        const selected = filters.options?.includes(option) ?? false
        return (
          <Chip
            key={option}
            label={labels[option]}
            selected={selected}
            webPressableProps={{ 'aria-pressed': selected }}
            onPress={() => change({ ...filters, options: selected
              ? filters.options?.filter(value => value !== option)
              : [...(filters.options ?? []), option] }, { filter: option, value: selected ? 'off' : 'on' })}
          />
        )
      }),
    })
  }

  const sidebar = layout === 'sidebar'
  const summary = (
    <>
      <View style={[styles.summary, sidebar && styles.summarySidebar]}>
        <Body aria-live="polite" variant="strong">{t('gamesStatic:catalogFound', { count: formatInteger(count) })}</Body>
        {isFiltered && (
          <Button size="sm" variant="ghost" label={t('gamesStatic:catalogReset')} onPress={() => change({}, { filter: 'reset', value: 'all' })} />
        )}
      </View>
      {count === 0 && isFiltered && (
        <View style={styles.stack}>
          <Body>{t('gamesStatic:catalogNoMatches')}</Body>
          <View style={styles.wrap}>
            {suggestions.map(situation => (
              <Button key={situation} size="sm" variant="soft" label={labels[situation]}
                onPress={() => change({ situation }, { filter: 'situation', value: situation })} />
            ))}
          </View>
        </View>
      )}
    </>
  )

  if (sidebar) {
    return (
      <View style={styles.sidebar}>
        {groups.map(group => (
          <View key={group.key} style={styles.group}>
            <Heading level={2} style={styles.groupTitle}>{group.label}</Heading>
            <View style={styles.wrap}>{group.chips}</View>
          </View>
        ))}
        {summary}
      </View>
    )
  }

  return (
    <View style={styles.stack}>
      {/* Затухание у края — единственная подсказка, что строка листается дальше. */}
      <EdgeFadeScrollRow
        contentContainerStyle={styles.rowContent}
        style={styles.rowScroller}
        fadeColor={colors.background}
        fadeWidth={Platform.OS === 'web' ? spacing.xxl : undefined}
        showWebEdgeChevron
      >
        {groups.map((group, index) => (
          <Fragment key={group.key}>
            {index > 0 && <View style={[styles.divider, { backgroundColor: colors.border }]} aria-hidden />}
            {/* Заголовки групп в строке не помещаются — группа подписана для скринридера. */}
            <View
              style={styles.rowGroup}
              accessibilityLabel={group.label}
              {...(Platform.OS === 'web' ? webAccessibilityProps({ role: 'group' }) : null)}
            >
              {group.chips}
            </View>
          </Fragment>
        ))}
      </EdgeFadeScrollRow>
      {summary}
    </View>
  )
}

const styles = StyleSheet.create({
  stack: { gap: spacing.sm },
  sidebar: { gap: spacing.md },
  group: { gap: spacing.xs },
  groupTitle: { fontSize: DESIGN_TOKENS.typography.sizes.md, lineHeight: 22 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  rowScroller: { flexGrow: 0 },
  // Вертикальный отступ — чтобы тень чипа не обрезалась краем прокрутки.
  rowContent: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xxs },
  rowGroup: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  divider: { width: 1, alignSelf: 'stretch', marginHorizontal: spacing.xxs },
  summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  summarySidebar: { justifyContent: 'flex-start' },
})

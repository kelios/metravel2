import { StyleSheet, View } from 'react-native'

import NavigationIcon from '@/components/layout/NavigationIcon'
import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { NavigationIconName } from '@/constants/navigationIcons'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { trackGameCatalogFilter, type GameCatalogFilterAction } from '@/utils/gameAnalytics'
import type { GameActivity } from './gameActivity'
import {
  filterGameCatalog, GAME_CATALOG_AUDIENCES, GAME_CATALOG_SITUATIONS, visibleGameCatalogOptions,
  type GameCatalogFilters, type GameCatalogSituation,
} from './gameCatalogFilters'

const ICONS: Record<GameCatalogSituation, NavigationIconName> = {
  car: 'car', walk: 'route-walk', museum: 'map-pin', waiting: 'coffee', print: 'printer',
}

export default function GameCatalogControls({ games, filters, count, onChange }: {
  games: GameActivity[]
  filters: GameCatalogFilters
  count: number
  onChange: (filters: GameCatalogFilters) => void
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

  return (
    <View style={styles.stack}>
      <Heading level={2}>{t('gamesStatic:catalogSituation')}</Heading>
      <View style={styles.row}>
        {GAME_CATALOG_SITUATIONS.map(situation => (
          <Chip
            key={situation}
            label={labels[situation]}
            icon={<NavigationIcon name={ICONS[situation]} color={colors.primary} />}
            selected={filters.situation === situation}
            webPressableProps={{ 'aria-pressed': filters.situation === situation }}
            style={styles.tile}
            onPress={() => {
              const next = filters.situation === situation ? undefined : situation
              change({ ...filters, situation: next, options: [] }, { filter: 'situation', value: next ?? 'none' })
            }}
          />
        ))}
      </View>
      <Heading level={2}>{t('gamesStatic:catalogAudience')}</Heading>
      <View style={styles.row}>
        {GAME_CATALOG_AUDIENCES.map(audience => (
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
        ))}
      </View>
      {options.length > 0 && (
        <View style={styles.row}>
          {options.map(option => {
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
          })}
        </View>
      )}
      <Body aria-live="polite" variant="strong">{t('gamesStatic:catalogFound', { count: formatInteger(count) })}</Body>
      {count === 0 && isFiltered && (
        <View style={styles.stack}>
          <Body>{t('gamesStatic:catalogNoMatches')}</Body>
          <View style={styles.row}>
            {suggestions.map(situation => (
              <Button key={situation} size="sm" variant="soft" label={labels[situation]}
                onPress={() => change({ situation }, { filter: 'situation', value: situation })} />
            ))}
          </View>
        </View>
      )}
      {isFiltered && (
        <Button size="sm" variant="soft" label={t('gamesStatic:catalogReset')} onPress={() => change({}, { filter: 'reset', value: 'all' })} style={styles.reset} />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  stack: { gap: DESIGN_TOKENS.spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.sm },
  tile: { flexBasis: 142, flexGrow: 1, minHeight: 56 },
  reset: { alignSelf: 'flex-start' },
})

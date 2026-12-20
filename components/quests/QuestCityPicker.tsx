import React, { useEffect, useMemo, useState } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { useIsFocused, type Href } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'

import {
  QuestLandingCityLinks,
  QuestLandingSection,
  useQuestLandingSectionStyles,
} from '@/components/quests/QuestLandingLayout'
import Chip from '@/components/ui/Chip'
import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translatePlural } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { QuestMeta } from '@/utils/questAdapters'
import type { QuestCityLandingGroup } from '@/utils/questCityAlias'
import {
  buildQuestCityPicker,
  filterQuestCityPicker,
  resolveQuestCityPickerQuery,
  questCityPickerAgeLabel,
  questCityPickerFacts,
  questCityPickerLengthLabel,
  questCityPickerTitle,
  type QuestCityPickerFormat,
  type QuestPickerAgeId,
  type QuestPickerLengthId,
} from '@/utils/questCityPicker'
import { buildQuestPath, buildTravelPath } from '@/utils/routePaths'
import { readWebUrlQuery, replaceWebUrlQuery } from '@/utils/webUrlQuery'
import QuestEditorialText from './QuestEditorialText'
import { buildQuestCityFirstChoices, QUEST_CITY_WALK_LEAD,
  QUEST_CITY_FIRST_CHOICE_HEADING, QUEST_CITY_FIRST_CHOICE_CTA } from '@/utils/questCityIntent'

type Props = {
  city: QuestCityLandingGroup<QuestMeta>
  showWalkIntent?: boolean
  showApprovedFirstChoices?: boolean
  /**
   * `formatQuestDuration` из `utils/travelTime.ts` (#3525). Приходит от маршрута
   * города, где модуль уже в чанке: прямой импорт из ленивого чанка выбора
   * перестраивает слияние чанков (ROUTE-BUNDLE-001).
   */
  formatDuration: (minutes: number) => string
}

/**
 * Выбор квеста на первом экране хаба города (#3522): возраст и длина маршрута из
 * данных каталога. Несколько квестов — переключатели и короткие строки-ответы,
 * один — строка «возраст, время» с кнопкой старта. Серверный HTML несёт тот же
 * блок из той же модели (`scripts/lib/questWebProjection.js`).
 */
export default function QuestCityPicker({ city, formatDuration, showWalkIntent = false, showApprovedFirstChoices = false }: Props) {
  const focused = useIsFocused()
  const colors = useThemedColors()
  const { t } = useTranslation()
  const sectionStyles = useQuestLandingSectionStyles(colors)
  const styles = useMemo(() => createStyles(colors), [colors])
  const [selectedAge, setAge] = useState<QuestPickerAgeId | null>(null)
  const [selectedLength, setLength] = useState<QuestPickerLengthId | null>(null)

  const fmt = useMemo<QuestCityPickerFormat>(() => ({ t, tp: translatePlural, formatInteger, duration: formatDuration }), [t, formatDuration])
  const picker = useMemo(() => buildQuestCityPicker(city), [city])
  const firstChoices = useMemo(() => showApprovedFirstChoices ? buildQuestCityFirstChoices(city) : [], [city, showApprovedFirstChoices])
  // Выбор действует, только пока его переключатель на экране: обновлённый каталог
  // мог убрать вариант, и фильтр без видимого чипа оставил бы строки пустыми без сброса.
  const age = selectedAge && picker.ageOptions.includes(selectedAge) ? selectedAge : null
  const length = selectedLength && picker.lengthOptions.includes(selectedLength) ? selectedLength : null
  useEffect(() => {
    if (Platform.OS !== 'web' || !focused || typeof window === 'undefined') return
    const pathname = window.location.pathname
    const sync = () => {
      if (window.location.pathname !== pathname) return
      const query = readWebUrlQuery()
      if (!query) return
      const next = resolveQuestCityPickerQuery(query, picker)
      setAge(next.age)
      setLength(next.length)
      if (next.needsCleanup) replaceWebUrlQuery({ familyAge: next.canonicalAge, familyTime: next.canonicalLength })
    }
    sync()
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [focused, picker])
  const selectAge = (value: QuestPickerAgeId | null) => {
    setAge(value)
    if (Platform.OS === 'web') replaceWebUrlQuery({ familyAge: value })
  }
  const selectLength = (value: QuestPickerLengthId | null) => {
    setLength(value)
    if (Platform.OS === 'web') replaceWebUrlQuery({ familyTime: value })
  }
  const visible = useMemo(() => filterQuestCityPicker(picker.entries, { age, length }), [picker, age, length])
  const cityName = city.cityName || city.segment
  const articlePath = picker.routeArticle ? buildTravelPath(picker.routeArticle.slug) : null
  const [only] = picker.entries
  const onlyPath = picker.single && only ? buildQuestPath(only.cityId, only.questId) : null

  if (picker.entries.length === 0) return null

  const countByAge = (id: QuestPickerAgeId) => filterQuestCityPicker(picker.entries, { age: id, length }).length
  const countByLength = (id: QuestPickerLengthId) => filterQuestCityPicker(picker.entries, { age, length: id }).length

  const pickerSection = (
    <QuestLandingSection
      styles={sectionStyles}
      colors={colors}
      testID="quest-city-picker"
      icon={picker.single ? 'users' : 'sliders'}
      title={questCityPickerTitle(picker, cityName, fmt)}
    >
      {picker.ageOptions.length > 0 ? (
        <View style={styles.chipRow} testID="quest-city-picker-age">
          <Text style={styles.chipRowLabel}>{t('quests:app.tabs.quests.city.index.pickerAgeLabel')}</Text>
          <Chip
            label={t('quests:app.tabs.quests.city.index.pickerAgeAll')}
            selected={age === null}
            onPress={() => selectAge(null)}
            testID="quest-city-picker-age-all"
          />
          {picker.ageOptions.map((id) => (
            <Chip
              key={id}
              label={questCityPickerAgeLabel(id, fmt)}
              count={countByAge(id)}
              selected={age === id}
              onPress={() => selectAge(age === id ? null : id)}
              testID={`quest-city-picker-age-${id}`}
            />
          ))}
        </View>
      ) : null}
      {picker.lengthOptions.length > 0 ? (
        <View style={styles.chipRow} testID="quest-city-picker-length">
          <Text style={styles.chipRowLabel}>{t('quests:app.tabs.quests.city.index.pickerLengthLabel')}</Text>
          <Chip
            label={t('quests:app.tabs.quests.city.index.pickerLengthAll')}
            selected={length === null}
            onPress={() => selectLength(null)}
            testID="quest-city-picker-length-all"
          />
          {picker.lengthOptions.map((id) => (
            <Chip
              key={id}
              label={questCityPickerLengthLabel(id, fmt)}
              count={countByLength(id)}
              selected={length === id}
              onPress={() => selectLength(length === id ? null : id)}
              testID={`quest-city-picker-length-${id}`}
            />
          ))}
        </View>
      ) : null}

      {onlyPath && only ? (
        <View style={styles.single} testID="quest-city-picker-single">
          <View style={styles.singleText}>
            <QuestEditorialText style={sectionStyles.linkName}>{only.title}</QuestEditorialText>
            <Text style={sectionStyles.body}>{questCityPickerFacts(only, fmt, { single: true })}</Text>
          </View>
          <LinkPressable
            href={onlyPath as Href}
            accessibilityLabel={t('quests:app.tabs.quests.city.index.pickerOpenA11y', {
              value1: t('quests:app.tabs.quests.city.index.pickerStart'),
              value2: only.title,
            })}
            testID="quest-city-picker-start"
          >
            {({ pressed }) => (
              <View style={[styles.startButton, pressed && styles.startButtonPressed]}>
                <Text style={styles.startLabel}>{t('quests:app.tabs.quests.city.index.pickerStart')}</Text>
                <Feather name="arrow-right" size={16} color={colors.textOnPrimary} aria-hidden />
              </View>
            )}
          </LinkPressable>
        </View>
      ) : visible.length > 0 ? (
        <QuestLandingCityLinks
          styles={sectionStyles}
          colors={colors}
          links={visible.flatMap((entry) => {
            const href = buildQuestPath(entry.cityId, entry.questId)
            if (!href) return []
            const facts = questCityPickerFacts(entry, fmt, { showUnknownAge: picker.ageOptions.length > 0 })
            return [{
              key: `${entry.cityId}/${entry.questId}`,
              href: href as Href,
              a11yLabel: t('quests:app.tabs.quests.city.index.pickerOpenA11y', { value1: entry.title, value2: facts }),
              name: entry.title,
              meta: facts,
            }]
          })}
        />
      ) : (
        <Text style={sectionStyles.body} testID="quest-city-picker-empty">
          {t('quests:app.tabs.quests.city.index.pickerEmpty')}
        </Text>
      )}

      {age && picker.entries.some((entry) => !entry.ageId && (!length || entry.lengthId === length)) ? (
        <Text style={sectionStyles.body}>
          {t('quests:app.tabs.quests.city.index.pickerUnknownAgeHint')}
        </Text>
      ) : null}

      {articlePath ? (
        <QuestLandingCityLinks
          styles={sectionStyles}
          colors={colors}
          links={[{
            key: 'route-article',
            href: articlePath as Href,
            a11yLabel: t('quests:app.tabs.quests.city.index.pickerRouteArticle', { value1: cityName }),
            name: t('quests:app.tabs.quests.city.index.pickerRouteArticle', { value1: cityName }),
            meta: t('quests:app.tabs.quests.city.index.pickerRouteArticleMeta'),
          }]}
        />
      ) : null}
    </QuestLandingSection>
  )

  return (
    <>
      {showWalkIntent ? <QuestEditorialText style={styles.intentLead} testID="quest-city-intent-lead">{QUEST_CITY_WALK_LEAD}</QuestEditorialText> : null}
      {firstChoices.length ? (
        <QuestLandingSection styles={sectionStyles} colors={colors} testID="quest-city-first-choices"
          icon="compass" title={QUEST_CITY_FIRST_CHOICE_HEADING}>
          <QuestLandingCityLinks styles={sectionStyles} colors={colors} links={firstChoices.map(({ path, label }) => ({
            key: path, href: path as Href, name: label, meta: QUEST_CITY_FIRST_CHOICE_CTA, a11yLabel: `${label} · ${QUEST_CITY_FIRST_CHOICE_CTA}`,
          }))} />
        </QuestLandingSection>
      ) : null}
      {pickerSection}
    </>
  )
}

function createStyles(colors: ThemedColors) {
  return StyleSheet.create({
    intentLead: { color: colors.text, lineHeight: 22 },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
    },
    chipRowLabel: {
      minWidth: 64,
      fontSize: 13,
      fontWeight: '700',
      color: colors.textMuted,
    },
    single: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 12,
    },
    singleText: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 220,
      gap: 2,
    },
    startButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.md,
      backgroundColor: colors.primary,
    },
    startButtonPressed: {
      opacity: 0.85,
    },
    startLabel: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.textOnPrimary,
    },
  })
}

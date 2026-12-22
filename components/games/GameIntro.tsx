import Feather from '@expo/vector-icons/Feather'
import type { ReactNode } from 'react'
import { Platform, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { GameKindTile } from './GameCardLink'
import GamePageHeading from './GamePageHeading'
import { capitalize, GAME_KIND_LOOK, GAME_KIND_WORD_KEYS, gameToneColors, type GameIconName } from './GamesUi'
import type { GameActivity } from './gameActivity'
import { gameCoverMedia } from './gameCoverMedia'
import { gameActivityConditionParts, gameActivityRules, gameActivityTitle, type GameConditionKind } from './gameActivityText'

const { radii, spacing } = DESIGN_TOKENS
/** Колонка страницы занятия (`games-round.md` → 7). */
export const GAME_PAGE_MAX_WIDTH = 720
const PAGE_GUTTER = spacing.md * 2
/**
 * Доля высоты окна под обложку: «Играть онлайн» под ней остаётся на первом экране (#4272, #4295).
 * Во всю колонку 3:2 обложка на desktop занимала 459 px и уводила кнопку под край окна 1440×900.
 */
const COVER_MAX_VIEWPORT_SHARE = 0.35
const COVER_MIN_HEIGHT = 160
/**
 * Web: то, что делит первый экран с обложкой, — шапка с крошками и «Все игры» над ней (~216),
 * карточка от подписи обложки до низа «Играть онлайн» (~250 у колоды) и нижняя полоса футера
 * desktop (52), плюс запас. На ноутбуке 1366×768 одной доли окна мало: кнопка уходила под футер.
 */
const WEB_FIRST_SCREEN_RESERVE = 540
/**
 * Web: рамку задаёт CSS — ширина колонки, 3:2 и потолок по высоте окна. SSR не знает размеров
 * окна (рендер шёл с шириной 0 и отдавал рамку 160 px, которую гидрация не исправляла), поэтому
 * числовая высота на web остаётся только подсказкой для размера картинки.
 */
function webCoverFrame(ratio: number): ViewStyle {
  return {
    height: 'auto',
    aspectRatio: ratio,
    maxHeight: `max(${COVER_MIN_HEIGHT}px, min(${COVER_MAX_VIEWPORT_SHARE * 100}vh, 100vh - ${WEB_FIRST_SCREEN_RESERVE}px))`,
  } as unknown as ViewStyle
}

/** Высота обложки: 3:2 по ширине колонки; на native ещё и не выше доли окна. */
export function gameCoverHeight(windowWidth: number, windowHeight: number, ratio = 3 / 2): number {
  const columnWidth = Math.max(240, Math.min(GAME_PAGE_MAX_WIDTH, windowWidth) - PAGE_GUTTER)
  const byWidth = Math.round(columnWidth / ratio)
  if (Platform.OS === 'web' || windowHeight <= 0) return byWidth
  return Math.min(byWidth, Math.max(COVER_MIN_HEIGHT, Math.round(windowHeight * COVER_MAX_VIEWPORT_SHARE)))
}

/** Обложка 3:2 во всю колонку, `contain`; нет обложки — места под неё нет. */
export function GameCover({ activity, ratio = 3 / 2 }: { activity: GameActivity; ratio?: number }) {
  const { width, height } = useWindowDimensions()
  const { t } = useTranslation()
  const { src, source, generated } = gameCoverMedia(activity, 'full')
  if (!src && source == null) return null
  return (
    <View style={styles.cover}>
      <ImageCardMedia
        src={src}
        source={source}
        alt={gameActivityTitle(activity).text}
        height={gameCoverHeight(width, height, ratio)}
        style={Platform.OS === 'web' ? webCoverFrame(ratio) : undefined}
        width="100%"
        fit="contain"
        borderRadius={radii.md}
        loading="eager"
        priority="high"
      />
      {generated && <Body variant="small" muted testID="game-generated-cover-note">{t('gamesStatic:activityGeneratedCover')}</Body>}
    </View>
  )
}

/**
 * Группа кнопок в ряду действий страницы занятия. Ряд чужой, своей ширины у группы в нём нет:
 * база 280 отдаёт ей строку на телефоне (PDF переносится ниже), на широком экране PDF стоит рядом.
 */
export const GAME_INTRO_BUTTONS: ViewStyle = { flexGrow: 1, flexBasis: 280, minWidth: 0 }

const CONDITION_ICONS: Record<GameConditionKind, GameIconName> = { age: 'smile', players: 'users', minutes: 'clock' }

/**
 * Описание под названием: редакционный summary имеет приоритет; у колоды без
 * описания остаются её правила, у викторины — общее описание механики.
 */
function gameIntroLead(activity: GameActivity, t: (key: string, options?: Record<string, string>) => string): { text: string; lang: string | undefined } {
  if (activity.summary) return { text: activity.summary, lang: activity.contentLocale }
  if (activity.kind === 'deck') return gameActivityRules(activity)
  if (activity.kind === 'coloring' && activity.sheetCount === null && activity.printUrl) {
    return { text: t('gamesStatic:coloringSheetDescription', { title: gameActivityTitle(activity).text }), lang: undefined }
  }
  return activity.kind === 'quiz' ? { text: t('gamesStatic:quizLead'), lang: undefined } : { text: '', lang: undefined }
}

/**
 * Страница занятия до старта (`games-round.md` → 1.1, #4410): обложка с подписью, если есть, и
 * шапка-карточка — вид занятия, название, условия со значками, действия (`actions`), описание
 * и содержимое страницы (`children`). Действия стоят до описания: длина описания (у колоды — ещё и правила, #4393) не уводит «Играть онлайн»
 * за первый экран ни на телефоне, ни на ноутбуке (#4272, #4295). Обложка стоит только здесь —
 * на экранах раунда её нет.
 */
export default function GameIntro({ activity, actions, children }: {
  activity: GameActivity
  /** Кнопки занятия («Играть онлайн», «Как играем», «Распечатать»): стоят до описания. */
  actions?: ReactNode
  /** Содержимое страницы под описанием (инструкция бинго, холст раскраски, ссылка маршрута). */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const title = gameActivityTitle(activity)
  const conditions = gameActivityConditionParts(activity)
  const about = gameIntroLead(activity, t)
  // #4393: у старых колод правила содержат в том числе предупреждение о безопасности.
  // Показываем редакционное описание, не заменяя им прежние правила.
  const rules = activity.kind === 'deck' ? gameActivityRules(activity) : null
  const ink = gameToneColors(colors, GAME_KIND_LOOK[activity.kind].tone).ink

  return (
    <View style={styles.intro} testID="game-intro">
      <GameCover activity={activity} />
      <View style={[styles.hero, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.kind}>
          <GameKindTile kind={activity.kind} size={36} />
          <Text style={[styles.kindLabel, { color: ink }]}>{capitalize(t(GAME_KIND_WORD_KEYS[activity.kind]))}</Text>
        </View>
        <GamePageHeading lang={title.lang}>{title.text}</GamePageHeading>
        {conditions.length > 0 && (
          <View style={styles.facts}>
            {conditions.map(part => (
              <View key={part.kind} style={[styles.fact, { backgroundColor: colors.backgroundSecondary }]}>
                <Feather name={CONDITION_ICONS[part.kind]} size={14} color={colors.textMuted} aria-hidden />
                <Body variant="small" muted>{part.text}</Body>
              </View>
            ))}
          </View>
        )}
        {actions ? <View style={styles.actions}>{actions}</View> : null}
        {about.text !== '' && <Body lang={about.lang} style={styles.lead}>{about.text}</Body>}
        {rules && rules.text !== '' && rules.text !== about.text && <Body lang={rules.lang} style={styles.lead}>{rules.text}</Body>}
        {children ? <View style={styles.actions}>{children}</View> : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  intro: { gap: spacing.sm },
  cover: { gap: spacing.xs },
  hero: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: radii.lg },
  kind: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  kindLabel: { fontSize: 13, lineHeight: 18, fontWeight: '700', letterSpacing: 0.2 },
  lead: { fontSize: 16, lineHeight: 24, maxWidth: 600 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  fact: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xxs,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xxs, borderRadius: radii.pill,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.xs },
})

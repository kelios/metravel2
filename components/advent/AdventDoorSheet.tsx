import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'
import { LinearGradient } from 'expo-linear-gradient'

import BottomSheet from '@/components/ui/BottomSheet'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { ADVENT_ART_COLORS, type AdventPaperPalette } from '@/constants/adventVisuals'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { formatDate, formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import { ADVENT_MAIN_DOORS, isoDateToLocalMidnight } from '@/constants/advent'
import type { AdventDoorView } from '@/hooks/useAdventCampaign'
import { buildAdventDoorCtaHref, buildAdventReturnPath } from '@/utils/advent/adventTaskLinks'
import { adventTaskCreditsOnOpen, adventTaskGame } from '@/utils/advent/adventGames'
import { adventDoorRegions, resolveAdventDoor } from '@/utils/advent/adventVariants'
import { useAdventRegion } from '@/hooks/useAdventRegion'
import { buildLoginHref, buildRegistrationHref } from '@/utils/authNavigation'
import { openExternalUrl } from '@/utils/externalLinks'
import { sendAnalyticsEvent } from '@/utils/analytics'
import type { AdventSelfcheckAnswers, AdventSelfcheckSubmission } from '@/stores/adventProgressStore'
import { ADVENT_POSTCARD_DAY, doorName, formatDoorDate } from './adventDoorVisuals'
import AdventCelebration from './AdventCelebration'
import AdventRiddleTask from './AdventRiddleTask'
import AdventGeoTask from './AdventGeoTask'
import AdventGiftMedia from './AdventGiftMedia'
import AdventPostcard from './AdventPostcard'
import AdventSparkles from './AdventSparkles'
import AdventWindowCrop from './AdventWindowCrop'
import AdventRegionSwitch from './AdventRegionSwitch'
import AdventNextDoorTeaser from './AdventNextDoorTeaser'
import AdventReminderButton from './AdventReminderButton'
import AdventGameTask from './tasks/AdventGameTask'
import { adventLocalDraftKey } from './tasks/useAdventLocalDraft'
import { useAdventPaper } from './useAdventPaper'

// Только для дверцы 24 — отдельным чанком, вместе с контуром шеринга.
const AdventYearInReviewCard = lazy(() => import('./AdventYearInReviewCard'))

type Props = {
  door: AdventDoorView | null
  isAuthenticated: boolean
  preview?: boolean
  /** Дверцы, задания которых засчитал сервер по действию на сайте (#2867). */
  creditedDays?: ReadonlySet<number>
  campaignYear: number
  ownerKey?: string | null
  selfcheckAnswers?: AdventSelfcheckAnswers
  /** Следующая закрытая дверца и сегодня — для тизера «Завтра» в листе дверцы дня (#3517). */
  nextDoor?: AdventDoorView | null
  todayIso?: string | null
  /** Все дверцы и время кампании — для напоминания в календаре. */
  doors?: readonly AdventDoorView[]
  now?: Date
  onClose: () => void
  onCompleteTask: (day: number, selfcheck?: AdventSelfcheckSubmission) => void
}

const HEADER_ASPECT = 16 / 9

/**
 * Лист дверцы как подарок (#3482): шапка — та же комната с фасада, тёплая
 * «бумага» с подарком, «маленькое задание на сегодня» и бирка награды.
 * Гостю — задания без аккаунта (#3519), остальное — вход с возвратом к этому окну (#2861).
 */
function AdventDoorSheet({ door: rawDoor, isAuthenticated, preview, creditedDays, campaignYear, ownerKey, selfcheckAnswers, nextDoor = null, todayIso = null, doors, now, onClose, onCompleteTask }: Props) {
  // Вариант «Беларусь / Польша» (#3486): подарок и задание выбранного региона, остальное общее.
  const [region, setRegion] = useAdventRegion()
  const door = useMemo(() => (rawDoor ? resolveAdventDoor(rawDoor, region) : null), [rawDoor, region])
  const regions = useMemo(() => (rawDoor ? adventDoorRegions(rawDoor) : []), [rawDoor])
  const gameShare = useMemo(() => ({ year: campaignYear, preview }), [campaignYear, preview])
  const router = useRouter()
  const colors = useThemedColors()
  const paper = useAdventPaper()
  const styles = useMemo(() => createStyles(colors, paper), [colors, paper])
  // Задание, решённое в этом листе: отклик и ответ остаются на виду. Ключ — дверца
  // и вариант (#3486): смена региона перемонтирует секцию задания и теряет ответ,
  // поэтому другой или возвращённый вариант решённой дверцы показывает «сделано», а не пустую игру.
  const taskKey = door ? `${campaignYear}:${door.day}:${door.region ?? ''}` : null
  const [solvedKey, setSolvedKey] = useState<string | null>(null)
  useEffect(() => {
    setSolvedKey(null)
  }, [taskKey])

  const openInternalOrExternal = useCallback(
    (link: string) => {
      if (link.startsWith('/')) {
        router.push(link as never)
        return
      }
      void openExternalUrl(link)
    },
    [router],
  )

  // The town quest title reveals the day-three riddle in both regional variants.
  // Completion is stored per door, including locally solved guest tasks.
  const giftLink = door && (door.day !== 3 || door.task.type !== 'riddle'
    || door.state === 'done' || (taskKey !== null && solvedKey === taskKey)) ? door.gift.link : undefined;

  const handleGiftLink = useCallback(() => {
    if (!door || !giftLink) return
    if (!preview) sendAnalyticsEvent('Advent_GiftLink', { day: door.day })
    openInternalOrExternal(giftLink)
  }, [door, giftLink, openInternalOrExternal, preview])

  const handleCta = useCallback(() => {
    if (!door) return
    const href = preview ? door.task.ctaRoute?.trim() : buildAdventDoorCtaHref(door)
    if (!href) return
    if (!preview) sendAnalyticsEvent('Advent_TaskCta', { day: door.day, type: door.task.type })
    router.push(href as never)
  }, [door, router, preview])

  const handleGameDone = useCallback((answers?: readonly number[]) => {
    if (!door) return
    const selfcheck = taskKey && answers ? { taskKey, answers } : undefined
    if (selfcheck && door.state === 'done') {
      onCompleteTask(door.day, selfcheck)
      return
    }
    if (!preview) sendAnalyticsEvent('Advent_TaskDone', { day: door.day, type: door.task.type, guest: !isAuthenticated })
    setSolvedKey(taskKey)
    onCompleteTask(door.day, selfcheck)
  }, [door, taskKey, onCompleteTask, preview, isAuthenticated])
  const handleDone = useCallback(() => handleGameDone(), [handleGameDone])

  const handleLogin = useCallback(() => {
    if (!door) return
    router.push(buildLoginHref({ redirect: buildAdventReturnPath(door.day), intent: 'advent' }) as never)
  }, [door, router])

  const handleRegister = useCallback(() => {
    if (!door) return
    router.push(buildRegistrationHref({ redirect: buildAdventReturnPath(door.day), intent: 'advent' }) as never)
  }, [door, router])

  const title = door ? i18nT('adventStatic:sheet.titleGift', { value1: formatDoorDate(door.date) }) : ''
  const giftImage = door?.gift.image?.trim()
  const isOpenGift = !!door && adventTaskCreditsOnOpen(door.task)
  const game = door ? adventTaskGame(door.task) : null
  const isSelfcheck = game?.kind === 'selfcheck'
  const isYearCard = game?.kind === 'yearcard' && door?.day === 22
  const unfinishedDraftKey = !preview && ownerKey && door && (door.state !== 'done' || solvedKey === taskKey)
    && ((door.day === 3 && game?.kind === 'reveal') || (door.day === 13 && game?.kind === 'pick'))
    ? adventLocalDraftKey(ownerKey, campaignYear, door.day, door.region ?? region, game.kind) : undefined
  const yearCardDraftKey = !preview && ownerKey && isYearCard
    ? adventLocalDraftKey(ownerKey, campaignYear, 22, door?.region ?? region, 'yearcard') : undefined
  const storyEndingKey = Platform.OS === 'web' && !preview && ownerKey
    && game?.kind === 'story' && door && !door.task.serverCredited
    ? `advent-story-ending:${ownerKey}:${campaignYear}:${door.day}:${door.region ?? region}`
    : undefined
  const solvedHere = taskKey !== null && solvedKey === taskKey
  const done = door?.state === 'done'
  const savedSelfcheckAnswers = taskKey ? selfcheckAnswers?.[taskKey] : undefined
  const guestCompletionOnly = isSelfcheck && done && !solvedHere && savedSelfcheckAnswers === undefined
  // «Итоги года» (#3554) живут в игре дверцы 24, но засчитанная раньше дверца игру не рисует —
  // тогда карточку итогов показывает лист, как до #3554: подарок остаётся на месте.
  const yearshareInGame = game?.kind === 'yearshare' && !(done && !!door?.doneAt && !solvedHere)

  // Гость играет до входа (#3519): игры (кроме вишлиста — он пишет в списки аккаунта),
  // загадки и карта. Решение ложится в гостевой прогресс этого устройства, и при входе
  // `adoptGuest` вливает его в аккаунт — синхронизация отправит зачёт как обычно.
  // Действия на сайте и отметки «Готово» без аккаунта бессмысленны — там сразу вход.
  // Задание с серверным зачётом (#2940) сервер принимает только по действию, не по отметке.
  // Вишлист пишет в списки аккаунта, «Итоги года» (#3554) есть только у аккаунта — гостю сразу вход.
  const guestPlayable = !!door && !door.task.serverCredited && ((!!game && game.kind !== 'wishlist' && game.kind !== 'yearshare') ||
    (door.task.type === 'riddle' && !!door.task.riddle) || (door.task.type === 'geo' && !!door.task.geo))

  // Гостю зачёта нет (#3519): ни «+XP», ни «засчитана» — только «ждёт входа» ниже.
  const taskXp = isAuthenticated ? door?.reward.xp : undefined

  const renderGuestBlock = (solved: boolean) => (
    <View style={styles.guest} testID={solved ? 'advent-guest-solved' : 'advent-guest-block'}>
      <Text style={styles.guestTitle}>
        {solved && door
          ? i18nT('adventStatic:sheet.guest.solvedTitle', { value1: doorName(door) })
          : i18nT('adventStatic:sheet.guest.title')}
      </Text>
      <Text style={styles.body}>
        {solved && guestCompletionOnly
          ? i18nT('adventStatic:sheet.guest.completionOnly')
          : i18nT(solved ? 'adventStatic:sheet.guest.solvedText' : 'adventStatic:sheet.guest.text')}
      </Text>
      <ButtonGroup>
        <Button label={i18nT('adventStatic:sheet.guest.register')} variant="outline" onPress={handleRegister} testID="advent-guest-register" />
        <Button label={i18nT('adventStatic:sheet.guest.login')} onPress={handleLogin} testID="advent-guest-login" />
      </ButtonGroup>
    </View>
  )

  const renderTask = () => {
    if (!door) return null
    if (!isAuthenticated) {
      if (!guestPlayable) return renderGuestBlock(false)
      // Решённая раньше дверца: без строки «Задание выполнено — подарок ваш», зачёта ещё нет.
      if (done && !solvedHere && !isSelfcheck && !storyEndingKey && !isYearCard) return renderGuestBlock(true)
      return (
        <>
          {renderPlayableTask()}
          {done || solvedHere ? renderGuestBlock(true) : null}
        </>
      )
    }
    return renderPlayableTask()
  }

  const renderPlayableTask = () => {
    if (!door) return null
    const doneDate = done && door.doneAt ? formatDate(isoDateToLocalMidnight(door.doneAt), { day: 'numeric', month: 'long' }) : null
    const taskCredited = !!(door.task.serverCredited || creditedDays?.has(door.day))
    const renderDoneDate = (date: string, credited: boolean) => (
      <View style={styles.doneRow} testID={credited ? 'advent-task-credited' : 'advent-task-done'}>
        <Feather name="check-circle" size={18} color={paper.success} />
        <Text style={styles.done}>
          {credited
            ? i18nT('adventStatic:sheet.taskCredited', { value1: date })
            : i18nT('adventStatic:sheet.taskDone', { value1: date })}
        </Text>
      </View>
    )
    // Решённая здесь загадка или карта не размонтируется: ответ и праздник остаются на месте.
    // Вишлист остаётся и после зачёта: «Был здесь» и «Хочу поехать» ставятся в этом окне.
    const keepInteractive = solvedHere && (!!game || door.task.type === 'riddle' || door.task.type === 'geo')
    if (game?.kind === 'wishlist') {
      return (
        <View style={styles.wishlistBlock}>
          {doneDate ? renderDoneDate(doneDate, true) : null}
          <AdventGameTask game={game} xp={taskXp} guest={!isAuthenticated} onComplete={handleDone} onOpenLink={openInternalOrExternal} day={door.day} share={gameShare} />
        </View>
      )
    }
    if (doneDate && !keepInteractive && !isSelfcheck && !storyEndingKey && !isYearCard) {
      if (solvedHere) {
        return <AdventCelebration testID="advent-task-done" text={i18nT('adventStatic:sheet.taskDone', { value1: doneDate })} xp={taskXp} />
      }
      // Задание с серверным зачётом (#2940) отмечает только сервер — это всегда автозачёт.
      return renderDoneDate(doneDate, taskCredited)
    }
    // Игра (#3487) рисуется вместо задания по `type` — тот лишь запасной путь старых сборок.
    if (game) {
      return (
        <>
          {(isSelfcheck || storyEndingKey || isYearCard) && isAuthenticated && doneDate && !solvedHere ? renderDoneDate(doneDate, taskCredited) : null}
          <AdventGameTask
            game={game}
            xp={taskXp}
            guest={!isAuthenticated}
            onComplete={handleGameDone}
            onOpenLink={openInternalOrExternal}
            day={door.day}
            share={gameShare}
            savedSelfcheckAnswers={savedSelfcheckAnswers}
            selfcheckDraftKey={!preview && !isAuthenticated ? `${campaignYear}:${door.day}:${region}` : undefined}
            alreadyCompleted={done && !solvedHere}
            storyEndingKey={storyEndingKey}
            yearCardDraftKey={yearCardDraftKey}
            unfinishedDraftKey={unfinishedDraftKey}
          />
        </>
      )
    }
    switch (door.task.type) {
      case 'riddle':
        return door.task.riddle ? <AdventRiddleTask questions={door.task.riddle.questions} xp={taskXp} onComplete={handleDone} /> : null
      case 'geo':
        return door.task.geo ? <AdventGeoTask target={door.task.geo} xp={taskXp} onComplete={handleDone} /> : null
      case 'route':
        if (door.task.serverCredited) {
          // Ручной отметки нет: сервер засчитает само действие на сайте (#2940).
          return (
            <View style={styles.ctaRow}>
              <Button label={door.task.ctaLabel ?? i18nT('adventStatic:sheet.openLink')} onPress={handleCta} style={styles.rowButton} labelNumberOfLines={2} testID="advent-task-cta" />
              <Text style={styles.hint} testID="advent-task-server-credit-hint">
                {i18nT('adventStatic:sheet.serverCreditHint')}
              </Text>
            </View>
          )
        }
        return (
          <ButtonGroup>
            <Button label={i18nT('adventStatic:sheet.markDone')} variant="soft" onPress={handleDone} testID="advent-task-done-button" />
            <Button label={door.task.ctaLabel ?? i18nT('adventStatic:sheet.openLink')} onPress={handleCta} testID="advent-task-cta" />
          </ButtonGroup>
        )
      default:
        return <Button label={i18nT('adventStatic:sheet.markDone')} variant="soft" onPress={handleDone} style={styles.rowButton} labelNumberOfLines={2} testID="advent-task-done-button" />
    }
  }

  return (
    <BottomSheet visible={!!door} onClose={onClose} title={title} placement="center" keyboardAware>
      {door ? (
        <View style={styles.content} testID={`advent-door-sheet-${door.day}`}>
          {/* Шапка — та же комната, что на фасаде: окно «приближается» и становится листом. */}
          <View style={styles.header}>
            <AdventWindowCrop
              day={door.bonus ? null : door.day}
              aspectRatio={HEADER_ASPECT}
              testID="advent-sheet-room"
            />
            <LinearGradient
              pointerEvents="none"
              colors={[ADVENT_ART_COLORS.moonlightClear, paper.paper]}
              start={{ x: 0, y: 0.55 }}
              end={{ x: 0, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.dayChip}>
              <Feather name="gift" size={14} color={paper.gold} />
              <Text style={styles.dayChipText}>{doorName(door)}</Text>
            </View>
            <AdventSparkles burstKey={door.day} count={10} radius={90} />
          </View>

          <View style={styles.paper}>
            <AdventRegionSwitch regions={regions} value={door.region ?? region} onChange={setRegion} />
            {giftImage ? <AdventGiftMedia key={`${campaignYear}:${door.day}:${door.date}:${giftImage}`} src={giftImage} alt={door.gift.title} /> : null}
            <Text style={styles.giftTitle}>{door.gift.title}</Text>
            <Text style={styles.body}>{door.gift.text}</Text>
            {giftLink ? (
              <Button
                label={door.gift.linkLabel ?? i18nT('adventStatic:sheet.openLink')}
                variant="soft"
                size="sm"
                icon={<Feather name="arrow-right" size={16} color={colors.primaryDark} />}
                iconPosition="right"
                onPress={handleGiftLink}
                style={styles.giftLink}
                labelNumberOfLines={2}
                testID="advent-gift-link"
              />
            ) : null}
            {/* Открытка Рождества доступна всем: это сам подарок дверцы. */}
            {door.day === ADVENT_POSTCARD_DAY && door.bonus ? (
              <AdventPostcard year={campaignYear} preview={preview} />
            ) : null}
            {/* Дверца-подарок без задания: тихая строка вместо пустого «задания». */}
            {isOpenGift ? (
              <Text style={styles.openNote} testID="advent-open-note">
                {door.task.text}
              </Text>
            ) : null}
          </View>

          {/* Финал основной серии — личные «Итоги года» (#2868); нужен аккаунт. */}
          {/* С #3554 итоги — сама игра дверцы 24 (`yearshare`): пока игра на экране, второй раз карточку не рисуем. */}
          {door.day === ADVENT_MAIN_DOORS && !door.bonus && isAuthenticated && !yearshareInGame ? (
            <Suspense fallback={null}>
              <AdventYearInReviewCard year={campaignYear} preview={preview} />
            </Suspense>
          ) : null}

          {isOpenGift && isAuthenticated ? null : (
            <View key={taskKey ?? undefined} style={styles.task} testID="advent-task-section">
              <View style={styles.taskTitleRow}>
                <Feather name="star" size={16} color={paper.gold} />
                {/* «На сегодня» — только у дверцы дня; у прошлой дверцы день прошёл (#3520). */}
                <Text style={styles.taskTitle}>
                  {todayIso && door.date < todayIso ? i18nT('adventStatic:sheet.taskPast') : i18nT('adventStatic:sheet.task')}
                </Text>
              </View>
              {!isAuthenticated && !preview && door.task.serverCredited && [2, 4, 14, 19].includes(door.day) ? (
                <Text style={styles.body} testID="advent-task-auth-required">
                  {i18nT('adventStatic:sheet.taskAuthRequired')}
                </Text>
              ) : null}
              {/* Вишлист объясняет себя сам (lead и счётчик «N из M»): текст задания вошедшему не дублируем (#3520). */}
              {isOpenGift || (game?.kind === 'wishlist' && isAuthenticated) ? null : <Text style={styles.body}>{door.task.text}</Text>}
              {renderTask()}
            </View>
          )}

          <View style={styles.reward} testID="advent-reward-tag">
            <View style={styles.medal}>
              <Feather name="award" size={20} color={paper.paper} />
            </View>
            <View style={styles.rewardText}>
              <Text style={styles.rewardXp}>{i18nT('adventStatic:sheet.rewardXp', { value1: formatInteger(door.reward.xp) })}</Text>
              {door.reward.label ? <Text style={styles.rewardLabel}>{door.reward.label}</Text> : null}
            </View>
            {/* Гостю награда не начислена, даже если задание решено на устройстве (#3519). */}
            <Text style={[styles.rewardState, done && isAuthenticated && styles.rewardStateDone]} testID="advent-reward-state">
              {i18nT(done && isAuthenticated ? 'adventStatic:sheet.rewardReceived' : 'adventStatic:sheet.rewardWaiting')}
            </Text>
          </View>

          {/* Только в листе дверцы дня: на прошлых и в превью «завтра» ничего не значит. */}
          {!preview && nextDoor && todayIso && door.date === todayIso ? (
            <AdventNextDoorTeaser nextDoor={nextDoor} todayIso={todayIso} paper={paper}>
              {doors && now ? <AdventReminderButton doors={doors} todayIso={todayIso} now={now} year={campaignYear} placement="next" /> : null}
            </AdventNextDoorTeaser>
          ) : null}
        </View>
      ) : null}
    </BottomSheet>
  )
}

const createStyles = (colors: ThemedColors, paper: AdventPaperPalette) =>
  StyleSheet.create({
    content: { gap: DESIGN_TOKENS.spacing.sm },
    header: {
      borderRadius: DESIGN_TOKENS.radii.lg,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: ADVENT_ART_COLORS.gold,
      backgroundColor: ADVENT_ART_COLORS.night,
    },
    dayChip: {
      position: 'absolute',
      left: DESIGN_TOKENS.spacing.sm,
      bottom: DESIGN_TOKENS.spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xxs,
      paddingHorizontal: DESIGN_TOKENS.spacing.sm,
      paddingVertical: DESIGN_TOKENS.spacing.xxs,
      borderRadius: DESIGN_TOKENS.radii.pill,
      backgroundColor: paper.paper,
      borderWidth: 1,
      borderColor: paper.edge,
    },
    dayChipText: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: paper.ink },
    paper: {
      gap: DESIGN_TOKENS.spacing.xs,
      padding: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.lg,
      backgroundColor: paper.paper,
      borderWidth: 1,
      borderColor: paper.edge,
    },
    giftTitle: { fontSize: 20, fontWeight: '800', color: paper.ink, lineHeight: 26 },
    body: { fontSize: 15, lineHeight: 22, color: paper.ink },
    openNote: { fontSize: 14, lineHeight: 20, color: paper.inkMuted, fontStyle: 'italic' },
    task: {
      gap: DESIGN_TOKENS.spacing.sm,
      padding: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.lg,
      backgroundColor: paper.paper,
      borderWidth: 1,
      borderColor: paper.edge,
      borderStyle: 'dashed',
    },
    taskTitleRow: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
    taskTitle: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: paper.ink },
    // Кнопка по ширине подписи, но не шире бумаги: длинная подпись переносится,
    // а не выталкивает лист вбок (приёмка #3482, 320–390 px).
    rowButton: { maxWidth: '100%' },
    giftLink: { alignSelf: 'flex-start', maxWidth: '100%' },
    ctaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
    wishlistBlock: { gap: DESIGN_TOKENS.spacing.sm },
    hint: { flexShrink: 1, fontSize: 14, lineHeight: 20, color: paper.inkMuted },
    doneRow: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
    done: { flexShrink: 1, fontSize: 15, lineHeight: 22, color: paper.success, fontWeight: '700' },
    guest: {
      gap: DESIGN_TOKENS.spacing.xs,
      padding: DESIGN_TOKENS.spacing.sm,
      borderRadius: DESIGN_TOKENS.radii.md,
      backgroundColor: paper.tag,
    },
    guestTitle: { fontSize: 15, fontWeight: '700', color: paper.ink },
    reward: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      padding: DESIGN_TOKENS.spacing.sm,
      borderRadius: DESIGN_TOKENS.radii.pill,
      backgroundColor: paper.tag,
      borderWidth: 1,
      borderColor: paper.edge,
    },
    medal: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: paper.gold,
    },
    rewardText: { flex: 1, minWidth: 0 },
    rewardXp: { fontSize: 17, lineHeight: 22, fontWeight: '800', color: paper.gold },
    rewardLabel: { fontSize: 13, lineHeight: 18, color: paper.ink },
    rewardState: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: paper.inkMuted, flexShrink: 0, marginRight: DESIGN_TOKENS.spacing.xs },
    rewardStateDone: { color: paper.success },
  })

export default memo(AdventDoorSheet)

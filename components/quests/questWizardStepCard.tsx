import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  type ViewInstance,
  type TextInputInstance,
  type TextInstance,
  Animated,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native'
import { GestureHandlerRootView, PinchGestureHandler, State } from 'react-native-gesture-handler'
import QuestContentText from './QuestContentText'
import QuestStoryText from './QuestStoryText'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { Label } from '@/components/ui/Typography'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import QuestStepInaccuracyAction from '@/components/quests/QuestStepInaccuracyAction'
import { globalFocusStyles } from '@/styles/globalFocus'
import { openExternalUrl } from '@/utils/externalLinks'
import { webLinkPressProps } from '@/components/ui/webLinkPressProps'
import { hapticNotification } from '@/utils/haptics'
import { describeQuestAnswer, evaluateQuestAnswer } from '@/utils/questAnswerEvaluation'
import { recordQuestAnswerAttempt } from '@/utils/questAnswerTelemetry'

import QuestPointNavigator from './QuestPointNavigator'
import { getQuestPointRoleAnnotation } from './questMapPoints'
import { copyQuestCoords, openQuestMap, type QuestMapApp } from './questWizardHelpers'
import { type QuestLegInfo } from './questStepDistance'
import type { QuestAnswerChecker, QuestPoiInfo, QuestStep } from './types'
import { useQuestStepCheck } from './useQuestStepCheck'
import { readQuestUpgradeDrafts, mergeQuestUpgradeDrafts, removeQuestUpgradeDraft, isQuestUpgradeDraftScope } from '@/utils/questUpgradeDraft'
import { openQuestUpgrade } from '@/utils/questUpgradeAction'
import { ensureQuestBundleDenialDurable, recordQuestBundleDenial } from '@/services/offline/questBundleDenial'
import { getAuthPublicationRevision, isAuthTransitionBlocked } from '@/utils/authTransition'
import { formatDistance } from '@/utils/distanceCalculator'
import { formatTravelTime } from '@/utils/travelTime'
import { translate as i18nT, translatePlural } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import type { QuestPointRole } from '@/utils/questCountModel'
import { questPoiPriceKind } from '@/utils/questPoiPrice'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'
import { headingLevel1Props } from '@/utils/webProps'


const SHOULD_USE_NATIVE_DRIVER = false

// #1428: пауза между неверными попытками на шагах с перебираемым ответом.
// Нарастает, но остаётся короткой — это не наказание, а стоп-кран для подбора:
// четыре варианта узкого диапазона больше не укладываются в 11 секунд.
// Последнее значение действует и для всех дальнейших попыток.
const WRONG_ATTEMPT_COOLDOWNS_MS = [3000, 5000, 8000, 12000, 15000]

// #1430: после скольких неверных попыток подряд игроку предлагается выход
// вперёд — пропустить шаг. Одна ошибка это ещё не тупик, поэтому не 1.
const SKIP_SUGGESTED_AFTER = 3

// #3720: заголовок точки принимает фокус программно, но в обход Tab не встаёт.
const WEB_PROGRAMMATIC_FOCUS_PROPS: object = Platform.OS === 'web' ? { tabIndex: -1 } : {}

const cooldownForAttempt = (wrongAttemptNo: number): number =>
  WRONG_ATTEMPT_COOLDOWNS_MS[
    Math.min(Math.max(wrongAttemptNo, 1), WRONG_ATTEMPT_COOLDOWNS_MS.length) - 1
  ]

/**
 * Паузы переживают перемонтирование карточки: полоса шагов на том же экране
 * позволяет уйти на соседний шаг и вернуться в два тапа, и в локальном стейте
 * дедлайн на этом терялся — перебор продолжался без ожидания.
 *
 * Живёт в модуле, а не в снапшоте прогресса рядом с `attempts`, намеренно:
 * пауза — свойство текущего сеанса подбора, а не многодневного прогресса.
 * Игрок, ошибавшийся вчера, начинает сегодня с первой ступени лестницы, а не с
 * пятнадцати секунд.
 */
const stepCooldowns = new Map<string, { until: number; wrongAttempts: number }>()

const cooldownKey = (questNumericId: number | undefined, stepId: string): string =>
  `${questNumericId ?? 'quest'}:${stepId}`

/**
 * Сброс прогресса квеста должен уносить и паузы: иначе переигровка в той же
 * вкладке встречает игрока унаследованной ступенью лестницы (первая же ошибка —
 * 15 секунд вместо трёх). Заодно ограничивает рост карты.
 */
export const clearQuestCooldowns = (questNumericId?: number): void => {
  const prefix = `${questNumericId ?? 'quest'}:`
  for (const key of Array.from(stepCooldowns.keys())) {
    if (key.startsWith(prefix)) stepCooldowns.delete(key)
  }
}

type QuestStepLike = {
  id: string
  /** Числовой PK шага: им адресуется структурная отметка «точка изменилась». */
  numericId?: number
  title: string
  location: string
  story: string
  task: string
  hint?: string
  answer: QuestAnswerChecker
  answerInput?: QuestStep['answerInput']
  /** Язык контента шага (#2197): проверка ответа и телеметрия. */
  contentLocale?: string
  lat: number
  lng: number
  image?: any
  inputType?: 'number' | 'text'
  poiInfo?: QuestPoiInfo | null
  pointRole?: QuestPointRole
}

type StepCardProps = {
  colors: any
  styles: any
  step: QuestStepLike
  index: number
  attempts: number
  hintVisible: boolean
  taskFirst?: boolean
  savedAnswer?: string
  continueLabel: string
  onContinue: () => void
  onSubmit: (v: string, confirmedByServer?: true) => void
  resumePointReport?: boolean
  onCancelPointReport?: () => void
  onWrongAttempt: () => void
  onToggleHint: () => void
  onSkip: () => void
  /** Пропуск далёкой точки: снимает её с гейта финала, в отличие от `onSkip`. */
  onSkipFarStep: () => void
  /** Уход со сломанного шага после серии неудач: тоже снимает шаг с гейта (#1430). */
  onSkipStuckStep: () => void
  /**
   * Мягкий старт (#2905): первая обязательная точка квеста. Подсказку визард
   * открывает сам; неверный ответ встречает спокойный текст без красного, а
   * ссылка «Пропустить» становится «Открыть ответ и идти дальше».
   */
  softStart?: boolean
  /** Открыть ответ первой точки и засчитать её (#2905); без него мягкого выхода нет. */
  onRevealAnswer?: () => void
  /** Путь до этой точки от той, где игрок стоит (null — считать не от чего). */
  approachLeg?: QuestLegInfo | null
  /** Путь от пройденной точки к следующей — предупреждение до выхода. */
  nextLeg?: QuestLegInfo | null
  /** Точка за длинным перегоном: её можно не проходить. */
  isFarStep?: boolean
  /** Впереди остались только далёкие точки — можно закончить квест здесь. */
  canFinishHere?: boolean
  onFinishHere?: () => void
  /**
   * Обязательные точки за спиной, которые держат гейт финала (#1633): игрок
   * прошёл их ссылкой «Пропустить», и та точку с гейта НЕ снимает. Список
   * приходит непустым только на последней точке маршрута — там тупик.
   */
  pendingBehind?: { id: string; title: string; index: number }[]
  /** Возврат к отложенной точке. */
  onGoToStep?: (index: number) => void
  showMap: boolean
  onToggleMap: () => void
  showLocationControls?: boolean
  /** Метаданные маршрута и раскрытие об ИИ в футере стартовой карточки (#1480). */
  introSlot?: React.ReactNode
  introStoryLinkSlot?: React.ReactNode
  /** Игры по квесту «Пока едете к старту» (#4278): только на интро, после истории квеста. */
  introGamesSlot?: React.ReactNode
  introTitle?: string
  /** Обложка квеста над стартовой карточкой (#4369); на шагах и финале не передаётся. */
  introCoverSlot?: React.ReactNode
  introSummarySlot?: React.ReactNode
  introOfflineHintSlot?: React.ReactNode
  onPrintIntro?: () => void
  guestFreeSteps?: number
  /** Числовой PK квеста — адрес батча попыток ответа (#1276). */
  questNumericId?: number
  /** Попытка ответа для продуктовой воронки: одна на каждое «Проверить» (#1498). */
  onAnswerAttempt?: (attempt: { isCorrect: boolean; attemptNo: number }) => void
  /** Поле ответа получило фокус — родитель доматывает его над клавиатурой. */
  onAnswerFocus?: (node: TextInputInstance | null) => void
  onAnswerBlur?: () => void
  /** Обратная связь по ответу (метка её конца; null — нет) — родитель раскрывает её над клавиатурой (#1072). */
  onAnswerFeedback?: (node: ViewInstance | null, input?: TextInputInstance | null, fresh?: boolean) => void
  /**
   * Непроверенные черновики ответа текущего сеанса (#3701), ключ — квест и шаг.
   * Хранилище принадлежит визарду и в прогресс, попытки и аналитику не попадает.
   */
  answerDrafts?: Map<string, string>
  upgradeDraftScope?: string
  upgradeQuestId?: string
  /** Заголовок точки — web-ориентир фокуса после перехода между точками (#3720). */
  titleFocusRef?: React.Ref<TextInstance>
}

/** «1,0 км · примерно 12 мин пешком» — расстояние и время через i18n-форматтеры. */
const legSummaryText = (leg: QuestLegInfo): string => {
  const params = { value1: formatDistance(leg.km), value2: formatTravelTime(leg.walkMinutes) }
  return leg.mode === 'bike'
    ? i18nT('quests:components.quests.questWizardStepCard.legSummaryBike', params)
    : i18nT('quests:components.quests.questWizardStepCard.legSummaryFoot', params)
}

const normalizeVisitorWebsiteUrl = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim()
  if (!trimmed) return undefined

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
    return parsed.toString()
  } catch {
    return undefined
  }
}

function ImageZoomModal({
  styles,
  image,
  visible,
  onClose,
}: {
  styles: any
  image: any
  visible: boolean
  onClose: () => void
}) {
  const scale = useRef(new Animated.Value(1)).current
  const shouldUseNativeDriver = false
  // @ts-ignore -- Animated.event nativeEvent type narrowing requires explicit cast for pinch gesture
  const onPinchEvent = Animated.event([{ nativeEvent: { scale } }], { useNativeDriver: shouldUseNativeDriver })
  const onPinchStateChange = (event: any) => {
    if (event.nativeEvent.oldState === State.ACTIVE) {
      Animated.spring(scale, { toValue: 1, useNativeDriver: shouldUseNativeDriver }).start()
    }
  }

  if (!visible) return null

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.modalOverlay}>
        <GestureHandlerRootView style={styles.gestureContainer}>
          <PinchGestureHandler onGestureEvent={onPinchEvent} onHandlerStateChange={onPinchStateChange}>
            <Animated.View style={styles.animatedContainer}>
              <Animated.Image source={image} style={[styles.zoomedImage, { transform: [{ scale }] }]} resizeMode="contain" />
            </Animated.View>
          </PinchGestureHandler>
        </GestureHandlerRootView>
        <Pressable style={styles.closeButton} onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={i18nT('quests:components.quests.questWizardStepCard.zakryt_prosmotr_foto_ce5e2b00')}>
          <Text style={styles.closeButtonText}>✕</Text>
        </Pressable>
        {Platform.OS !== 'web' && (
          <View style={styles.zoomHintContainer}>
            <Text style={styles.zoomHint}>{i18nT('quests:components.quests.questWizardStepCard.ispolzuyte_dva_paltsa_chtoby_uvelichit_foto_03ee3a2e')}</Text>
          </View>
        )}
      </View>
    </Modal>
  )
}

export const QuestStepCard = memo(function QuestStepCard(props: StepCardProps) {
  const {
    colors,
    styles,
    step,
    index,
    attempts,
    hintVisible,
    taskFirst = false,
    savedAnswer,
    continueLabel,
    onContinue,
    onSubmit,
    resumePointReport,
    onCancelPointReport,
    onWrongAttempt,
    onToggleHint,
    onSkip,
    onSkipFarStep,
    onSkipStuckStep,
    softStart = false,
    onRevealAnswer,
    approachLeg = null,
    nextLeg = null,
    isFarStep = false,
    canFinishHere = false,
    pendingBehind,
    onGoToStep,
    onFinishHere,
    showMap,
    onToggleMap,
    showLocationControls = true,
    introSlot,
    introStoryLinkSlot,
    introGamesSlot,
    introTitle,
    introCoverSlot,
    introSummarySlot,
    introOfflineHintSlot,
    onPrintIntro,
    guestFreeSteps,
    questNumericId,
    onAnswerAttempt,
    onAnswerFocus,
    onAnswerBlur,
    onAnswerFeedback,
    answerDrafts,
    upgradeDraftScope,
    upgradeQuestId,
    titleFocusRef,
  } = props

  const [value, setValue] = useState('')
  const latestValue = useRef('')
  const [error, setError] = useState('')
  // #3678: ошибка пустой отправки связывается с полем; отказ по существу ответа — нет.
  const [emptyAnswerError, setEmptyAnswerError] = useState(false)
  // Момент, до которого проверка ответа на паузе (#1428), и остаток в секундах
  // для игрока: без видимого счётчика пауза читается как сломанная кнопка.
  const persistUpgradeDraft = useCallback(async (upgradeError?: unknown) => {
    const revision = getAuthPublicationRevision()
    if (upgradeError && upgradeQuestId) await recordQuestBundleDenial(upgradeQuestId, upgradeError, () => revision === getAuthPublicationRevision() && !isAuthTransitionBlocked())
    if (!upgradeDraftScope || !isQuestUpgradeDraftScope(upgradeDraftScope)) throw new Error('Quest draft owner unavailable')
    const key = cooldownKey(questNumericId, step.id)
    await mergeQuestUpgradeDrafts(upgradeDraftScope, answerDrafts ?? new Map(), key, latestValue.current)
  }, [answerDrafts, questNumericId, step.id, upgradeDraftScope, upgradeQuestId])
  const server = useQuestStepCheck(step, questNumericId, savedAnswer, persistUpgradeDraft)
  const [savingUpgradeDraft, setSavingUpgradeDraft] = useState(false)
  const inputRevision = useRef(0)
  const actionGeneration = useRef(0)
  useEffect(() => {
    actionGeneration.current += 1
    return () => { actionGeneration.current += 1 }
  }, [upgradeDraftScope, step.id])
  const [localCooldownUntil, setCooldownUntil] = useState(0)
  const cooldownUntil = Math.max(localCooldownUntil, server.retryUntil)
  const [cooldownSecondsLeft, setCooldownSecondsLeft] = useState(0)
  const [imageModalVisible, setImageModalVisible] = useState(false)
  const [navExpanded, setNavExpanded] = useState(false)
  const shakeAnim = useRef(new Animated.Value(0)).current
  const answerInputRef = useRef<TextInputInstance>(null)
  const feedbackEndRef = useRef<ViewInstance>(null)

  const handleAnswerFocus = useCallback(() => {
    onAnswerFocus?.(answerInputRef.current)
  }, [onAnswerFocus])

  const flip = useRef(new Animated.Value(0)).current
  const [isFlipping, setIsFlipping] = useState(false)
  const rotation = useMemo(
    () => flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '180deg', '360deg'] }),
    [flip],
  )

  const triggerFlip = useCallback(() => {
    flip.setValue(0)
    setIsFlipping(true)
    Animated.timing(flip, { toValue: 1, duration: 600, useNativeDriver: SHOULD_USE_NATIVE_DRIVER }).start(() => {
      flip.setValue(0)
      setIsFlipping(false)
    })
  }, [flip])

  // Момент показа шага — база для `elapsed_ms` в телеметрии попыток.
  const stepShownAtRef = useRef(Date.now())

  useEffect(() => {
    const key = cooldownKey(questNumericId, step.id)
    latestValue.current = answerDrafts?.get(key) ?? ''
    setValue(latestValue.current)
    const revision = ++inputRevision.current
    let cancelled = false
    if (upgradeDraftScope && isQuestUpgradeDraftScope(upgradeDraftScope) && savedAnswer) {
      void removeQuestUpgradeDraft(upgradeDraftScope, key).catch(() => undefined)
    }
    if (upgradeDraftScope && isQuestUpgradeDraftScope(upgradeDraftScope) && !savedAnswer) {
      void readQuestUpgradeDrafts(upgradeDraftScope).then((drafts) => {
        if (cancelled || revision !== inputRevision.current) return
        const draft = drafts.get(key)
        if (!draft || answerDrafts?.has(key)) return
        answerDrafts?.set(key, draft)
        latestValue.current = draft
        setValue(draft)
      })
    }
    setError('')
    setEmptyAnswerError(false)
    // Не «сбросить паузу», а «поднять ту, что осталась от этого шага»: иначе
    // переход на соседний шаг и обратно снимал бы её (#1428).
    const pending = stepCooldowns.get(cooldownKey(questNumericId, step.id))
    setCooldownUntil(pending && pending.until > Date.now() ? pending.until : 0)
    stepShownAtRef.current = Date.now()
    return () => { cancelled = true }
  }, [answerDrafts, questNumericId, step.id, upgradeDraftScope, savedAnswer])

  // #3678/#3679: устойчивые DOM-id области подсказки и сообщения об ошибке.
  const domIdBase = useId()
  const hintRegionId = `${domIdBase}-hint`
  const answerErrorId = `${domIdBase}-answer-error`
  const freeTextNoteId = `${domIdBase}-free-text-note`
  const freeTextLabelId = `${domIdBase}-free-text-label`

  // Тик обратного отсчёта живёт только пока пауза активна: на шаге без паузы
  // таймеров не заводим вовсе.
  useEffect(() => {
    if (!cooldownUntil || cooldownUntil <= Date.now()) {
      setCooldownSecondsLeft(0)
      return undefined
    }

    const timer = setInterval(tick, 250)
    function tick() {
      const leftMs = cooldownUntil - Date.now()
      if (leftMs <= 0) {
        clearInterval(timer)
        setCooldownSecondsLeft(0)
        setCooldownUntil(0)
        return
      }
      setCooldownSecondsLeft(Math.ceil(leftMs / 1000))
    }

    tick()
    return () => clearInterval(timer)
  }, [cooldownUntil])

  const openInMap = useCallback(
    (app: QuestMapApp) => openQuestMap(step, app),
    [step],
  )
  const openDefaultMap = useCallback(() => {
    void openInMap(Platform.OS === 'ios' ? 'apple' : 'google')
  }, [openInMap])
  const copyCoords = useCallback(() => {
    void copyQuestCoords(step)
  }, [step])
  const toggleNavigationOptions = useCallback(() => {
    setNavExpanded((expanded) => !expanded)
  }, [])
  const closeImageModal = useCallback(() => {
    setImageModalVisible(false)
  }, [])
  const openImageModal = useCallback(() => {
    setImageModalVisible(true)
  }, [])
  const openNavigationOption = useCallback((app: QuestMapApp) => {
    void openInMap(app)
    setNavExpanded(false)
  }, [openInMap])

  const shake = useCallback(() => {
    shakeAnim.setValue(0)
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: SHOULD_USE_NATIVE_DRIVER }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 50, useNativeDriver: SHOULD_USE_NATIVE_DRIVER }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: SHOULD_USE_NATIVE_DRIVER }),
    ]).start()
  }, [shakeAnim])

  // Что за ответ у шага, карточка узнаёт у модуля оценки: правила проверки
  // живут там же, где вердикт, и вью их не дублирует.
  const answerDescription = useMemo(() => describeQuestAnswer(step), [step])
  const isPause = answerDescription.isAutoPass || step.answerInput?.mode === 'any'
  // Роль — серверная классификация (`point_role`), не тип ответа и не заголовок.
  const isOptionalStop = isPause && step.pointRole === 'optional'
  const pointRoleAnnotation = getQuestPointRoleAnnotation(step.title, step.pointRole)
  // Шаг-пауза тоже «ответ»: без события воронка попыток молчала на каждом
  // `any`-шаге и читалась как «нет данных» (#2905).
  const submitLegacyPause = useCallback(() => {
    onAnswerAttempt?.({ isCorrect: true, attemptNo: 1 })
    onSubmit('ok')
  }, [onAnswerAttempt, onSubmit])
  // Шаг со свободным ответом (`any_text`): правильного варианта нет, проверяется
  // только длина — порог показываем игроку, а не отвечаем «Неверный ответ» на
  // короткий текст.
  const freeTextMinLength = answerDescription.freeTextMinLength
  const freeTextLabel = freeTextMinLength
    ? i18nT('quests:components.quests.questWizardStepCard.vash_otvet_540d4fc8')
    : undefined
  const linkedAnswerError = emptyAnswerError || (!!freeTextMinLength && !!error)

  const { setFailure } = server
  const handleChangeText = useCallback((text: string) => {
    setFailure('')
    inputRevision.current += 1
    latestValue.current = text
    setValue(text)
    const key = cooldownKey(questNumericId, step.id)
    if (text) answerDrafts?.set(key, text)
    else answerDrafts?.delete(key)
    // A background bundle 426 may unmount the wizard before submission.
    // Stage only this owner's raw input immediately; upgrade waits for disk.
    if (upgradeDraftScope && isQuestUpgradeDraftScope(upgradeDraftScope)) {
      void mergeQuestUpgradeDrafts(upgradeDraftScope, new Map(), key, text).catch(() => undefined)
    }
    if (linkedAnswerError || step.answerInput) {
      setEmptyAnswerError(false)
      setError('')
    }
  }, [answerDrafts, linkedAnswerError, questNumericId, step.id, step.answerInput, setFailure, upgradeDraftScope])

  // Ответ, который можно подобрать перебором, а не решить: между неверными
  // попытками на таком шаге держим паузу (#1428).
  const isBruteForceable = answerDescription.isBruteForceable
  const isPassed = !!savedAnswer && step.id !== 'intro'
  const isCoolingDown = cooldownSecondsLeft > 0
  const checkDisabled = isCoolingDown || server.checking || server.upgradeRequired
  const rateLimited = isCoolingDown && server.retryUntil >= cooldownUntil
  // Мягкий старт действует только там, где есть что открыть: у свободного
  // ответа и шага-паузы правильного варианта нет, там отказ — «коротко».
  const softStartActive = !step.answerInput && softStart && !!onRevealAnswer && !isPassed && !isPause && !freeTextMinLength
  // После первого отказа мягкий выход становится кнопкой, а не серой ссылкой.
  const showSoftReveal = softStartActive && attempts >= 1
  const hintSuggestedAfter = 1
  const hintSuggested = hintVisible || attempts >= hintSuggestedAfter
  const hasMapPaneContent = showLocationControls || (showMap && !!step.image)
  const hasLocationContent = isPassed || hasMapPaneContent
  const imageSource = useMemo(
    () => (typeof step.image === 'string' ? { uri: step.image } : step.image),
    [step.image],
  )

  // Далёкую точку показываем блоком с действиями, обычный длинный перегон —
  // одной честной строкой: расстояние игрок узнаёт до того, как выйдет.
  const showFarStepBlock = step.id !== 'intro' && !isPassed && isFarStep && !!approachLeg
  // #1430: серия неудач подряд — это тупик, а не повод ещё раз предложить
  // подсказку. У далёкой точки официальный пропуск уже стоит кнопкой в блоке о
  // расстоянии, так что второй раз звать туда же не нужно. Свободный ответ из
  // приглашения исключён: там отказ означает «слишком коротко», а не тупик, и
  // уводить игрока со шага, который проходится любым текстом, незачем.
  const showSkipPrompt =
    !isPassed && !showFarStepBlock && !freeTextMinLength && !softStartActive && attempts >= SKIP_SUGGESTED_AFTER
  // Блок долга показывается только там, где игрок в тупике: на последней точке
  // маршрута (список приходит пустым на всех остальных) и пока текущая точка не
  // отвечена — после ответа его место занимает обычный переход к финалу.
  const showPendingBlock = !isPassed && !!pendingBehind?.length
  const showApproachNote =
    step.id !== 'intro' && !isPassed && !showFarStepBlock && !!approachLeg?.notable
  const showNextLegNote = isPassed && !!nextLeg?.notable

  // Метка конца обратной связи стоит за подсказкой, только когда та раскрыта:
  // на web скрытая подсказка держит место, и раскрывать пустоту незачем.
  // `attempts` — каждый новый отказ с тем же текстом ошибки раскрывает её заново.
  // Первый отчёт на шаге — его начальное состояние (подсказка и попытки из
  // сохранённого прогресса), а не реакция игрока: без клавиатуры оно экран не
  // двигает (#2271).
  const hasAnswerFeedback = !!error || server.upgradeRequired || !!server.failure || hintVisible || showSkipPrompt || isCoolingDown
  const feedbackStateRef = useRef<{ stepId: string; verdict: string } | null>(null)
  useEffect(() => {
    // A server echo or a rebound callback reports the same saved verdict again;
    // only a changed verdict on the current step is new feedback to reveal.
    const verdict = JSON.stringify([attempts, error, server.failure, hintVisible, showSkipPrompt])
    const previous = feedbackStateRef.current
    const fresh = previous !== null && previous.stepId === step.id && previous.verdict !== verdict
    feedbackStateRef.current = { stepId: step.id, verdict }
    if (hasAnswerFeedback) onAnswerFeedback?.(feedbackEndRef.current, answerInputRef.current, fresh)
    else onAnswerFeedback?.(null)
  }, [attempts, error, server.failure, hasAnswerFeedback, hintVisible, onAnswerFeedback, showSkipPrompt, step.id])

  const hasValidCoords =
    Number.isFinite(step.lat) &&
    Number.isFinite(step.lng) &&
    !(step.lat === 0 && step.lng === 0)
  const showPointNavigator = step.id !== 'intro' && !isPassed && hasValidCoords
  const visitorWebsiteUrl = useMemo(() => normalizeVisitorWebsiteUrl(step.poiInfo?.website), [step.poiInfo?.website])
  const visitorInfoRows = useMemo(() => {
    const poiInfo = step.poiInfo
    if (!poiInfo) return []
    return [
      poiInfo.isMuseum ? { key: 'type', label: i18nT('quests:components.quests.questWizardStepCard.tip_bbadeb50'), value: i18nT('quests:components.quests.questWizardStepCard.poiType.museum') } : null,
      poiInfo.openingHours ? { key: 'hours', label: i18nT('quests:components.quests.questWizardStepCard.chasy_raboty_64c942b8'), value: poiInfo.openingHours } : null,
      // «Билеты» — только музею; у кафе-привала цена подписана нейтрально (#5290).
      poiInfo.ticketPrice ? { key: 'price', label: questPoiPriceKind(poiInfo) === 'ticket' ? i18nT('quests:components.quests.questWizardStepCard.bilety_e9c72fb2') : i18nT('quests:components.quests.questWizardStepCard.poiPrice'), value: poiInfo.ticketPrice } : null,
    ].filter((row): row is { key: string; label: string; value: string } => Boolean(row))
  }, [step.poiInfo])
  const showVisitorInfo = visitorInfoRows.length > 0 || Boolean(visitorWebsiteUrl)
  // #3511: сайт места — внешняя ссылка; на web `<a href target=_blank>`, на native — прежний openExternalUrl.
  const visitorWebsiteLinkProps = useMemo(
    () => visitorWebsiteUrl
      ? webLinkPressProps({
          href: visitorWebsiteUrl,
          external: true,
          openNative: (url) => { void openExternalUrl(url, { allowedProtocols: ['http:', 'https:'] }) },
        })
      : {},
    [visitorWebsiteUrl],
  )
  const hasVisitorWebsiteLink = Boolean(visitorWebsiteLinkProps.href || visitorWebsiteLinkProps.onPress)

  // Web-семантика поля, ошибки и подсказки (#3678, #3679); native прежний.
  const answerInputWebProps: object = Platform.OS === 'web'
    ? {
        // RNW снимает фокус с поля после Enter; на пустом вводе он должен
        // остаться в поле, иначе исправлять нечего и некуда (#3678).
        blurOnSubmit: value.trim().length > 0,
        ...(linkedAnswerError ? { 'aria-invalid': true } : null),
        'aria-describedby': [freeTextMinLength ? freeTextNoteId : '', linkedAnswerError ? answerErrorId : ''].filter(Boolean).join(' ') || undefined,
      }
    : {}
  const answerErrorA11yProps: object = Platform.OS === 'web' && linkedAnswerError
    ? { nativeID: answerErrorId, role: 'alert' }
    : {}
  const navToggleA11yProps: object = Platform.OS === 'web' ? { 'aria-expanded': navExpanded } : {}
  const hintToggleA11yProps: object = Platform.OS === 'web'
    ? { 'aria-expanded': hintVisible, 'aria-controls': hintRegionId }
    : {}

  const freeTextSubmitLabel = freeTextMinLength
    ? i18nT('quests:components.quests.questWizardStepCard.submitFreeText')
    : null

  const handleCheck = async () => {
    if (server.upgradeRequired) return
    const trimmed = isPause ? 'ok' : value.trim()
    if (step.id === 'intro') {
      onSubmit('start')
      return
    }
    if (answerDescription.isAutoPass) {
      submitLegacyPause()
      return
    }
    // Кнопка на паузе уже отключена, но Enter в поле ввода идёт сюда же —
    // иначе перебор продолжался бы с клавиатуры (#1428). Источник правды здесь
    // сама карта, а не стейт: после перемонтирования существует один рендер, где
    // стейт ещё нулевой, а запись о паузе уже жива.
    const pendingUntil = stepCooldowns.get(cooldownKey(questNumericId, step.id))?.until ?? 0
    if (pendingUntil > Date.now()) {
      shake()
      return
    }
    if (!trimmed) {
      setError(i18nT('quests:components.quests.questWizardStepCard.vvedite_otvet_a0ee4604'))
      setEmptyAnswerError(true)
      shake()
      hapticNotification('warning')
      // На web кнопка «Проверить» забирала фокус, и исправлять ответ
      // приходилось, возвращаясь в поле вручную (#3678).
      if (Platform.OS === 'web') answerInputRef.current?.focus()
      return
    }
    setEmptyAnswerError(false)
    if (Array.from(trimmed).length > 512) {
      setError(i18nT('quests:components.quests.questWizardStepCard.serverCheck.invalid'))
      setEmptyAnswerError(true)
      return
    }
    const elapsedMs = Date.now() - stepShownAtRef.current
    if (step.answerInput) setError('')
    const verdict = step.answerInput ? await server.check(trimmed) : evaluateQuestAnswer(step, trimmed)
    if (!verdict) return
    const { ok, normalized, isFreeText } = verdict

    void recordQuestAnswerAttempt({
      questNumericId,
      stepId: step.id,
      verdict: ok ? 'accepted' : 'rejected',
      normalized,
      isFreeText,
      // `attempts` — число прежних отклонённых попыток на этом шаге, поэтому
      // текущая идёт следующим номером.
      attemptNo: attempts + 1,
      hintShown: hintVisible,
      elapsedMs,
      contentLocale: step.contentLocale,
    })
    // Тот же факт во внешнюю воронку: серверная очередь отвечает на «что игрок
    // писал», GA4 — на «на каком шаге сыплются попытки» (#1498).
    onAnswerAttempt?.({ isCorrect: ok, attemptNo: attempts + 1 })

    if (ok) {
      setError('')
      answerDrafts?.delete(cooldownKey(questNumericId, step.id))
      if (upgradeDraftScope) void removeQuestUpgradeDraft(upgradeDraftScope, cooldownKey(questNumericId, step.id)).catch(() => undefined)
      hapticNotification('success')
      if (!isPause) triggerFlip()
      if (step.answerInput) {
        Keyboard.dismiss()
        // The server also confirms a no-answer visit, which is not an answer milestone.
        if (isPause) onSubmit(trimmed)
        else onSubmit(trimmed, true)
      } else {
        setTimeout(() => {
          onSubmit(trimmed)
          Keyboard.dismiss()
        }, 200)
      }
    } else {
      // У свободного ответа проверяется ТОЛЬКО длина, поэтому единственная
      // причина отказа — слишком короткий текст. Говорим об этом прямо:
      // «Неверный ответ» здесь врёт, правильного варианта не существует.
      setError(freeTextMinLength
        ? translatePlural('quests:components.quests.questWizardStepCard.freeTextTooShort', freeTextMinLength)
        : softStartActive
          // Подсказка рендерится под полем, а у точки её может не быть вовсе:
          // текст не ссылается на расположение и без подсказки о ней молчит (#2914).
          ? i18nT(step.hint
            ? 'quests:components.quests.questWizardStepCard.softStart.wrong'
            : 'quests:components.quests.questWizardStepCard.softStart.wrongNoHint')
          : i18nT('quests:components.quests.questWizardStepCard.nevernyy_otvet_22371740'))
      onWrongAttempt()
      if (isBruteForceable) {
        // Ступень лестницы считается по неверным попыткам ТЕКУЩЕГО сеанса, а не
        // по `attempts` из снапшота: восстановленный прогресс иначе встречал бы
        // игрока сразу пятнадцатью секундами.
        const key = cooldownKey(questNumericId, step.id)
        const wrongAttempts = (stepCooldowns.get(key)?.wrongAttempts ?? 0) + 1
        const until = Date.now() + cooldownForAttempt(wrongAttempts)
        stepCooldowns.set(key, { until, wrongAttempts })
        setCooldownUntil(until)
      }
      shake()
      // На мягком старте отказ — не ошибка игрока, а приглашение к подсказке.
      hapticNotification(softStartActive ? 'warning' : 'error')
    }
  }

  // Обложка и шапка intro стоят в одном ряду на компьютере (см. introHero).
  const introHero = step.id === 'intro' && !!introCoverSlot
  const cardHeader = (
    <View style={[styles.cardHeader, introHero && styles.cardHeaderInHero]}>
      {step.id !== 'intro' && (
        <View style={[styles.stepNumber, isPassed && styles.stepNumberCompleted]}>
          <Text style={styles.stepNumberText}>{index}</Text>
        </View>
      )}
      <View style={styles.headerContent}>
        {introTitle ? <QuestContentText style={styles.introTitle} {...headingLevel1Props()}>{introTitle}</QuestContentText> : null}
        <QuestContentText ref={titleFocusRef} style={styles.stepTitle} {...WEB_PROGRAMMATIC_FOCUS_PROPS}>{step.title}</QuestContentText>
        {pointRoleAnnotation ? (
          <Text style={styles.pointRoleLabel}>
            {pointRoleAnnotation}
          </Text>
        ) : null}
        <Pressable
          onPress={openDefaultMap}
          accessibilityRole="button"
          accessibilityLabel={i18nT('quests:components.quests.questWizardStepCard.otkryt_v_kartah_value1_6472f175', { value1: step.location })}
          // Высота строки адреса зависит от длины названия, поэтому она не объявлена нигде и статический гард её не
          // видит — на устройстве вышло 42,3dp. Задаём таргет явно (#1274).
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 }}
          hitSlop={6}
        >
          <Feather name="map-pin" size={14} color={colors.brandText} />
          {/* Без лимита строк (#5268): в парковых квестах это словесный ориентир
              («…там, где дорожка обходит круглую площадку»), и хвост, обрезанный
              на телефоне, раскрыть было нечем — нажатие открывает карты. */}
          <QuestContentText style={[styles.location, { flexShrink: 1 }]} testID="quest-step-location">{step.location}</QuestContentText>
          <Feather name="external-link" size={12} color={colors.brandText} />
        </Pressable>
        {showPointNavigator && (
          <QuestPointNavigator targetLat={step.lat} targetLng={step.lng} colors={colors} />
        )}
      </View>
      {isPassed && (<View style={styles.completedBadge}><Text style={styles.completedText}>✓</Text></View>)}
    </View>
  )

  return (
    // Метка первого содержимого — замер мобильного бюджета (#2147).
    <Animated.View {...SCREEN_CONTENT_FIRST_PROPS} style={[styles.card, isFlipping && { transform: [{ perspective: 800 }, { rotateY: rotation }] }]}>
      {introHero ? (
        <View style={styles.introHero} testID="quest-intro-hero">
          {introCoverSlot}
          <View style={styles.introHeroText}>{cardHeader}</View>
        </View>
      ) : cardHeader}

      {step.id === 'intro' && introSummarySlot}
      {step.id === 'intro' && (
        <Pressable
          style={[styles.startButton, styles.section]}
          onPress={handleCheck}
          hitSlop={6}
          accessibilityRole="button"
          testID="quest-intro-start"
        >
          <Text style={styles.startButtonText}>{i18nT('quests:components.quests.questWizardStepCard.nachat_kvest_2847e749')}</Text>
        </Pressable>
      )}
      {/* #3219: the account condition follows the start button, softly worded. */}
      {step.id === 'intro' && guestFreeSteps !== undefined && (
        <Text style={styles.legNote} testID="quest-intro-guest-limit">
          {translatePlural('quests:components.quests.questWizardStepCard.guestLimit', guestFreeSteps, { freeSteps: formatInteger(guestFreeSteps) })}
        </Text>
      )}

      {step.id === 'intro' && introOfflineHintSlot}

      {/* Кнопка без своего поля упиралась в текст истории ниже: отступ даёт section. */}
      {step.id === 'intro' && onPrintIntro && (
        <View style={styles.section}>
          <Button
            label={i18nT('quests:components.quests.questWizardStepCard.printWithoutAccount')}
            onPress={onPrintIntro}
            variant="outline"
            size="md"
            fullWidth
            icon={<Feather name="printer" size={16} color={colors.primaryText} />}
            testID="quest-intro-print"
          />
        </View>
      )}

      {showApproachNote && approachLeg && (
        <Text style={styles.legNote} testID="quest-step-approach-note">
          {i18nT('quests:components.quests.questWizardStepCard.approachNote', { value1: legSummaryText(approachLeg) })}
        </Text>
      )}

      {showFarStepBlock && approachLeg && (
        <View style={[styles.section, styles.farStepCard]} testID="quest-step-far-notice">
          <View style={styles.farStepHeader}>
            <Feather name="navigation" size={16} color={colors.brandText} />
            <Text style={styles.farStepTitle}>{i18nT('quests:components.quests.questWizardStepCard.farStep.title')}</Text>
          </View>
          <Text style={styles.farStepText}>
            {i18nT('quests:components.quests.questWizardStepCard.farStep.approach', { value1: legSummaryText(approachLeg) })}
          </Text>
          <Text style={styles.farStepText}>{i18nT('quests:components.quests.questWizardStepCard.farStep.optional')}</Text>
          <ButtonGroup>
            <Button
              label={i18nT('quests:components.quests.questWizardStepCard.farStep.skip')}
              onPress={onSkipFarStep}
              variant="outline"
              icon={<Feather name="skip-forward" size={16} color={colors.primaryText} />}
              testID="quest-step-far-skip"
            />
            {canFinishHere && onFinishHere && (
              <Button
                label={i18nT('quests:components.quests.questWizardStepCard.farStep.finish')}
                onPress={onFinishHere}
                variant="primary"
                icon={<Feather name="flag" size={16} color={colors.textOnPrimary} />}
                testID="quest-step-finish-here"
              />
            )}
          </ButtonGroup>
        </View>
      )}

      {!taskFirst && (
        <View style={styles.section} testID={step.id === 'intro' ? 'quest-intro-story' : undefined}>
          <QuestStoryText key={step.id} story={step.story} style={styles.storyText} collapsible={step.id !== 'intro'} />
        </View>
      )}

      {step.id === 'intro' && introStoryLinkSlot && (
        <View style={styles.section}>{introStoryLinkSlot}</View>
      )}

      {step.id === 'intro' && introGamesSlot}

      {showVisitorInfo && (
        <View style={[styles.section, styles.visitorInfoCard]} testID="quest-step-visitor-info">
          <View style={styles.visitorInfoHeader}>
            <Feather name="info" size={16} color={colors.brandText} />
            <Text style={styles.visitorInfoTitle}>{i18nT('quests:components.quests.questWizardStepCard.informatsiya_dlya_posetiteley_051342b6')}</Text>
          </View>
          {visitorInfoRows.map((row) => (
            <View key={row.key} style={styles.visitorInfoRow}>
              <Text style={styles.visitorInfoLabel}>{row.label}</Text>
              <Text style={styles.visitorInfoValue}>{row.value}</Text>
            </View>
          ))}
          {hasVisitorWebsiteLink && (
            <Pressable
              {...visitorWebsiteLinkProps}
              style={styles.visitorInfoLink}
              accessibilityRole="link"
              accessibilityLabel={i18nT('quests:components.quests.questWizardStepCard.otkryt_sayt_mesta_3b99f2eb')}
              hitSlop={6}
            >
              <Feather name="external-link" size={14} color={colors.brandText} />
              <Text style={styles.visitorInfoLinkText}>{i18nT('quests:components.quests.questWizardStepCard.sayt_mesta_9e0f7d94')}</Text>
            </Pressable>
          )}
        </View>
      )}

      <View style={styles.section} testID={step.id === 'intro' ? 'quest-intro-task' : undefined}>
        <QuestContentText style={styles.taskText}>{step.task}</QuestContentText>
        {taskFirst && step.story.trim().length > 0 && (
          <QuestStoryText key={step.id} story={step.story} style={styles.storyText} collapsible optional />
        )}

        {step.id !== 'intro' && !isPassed && (
          isOptionalStop
            ? (
              // #3727: на необязательной остановке переход и посещение — разные
              // действия. Отметка идёт прежним путём ответа-паузы, пропуск —
              // только переход: без ответа, `quest_point_done` и счётчика гостя.
              // У далёкой точки пропуск уже стоит кнопкой в блоке о расстоянии.
              <ButtonGroup testID="quest-step-optional-actions">
                {!showFarStepBlock && (
                  <Button
                    label={i18nT('quests:components.quests.questWizardStepCard.optionalStop.skip')}
                    onPress={onContinue}
                    variant="outline"
                    icon={<Feather name="skip-forward" size={16} color={colors.primaryText} />}
                    testID="quest-step-optional-skip"
                  />
                )}
                <Button
                  label={i18nT('quests:components.quests.questWizardStepCard.optionalStop.markVisited')}
                  onPress={handleCheck}
                  disabled={checkDisabled}
                  variant="primary"
                  icon={<Feather name="check" size={16} color={colors.textOnPrimary} />}
                  testID="quest-step-optional-visit"
                />
              </ButtonGroup>
            ) : isPause ? (
              <Pressable style={styles.primaryButton} onPress={handleCheck} disabled={checkDisabled} hitSlop={6} accessibilityRole="button" accessibilityLabel={i18nT('quests:components.quests.questWizardStepCard.dalee_74add698')}>
                <Text style={styles.buttonText}>{i18nT('quests:components.quests.questWizardStepCard.dalee_74add698')}</Text>
              </Pressable>
            ) : (
              <>
                {!!freeTextMinLength && (
                  <Text style={styles.freeTextNote} nativeID={freeTextNoteId}>
                    {translatePlural('quests:components.quests.questWizardStepCard.freeTextNote', freeTextMinLength)}
                  </Text>
                )}
                <View style={[styles.inputRow, !!freeTextMinLength && styles.freeTextInputRow]}>
                  <Animated.View style={[!freeTextMinLength && { flex: 1 }, { transform: [{ translateX: shakeAnim }] }]}>
                    {freeTextLabel && (
                      <Label nativeID={freeTextLabelId} color={colors.text} style={styles.freeTextAnswerLabel}>
                        {freeTextLabel}
                      </Label>
                    )}
                    <TextInput
                      ref={answerInputRef}
                      accessibilityLabelledBy={freeTextLabel ? freeTextLabelId : undefined}
                      accessibilityLabel={Platform.OS === 'web' ? undefined : freeTextLabel}
                      style={[styles.input, error ? styles.inputError : null, globalFocusStyles.focusable]}
                      placeholder={freeTextMinLength
                        ? i18nT('quests:components.quests.questWizardStepCard.opishi_svoimi_slovami_5b1e07d2')
                        : i18nT('quests:components.quests.questWizardStepCard.vash_otvet_21a01dd5')}
                      placeholderTextColor={colors.textMuted}
                      value={value}
                      editable={!server.checking && !savingUpgradeDraft}
                      onChangeText={handleChangeText}
                      {...answerInputWebProps}
                      onFocus={handleAnswerFocus}
                      onBlur={onAnswerBlur}
                      onSubmitEditing={handleCheck}
                      returnKeyType="done"
                      keyboardType={step.inputType === 'number' ? (Platform.OS === 'ios' ? 'number-pad' : 'numeric') : 'default'}
                      autoCapitalize="none"
                      autoCorrect={false}
                      // Без этого react-native-web ставит DOM autocomplete="on", и
                      // выпадашка автозаполнения браузера перехватывает Enter: он
                      // выбирает подсказку и делает preventDefault, поэтому
                      // onSubmitEditing не срабатывает и ответ не отправляется (#1483).
                      autoComplete="off"
                    />
                  </Animated.View>
                  <Pressable
                    style={[freeTextSubmitLabel ? styles.primaryButton : styles.checkButton, isCoolingDown && styles.checkButtonCooldown]}
                    onPress={handleCheck}
                    disabled={checkDisabled}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: checkDisabled, busy: server.checking }}
                    accessibilityLabel={isCoolingDown
                      ? i18nT('quests:components.quests.questWizardStepCard.cooldown.wait', { value1: cooldownSecondsLeft })
                      : (freeTextSubmitLabel ?? i18nT('quests:components.quests.questWizardStepCard.proverit_otvet_76814505'))}
                    testID="quest-step-check"
                  >
                    {isCoolingDown
                      ? <Text style={styles.checkButtonCountdown} testID="quest-step-cooldown-countdown">{cooldownSecondsLeft}</Text>
                      : freeTextSubmitLabel
                        ? <Text style={styles.buttonText}>{freeTextSubmitLabel}</Text>
                        : <Feather name="arrow-right" size={24} color={colors.textOnPrimary} />}
                  </Pressable>
                </View>
                {isCoolingDown && !rateLimited && (
                  <Text style={styles.cooldownNote} testID="quest-step-cooldown-note">
                    {i18nT('quests:components.quests.questWizardStepCard.cooldown.note', { value1: cooldownSecondsLeft })}
                  </Text>
                )}
                {!!error && (
                  <View style={softStartActive ? styles.softErrorContainer : styles.errorContainer} testID={softStartActive ? 'quest-step-soft-error' : undefined} {...answerErrorA11yProps}>
                    <Text style={softStartActive ? styles.softErrorText : styles.errorText}>{error}</Text>
                  </View>
                )}
                {showSoftReveal && (
                  <Pressable
                    style={styles.primaryButton}
                    onPress={onRevealAnswer}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('quests:components.quests.questWizardStepCard.softStart.reveal')}
                    testID="quest-step-soft-reveal"
                  >
                    <Text style={styles.buttonText}>{i18nT('quests:components.quests.questWizardStepCard.softStart.reveal')}</Text>
                  </Pressable>
                )}
                <View style={styles.inlineActions}>
                  {step.hint && (
                    <Pressable onPress={onToggleHint} hitSlop={8} accessibilityRole="button" accessibilityLabel={hintVisible ? i18nT('quests:components.quests.questWizardStepCard.skryt_podskazku_57f34c03') : i18nT('quests:components.quests.questWizardStepCard.pokazat_podskazku_fea5f2bc')} testID="quest-step-hint-toggle" {...hintToggleA11yProps}>
                      <Text style={styles.linkText}>{hintVisible ? i18nT('quests:components.quests.questWizardStepCard.skryt_podskazku_57f34c03') : i18nT('quests:components.quests.questWizardStepCard.podskazka_e3530449')}</Text>
                    </Pressable>
                  )}
                  {/* У далёкой точки то же действие уже есть кнопкой в блоке о
                      расстоянии — второй ссылкой его не дублируем. */}
                  {/* Пока внизу висит приглашение уйти со шага, серая ссылка
                      рядом с подсказкой — второй экземпляр того же действия. */}
                  {step.hint && !showFarStepBlock && !showSkipPrompt && !showSoftReveal && (<Text style={styles.linkSeparator}>·</Text>)}
                  {/* Мягкий старт (#2905): на первой точке «Пропустить» — это «Открыть
                      ответ и идти дальше»; после отказа то же действие уже стоит кнопкой. */}
                  {!showFarStepBlock && !showSkipPrompt && softStartActive && !showSoftReveal && (
                    <Pressable onPress={onRevealAnswer} hitSlop={8} accessibilityRole="button" accessibilityLabel={i18nT('quests:components.quests.questWizardStepCard.softStart.reveal')} testID="quest-step-soft-reveal-link">
                      <Text style={styles.linkText}>{i18nT('quests:components.quests.questWizardStepCard.softStart.reveal')}</Text>
                    </Pressable>
                  )}
                  {!showFarStepBlock && !showSkipPrompt && !softStartActive && (
                    <Pressable onPress={onSkip} hitSlop={8} accessibilityRole="button" accessibilityLabel={i18nT('quests:components.quests.questWizardStepCard.propustit_shag_1965c65e')}>
                      <Text style={styles.linkText}>{i18nT('quests:components.quests.questWizardStepCard.propustit_0358f4b6')}</Text>
                    </Pressable>
                  )}
                </View>
                {showSkipPrompt ? (
                  <Pressable
                    onPress={onSkipStuckStep}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={i18nT('quests:components.quests.questWizardStepCard.skipPrompt')}
                    testID="quest-step-skip-prompt"
                  >
                    <Text style={[styles.linkText, styles.skipPrompt]}>
                      {i18nT('quests:components.quests.questWizardStepCard.skipPrompt')}
                    </Text>
                  </Pressable>
                ) : (step.hint && !hintVisible && hintSuggested && (
                  <Text style={styles.hintPrompt}>
                    {i18nT('quests:components.quests.questWizardStepCard.zastryali_otkroyte_podskazku_vyshe_128fae28')}</Text>
                ))}
              </>
            )
        )}

        {step.id !== 'intro' && !isPassed && step.answerInput && (
          <View accessibilityLiveRegion="polite">
            {server.checking && <Text style={styles.cooldownNote} testID="quest-step-checking">
              {i18nT('quests:components.quests.questWizardStepCard.serverCheck.checking')}
            </Text>}
            {rateLimited && <Text style={styles.cooldownNote} testID="quest-step-retry-after">
              {i18nT('quests:components.quests.questWizardStepCard.serverCheck.wait', { value1: cooldownSecondsLeft })}
            </Text>}
            {server.upgradeRequired && (
              <View testID="quest-step-upgrade-required">
                <Text style={styles.cooldownNote}>{i18nT('quests:questUpgrade.description')}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: savingUpgradeDraft || server.checking }}
                  disabled={savingUpgradeDraft || server.checking}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                  onPress={async () => {
                    const revision = getAuthPublicationRevision()
                    const generation = actionGeneration.current
                    const stillCurrent = () => revision === getAuthPublicationRevision() && !isAuthTransitionBlocked() && generation === actionGeneration.current
                    setSavingUpgradeDraft(true)
                    let draftSaved = false
                    try {
                      await persistUpgradeDraft()
                      draftSaved = true
                      if (upgradeQuestId) await ensureQuestBundleDenialDurable(upgradeQuestId)
                      if (stillCurrent()) openQuestUpgrade()
                    } catch {
                      if (stillCurrent()) server.setFailure(draftSaved ? i18nT('quests:questUpgrade.cacheValidationFailed') : i18nT('quests:questUpgrade.draftSaveFailed'))
                    } finally {
                      if (generation === actionGeneration.current) setSavingUpgradeDraft(false)
                    }
                  }}
                  testID="quest-step-upgrade-action"
                >
                  <Text style={styles.linkText}>{Platform.OS === 'web' ? i18nT('quests:questUpgrade.reload') : i18nT('quests:questUpgrade.update')}</Text>
                </Pressable>
              </View>
            )}
            {!!server.failure && <Text style={styles.cooldownNote} testID="quest-step-check-failure">{server.failure}</Text>}
            {isPause && !!error && <Text style={styles.errorText}>{error}</Text>}
          </View>
        )}
        {!hintVisible && <View ref={feedbackEndRef} collapsable={false} />}
        {step.hint && (
          <View style={[styles.hintContainer, !hintVisible && Platform.select({ web: { visibility: 'hidden' } as any, default: { display: 'none' } })]} nativeID={hintRegionId} testID="quest-step-hint-region">
            <QuestContentText style={styles.hintText}>{i18nT('quests:components.quests.questWizardStepCard.podskazka_5453c538', { value1: step.hint })}</QuestContentText>
          </View>
        )}
        {hintVisible && <View ref={feedbackEndRef} collapsable={false} />}

        {/* «Точка изменилась» — структурная отметка о самом объекте (#1579),
            поэтому живёт на точке, а не в общей форме жалобы. Интро исключено
            намеренно: у синтетического стартового экрана нет объекта, который
            можно было бы проверить, хотя PK он от исходного шага унаследовать
            может (`utils/questAdapters.ts:575`). Без числового PK обращаться
            некуда вовсе.

            `key` обязателен: карточка шага НЕ перемонтируется при переходе
            между точками (собственное состояние она сбрасывает эффектом на
            `step.id`, см. выше), поэтому без ключа исход отметки пережил бы
            смену точки и следующая точка открывалась бы с чужим «спасибо,
            отметка отправлена» и без самой кнопки. */}
        {step.id !== 'intro' && typeof step.numericId === 'number' && (
          <QuestStepInaccuracyAction
            key={step.numericId}
            stepNumericId={step.numericId}
            resumeConfirmation={resumePointReport}
            onCancelConfirmation={onCancelPointReport}
          />
        )}

        {showPendingBlock && pendingBehind && (
          <View style={[styles.section, styles.farStepCard]} testID="quest-step-pending-notice">
            <View style={styles.farStepHeader}>
              <Feather name="corner-up-left" size={16} color={colors.brandText} />
              <Text style={styles.farStepTitle}>
                {translatePlural('quests:components.quests.questWizardStepCard.pending.title', pendingBehind.length, {
                  count: pendingBehind.length,
                })}
              </Text>
            </View>
            <Text style={styles.farStepText}>
              {i18nT('quests:components.quests.questWizardStepCard.pending.explain')}
            </Text>
            {/* Точек бывает до семи (#1633) — ряд переносится внутри карточки. */}
            <ButtonGroup>
              {pendingBehind.map((pending) => (
                <Button
                  key={pending.id}
                  label={i18nT('quests:components.quests.questWizardStepCard.pending.goBack', {
                    value1: pending.title || String(pending.index),
                  })}
                  onPress={() => onGoToStep?.(pending.index)}
                  variant="outline"
                  icon={<Feather name="corner-up-left" size={16} color={colors.primaryText} />}
                  testID={`quest-step-pending-go-${pending.id}`}
                />
              ))}
              {onFinishHere && (
                <Button
                  label={i18nT('quests:components.quests.questWizardStepCard.farStep.finish')}
                  onPress={onFinishHere}
                  variant="primary"
                  icon={<Feather name="flag" size={16} color={colors.textOnPrimary} />}
                  testID="quest-step-pending-finish"
                />
              )}
            </ButtonGroup>
          </View>
        )}
      </View>

      {step.id !== 'intro' && hasLocationContent && (
        <View style={styles.section}>
          <View style={[styles.answerMapSplit, isPassed && hasMapPaneContent && styles.answerMapSplitWithAnswer]}>
            {isPassed && (
              <View style={[styles.answerMapPane, styles.answerPane]}>
                <View style={styles.answerContainer}>
                  <Text style={styles.answerLabel}>{i18nT('quests:components.quests.questWizardStepCard.vash_otvet_540d4fc8')}</Text>
                  <Text style={styles.answerValue} numberOfLines={3}>{savedAnswer}</Text>
                </View>
                {showNextLegNote && nextLeg && (
                  <Text style={styles.legNote} testID="quest-step-next-leg-note">
                    {i18nT('quests:components.quests.questWizardStepCard.nextLegNote', { value1: legSummaryText(nextLeg) })}
                  </Text>
                )}
                <Button
                  label={continueLabel}
                  onPress={onContinue}
                  fullWidth
                  trailingIcon={<Feather name="arrow-right" size={20} color={colors.textOnPrimary} />}
                  style={styles.completedContinueButton}
                  testID="quest-step-continue"
                />
              </View>
            )}

            {hasMapPaneContent && (
              <View style={[styles.answerMapPane, styles.mapPane]}>
                {showLocationControls && (
                  <>
                    <View style={styles.navRow}>
                      <Pressable style={styles.navButton} onPress={openDefaultMap} hitSlop={6} accessibilityRole="button" accessibilityLabel={i18nT('quests:components.quests.questWizardStepCard.otkryt_navigatsiyu_4d8f628e')}>
                        <View style={styles.navButtonSurface}>
                          <Text style={styles.navButtonText}>{i18nT('quests:components.quests.questWizardStepCard.navigatsiya_01b17385')}</Text>
                        </View>
                      </Pressable>
                      <Pressable style={styles.navToggle} onPress={toggleNavigationOptions} hitSlop={6} accessibilityRole="button" accessibilityState={{ expanded: navExpanded }} {...navToggleA11yProps} accessibilityLabel={navExpanded ? i18nT('quests:components.quests.questWizardStepCard.skryt_varianty_navigatsii_6ab5fa55') : i18nT('quests:components.quests.questWizardStepCard.pokazat_varianty_navigatsii_1872f9c6')}>
                        <View style={styles.navToggleSurface}>
                          <Text style={styles.navToggleText}>{navExpanded ? '▲' : '▼'}</Text>
                        </View>
                      </Pressable>
                      <Pressable style={styles.coordsButton} onPress={copyCoords} hitSlop={6} accessibilityRole="button" accessibilityLabel={i18nT('quests:components.quests.questWizardStepCard.kopirovat_koordinaty_value1_value2_6750202e', { value1: step.lat.toFixed(4), value2: step.lng.toFixed(4) })}>
                        <View style={styles.coordsButtonSurface}>
                          <Text style={styles.coordsButtonText}>{step.lat.toFixed(4)}, {step.lng.toFixed(4)}</Text>
                        </View>
                      </Pressable>
                      {step.image && (
                        <Pressable style={styles.photoToggle} onPress={onToggleMap} hitSlop={8} accessibilityRole="button" accessibilityLabel={showMap ? i18nT('quests:components.quests.questWizardStepCard.skryt_foto_3ae447b6') : i18nT('quests:components.quests.questWizardStepCard.pokazat_foto_5729b6d2')}>
                          <Text style={styles.photoToggleText}>{showMap ? i18nT('quests:components.quests.questWizardStepCard.skryt_foto_3ae447b6') : i18nT('quests:components.quests.questWizardStepCard.foto_39b57795')}</Text>
                        </Pressable>
                      )}
                    </View>
                    {navExpanded && (
                      <View style={styles.navDropdown}>
                        <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => openNavigationOption('google')}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardStepCard.google_maps_5202efe6')}</Text></Pressable>
                        {Platform.OS === 'ios' && (<Pressable style={styles.navOption} accessibilityRole="button" onPress={() => openNavigationOption('apple')}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardStepCard.apple_maps_7e7eb0fd')}</Text></Pressable>)}
                        <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => openNavigationOption('organic')}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardStepCard.organic_maps_85e3792b')}</Text></Pressable>
                        <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => openNavigationOption('waze')}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardStepCard.waze_219962a9')}</Text></Pressable>
                        <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => openNavigationOption('yandex')}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardStepCard.yandeks_navigator_889d6713')}</Text></Pressable>
                        <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => openNavigationOption('mapsme')}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardStepCard.maps_me_e3d32aec')}</Text></Pressable>
                        <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => openNavigationOption('osm')}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardStepCard.openstreetmap_94cca6ca')}</Text></Pressable>
                      </View>
                    )}
                  </>
                )}

                {showMap && step.image && (
                  <>
                    <Text style={styles.photoHint}>{i18nT('quests:components.quests.questWizardStepCard.eto_statichnoe_foto_podskazka_ne_interaktivn_290925e0')}</Text>
                    <Pressable style={styles.imagePreview} onPress={openImageModal}>
                      <ImageCardMedia
                        source={imageSource}
                        fit="contain"
                        blurBackground
                        allowCriticalWebBlur
                        blurRadius={16}
                        alt={step.title ? i18nT('quests:components.quests.questWizardStepCard.foto_podskazka_dlya_shaga_value1_1956118e', { value1: step.title }) : i18nT('quests:components.quests.questWizardStepCard.foto_podskazka_ef3dfff5')}
                        style={styles.previewImage}
                      />
                      <View style={styles.imageOverlay}><Text style={styles.overlayText}>{i18nT('quests:components.quests.questWizardStepCard.nazhmite_dlya_uvelicheniya_55e02b7a')}</Text></View>
                    </Pressable>
                  </>
                )}
              </View>
            )}
          </View>

          <ImageZoomModal
            styles={styles}
            image={imageSource}
            visible={imageModalVisible}
            onClose={closeImageModal}
          />
        </View>
      )}

      {step.id === 'intro' && introSlot ? <View style={styles.section}>{introSlot}</View> : null}

      {/* #2910: бейдж «✓ Правильно!» живёт только на время флипа после верного
          ответа; невидимый (opacity 0) узел попадал в текст страницы и в дерево
          скринридера ещё до старта квеста. */}
      {isFlipping ? (
        <Animated.View
          testID="quest-step-correct-flip"
          style={[
            {
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
            },
            {
              alignItems: 'center',
              justifyContent: 'center',
              opacity: flip.interpolate({ inputRange: [0.35, 0.5, 0.65], outputRange: [0, 1, 0] }),
            },
            { pointerEvents: 'none' } as any,
          ]}
        >
          <View style={styles.flipBadge}><Text style={styles.flipText}>{i18nT('quests:components.quests.questWizardStepCard.pravilno_2f264674')}</Text></View>
        </Animated.View>
      ) : null}
    </Animated.View>
  )
})

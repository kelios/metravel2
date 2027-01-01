/**
 * Интеграционный прогон гостевого гейта QuestWizard (тикет #658).
 *
 * Гость проходит intro → точка 1 → точка 2 и упирается в мягкий гейт
 * (testID="quest-guest-gate") перед 3-й точкой. Кнопки «Войти»/«Зарегистрироваться»
 * дёргают onGuestLogin/onGuestRegister. Аналитика quest_start и
 * quest_guest_gate_view уходят независимо от авторизации.
 */
import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { __resetAppTelemetry, setAppTelemetryEnabled } from '@/utils/appTelemetry'

const mockQueueAnalyticsEvent = jest.fn()
const mockQuestExcursionsInline = jest.fn(() => null)
const mockQuestDesktopMapPanel = jest.fn(() => null)
const mockQuestFinalePanel = jest.fn((props: { guestGate?: React.ReactNode }) => props.guestGate ?? null)
let mockQuestWizardResponsiveModel = {
  screenW: 390,
  screenH: 844,
  isMobile: true,
  headerInScreenRow: true,
  compactNav: true,
  compactDesktopLayout: false,
  useWideInlineLayout: false,
  useWideExcursionsSidebar: false,
}
// Воронка прохождения требует согласия на аналитику: она пишет запись о
// прохождении в localStorage. Настоящий `readConsent` под jest всегда отдаёт
// null (`Platform.OS` здесь не `web`), поэтому согласие задаётся моком.
jest.mock('@/utils/consent', () => ({
  CONSENT_KEY: 'metravel_consent_v1',
  readConsent: () => ({ necessary: true, analytics: true, date: '2026-09-19' }),
  writeConsent: jest.fn(),
}))
jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (...args: any[]) => mockQueueAnalyticsEvent(...args),
}))
jest.mock('@/components/quests/hooks/useQuestWizardResponsiveModel', () => ({
  ...jest.requireActual('@/components/quests/hooks/useQuestWizardResponsiveModel'),
  useQuestWizardResponsiveModel: () => mockQuestWizardResponsiveModel,
}))

// Тяжёлые под-секции визарда — карта/экскурсии/финал/офлайн — не нужны для гейта.
jest.mock('@/components/quests/questWizardSections', () => ({
  QuestDesktopMapPanel: (props: any) => mockQuestDesktopMapPanel(props),
  QuestExcursionsInline: (props: any) => mockQuestExcursionsInline(props),
  QuestExcursionsColumns: ({ children }: { children: React.ReactNode }) => children,
  QuestFinalePanel: (props: any) => mockQuestFinalePanel(props),
}))
jest.mock('@/components/quests/useQuestFinaleMedia', () => ({
  useQuestFinaleMedia: () => ({
    frameW: 300,
    videoOk: true,
    setVideoOk: jest.fn(),
    videoUri: undefined,
    posterUri: undefined,
    youtubeEmbedUri: undefined,
    handleVideoError: jest.fn(),
    handleVideoRetry: jest.fn(),
  }),
}))
jest.mock('@/components/quests/useQuestReminder', () => ({ useQuestReminder: jest.fn() }))
jest.mock('@/components/quests/QuestPrintable', () => ({ generatePrintableQuest: jest.fn() }))
jest.mock('@/components/quests/questOfflineMapExport', () => ({
  exportQuestOfflineMap: jest.fn(),
  getQuestOfflineMapPoints: () => [],
  openQuestOfflineMapInApp: jest.fn(),
}))

import { QuestWizard } from '@/components/quests/QuestWizard'

const anyAnswer = () => true

const makeStep = (id: string, title: string) => ({
  id,
  title,
  location: '',
  story: `Story ${id}`,
  task: `Task ${id}`,
  lat: 53.9,
  lng: 27.56,
  answer: anyAnswer,
})

const intro = { id: 'intro', title: 'Intro', location: '', story: 'Начало', task: '', lat: 53.9, lng: 27.56, answer: anyAnswer }
const steps = [makeStep('s1', 'Точка 1'), makeStep('s2', 'Точка 2'), makeStep('s3', 'Точка 3')]

const finale = { story: 'Финал', video: undefined, poster: undefined } as any

type RenderedNode = {
  props?: { testID?: unknown }
  children?: unknown[]
}

const collectRenderedTestIds = (node: unknown, result: string[] = []): string[] => {
  if (Array.isArray(node)) {
    node.forEach((child) => collectRenderedTestIds(child, result))
    return result
  }
  if (!node || typeof node !== 'object') return result

  const renderedNode = node as RenderedNode
  if (typeof renderedNode.props?.testID === 'string') {
    result.push(renderedNode.props.testID)
  }
  renderedNode.children?.forEach((child) => collectRenderedTestIds(child, result))
  return result
}

describe('QuestWizard guest gate', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    window.localStorage.clear()
    // Jest идёт как native: quest_start ждёт включённый тумблер телеметрии.
    __resetAppTelemetry()
    await setAppTelemetryEnabled(true)
    mockQuestWizardResponsiveModel = {
      screenW: 390,
      screenH: 844,
      isMobile: true,
      headerInScreenRow: true,
      compactNav: true,
      compactDesktopLayout: false,
      useWideInlineLayout: false,
      useWideExcursionsSidebar: false,
    }
  })

  afterEach(() => {
    __resetAppTelemetry()
    jest.restoreAllMocks()
  })

  it.each([2, 3])('offers the quest as free above the start and names the guest limit %i softly below it (#3219)', async (limit) => {
    jest.replaceProperty(Platform, 'OS', 'web')
    const view = await render(<QuestWizard title="Тест" steps={steps} finale={finale} intro={intro} questId="guest-intro" admission={{ ticketRequired: false, checkHours: false }} guestMode guestFreeSteps={limit} />)
    const condition = view.getByTestId('quest-intro-guest-limit')
    expect(condition).toHaveTextContent(`Без аккаунта можно ответить на ${limit} любых задания. Дальше понадобится бесплатный аккаунт — он сохранит ваш прогресс.`)
    expect(condition).not.toHaveTextContent(/перв/i)
    expect(condition).not.toHaveTextContent(/войдите|зарегистрируйтесь/i)
    const ids = collectRenderedTestIds(view.toJSON())
    expect(ids.indexOf('quest-intro-offer')).toBeGreaterThan(-1)
    expect(ids.indexOf('quest-intro-offer')).toBeLessThan(ids.indexOf('quest-intro-start'))
    expect(ids.indexOf('quest-intro-guest-limit')).toBeGreaterThan(ids.indexOf('quest-intro-start'))
    expect(view.getByTestId('quest-intro-offer')).toHaveTextContent(/^Бесплатно · без гида · /)
  })

  it('does not show the guest warning to a signed-in player', async () => {
    jest.replaceProperty(Platform, 'OS', 'web')
    const view = await render(<QuestWizard title="Тест" steps={steps} finale={finale} intro={intro} questId="signed-in-intro" guestFreeSteps={2} />)
    expect(view.queryByTestId('quest-intro-guest-limit')).toBeNull()
  })

  it('renders the intro start action before story, task and the collapsed trust footer', async () => {
    const view = await render(
      <QuestWizard
        title="Тест-квест"
        steps={steps}
        finale={finale}
        intro={intro}
        storageKey="intro_disclosure_order_quest"
        questId="test-quest"
        cityId="minsk"
      />,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(view.getByTestId('quest-intro-start')).toBeTruthy()
    expect(view.getByTestId('quest-intro-story')).toBeTruthy()
    expect(view.getByTestId('quest-intro-task')).toBeTruthy()
    expect(view.getByTestId('quest-trust-bar')).toBeTruthy()
    expect(view.queryByTestId('quest-ai-disclosure')).toBeNull()

    const renderedTestIds = collectRenderedTestIds(view.toJSON())
    const indexOf = (testID: string) => renderedTestIds.indexOf(testID)
    expect(indexOf('quest-intro-start')).toBeLessThan(indexOf('quest-intro-story'))
    expect(indexOf('quest-intro-story')).toBeLessThan(indexOf('quest-intro-task'))
    expect(indexOf('quest-intro-task')).toBeLessThan(indexOf('quest-trust-bar'))
  })

  it('fires quest_start for guests and shows the soft gate after 2 points', async () => {
    const onGuestLogin = jest.fn()
    const onGuestRegister = jest.fn()

    const { getByLabelText, getByRole, getByText, getByTestId, queryByTestId } = await render(
      <QuestWizard
        title="Тест-квест"
        steps={steps}
        finale={finale}
        intro={intro}
        storageKey="guest_test_quest"
        questId="test-quest"
        cityId="minsk"
        guestMode
        guestFreeSteps={2}
        onGuestLogin={onGuestLogin}
        onGuestRegister={onGuestRegister}
      />,
    )

    const firedEvents = () => mockQueueAnalyticsEvent.mock.calls.map((call) => call[0])

    // Даём асинхронному load-эффекту прогресса (AsyncStorage) отработать до старта,
    // иначе он сбрасывает currentIndex обратно на 0 после нашего продвижения.
    await act(async () => {
      await Promise.resolve()
    })

    // #1480: на стартовом экране раскрытие об ИИ свёрнуто в одну строку —
    // видимой остаётся она, а не рамка-предупреждение на весь первый экран.
    expect(getByTestId('quest-ai-disclosure-toggle')).toBeTruthy()
    expect(queryByTestId('quest-ai-disclosure')).toBeNull()
    expect(getByRole('button', { name: 'Начать квест' })).toBeTruthy()

    // intro → точка 1: на intro шаге кнопка «Начать квест» продвигает вперёд.
    await act(async () => {
      await fireEvent.press(getByText('Начать квест'))
      await Promise.resolve()
    })
    // quest_start уходит для гостя, как только видна первая настоящая точка.
    expect(firedEvents()).toContain('quest_start')
    expect(queryByTestId('quest-ai-disclosure-toggle')).toBeNull()
    // Воронка размечает город как `city_id` — так же, как quest_card_* и
    // события петли возврата. События гостевого гейта остаются на старом имени
    // `city`: они в воронку прохождения не входят и переименовываются отдельно,
    // чтобы не рвать их собственные отчёты заодно.
    expect(
      mockQueueAnalyticsEvent.mock.calls.find((call) => call[0] === 'quest_start')?.[1],
    ).toEqual(expect.objectContaining({ quest_id: 'test-quest', city_id: 'minsk' }))
    expect(queryByTestId('quest-guest-gate')).toBeNull()

    // Отвечаем на точку 1 (auto-pass кнопка «Далее»).
    await act(async () => {
      await fireEvent.press(getByLabelText('Далее'))
    })
    expect(queryByTestId('quest-guest-gate')).toBeNull()

    // Отвечаем на точку 2 → упираемся в мягкий гейт перед точкой 3.
    await act(async () => {
      await fireEvent.press(getByLabelText('Далее'))
    })

    expect(getByTestId('quest-guest-gate')).toBeTruthy()
    expect(firedEvents()).toContain('quest_guest_gate_view')
    expect(
      mockQueueAnalyticsEvent.mock.calls.find((call) => call[0] === 'quest_guest_gate_view')?.[1],
    ).toEqual(expect.objectContaining({ quest_id: 'test-quest', passed_count: 2 }))

    // Кнопки гейта дёргают колбэки на /login и /registration.
    await fireEvent.press(getByTestId('quest-guest-gate-login'))
    expect(onGuestLogin).toHaveBeenCalled()
    await fireEvent.press(getByTestId('quest-guest-gate-register'))
    expect(onGuestRegister).toHaveBeenCalled()
  })

  // Регрессия: «Вернуться к пройденным точкам» уводило гостя на СЛЕДУЮЩУЮ (ещё не
  // отвеченную) точку и снимало гейт до конца сессии — гость проходил весь квест
  // без регистрации (завершения в аналитике без пользователя и прогресса).
  it.each([true, false])('#3610: shows the finale sign-in actions only for the guest at the cap: guest=%s', async guest => {
    const onGuestLogin = jest.fn()
    const onGuestRegister = jest.fn()
    const view = await render(<QuestWizard title="Квест" steps={steps} intro={intro} finale={finale}
      storageKey={`finale_guest_cap_${guest}`} guestMode={guest} guestFreeSteps={2}
      onGuestLogin={onGuestLogin} onGuestRegister={onGuestRegister} />)

    const openRoute = () => fireEvent.press(view.getByTestId('quest-route-strip'))
    const openFinale = async () => {
      await openRoute()
      const entry = view.getByTestId('quest-nav-finale')
      expect(entry).toHaveProp('accessibilityLabel', 'Финал')
      await fireEvent.press(entry)
    }
    await fireEvent.press(view.getByText('Начать квест'))
    await openFinale()
    expect(view.queryByTestId('quest-finale-guest-gate')).toBeNull()

    await openRoute()
    await fireEvent.press(view.getByTestId('quest-route-row-s1'))
    await fireEvent.press(view.getByLabelText('Далее'))
    await fireEvent.press(view.getByLabelText('Далее'))
    await openFinale()
    if (guest) {
      expect(view.getByTestId('quest-finale-guest-gate')).toBeTruthy()
      await fireEvent.press(view.getByTestId('quest-guest-gate-login'))
      expect(onGuestLogin).toHaveBeenCalledTimes(1)
      await fireEvent.press(view.getByTestId('quest-guest-gate-register'))
      expect(onGuestRegister).toHaveBeenCalledTimes(1)
    } else {
      expect(view.queryByTestId('quest-finale-guest-gate')).toBeNull()
    }
  })

  it('returns the guest to a passed point on dismiss and re-gates the next unanswered one', async () => {
    const { getByLabelText, getByRole, getByText, getByTestId, queryByLabelText, queryByTestId } = await render(
      <QuestWizard
        title="Тест-квест"
        steps={steps}
        finale={finale}
        intro={intro}
        storageKey="guest_gate_repeat_quest"
        questId="test-quest"
        cityId="minsk"
        guestMode
        guestFreeSteps={2}
        onGuestLogin={jest.fn()}
        onGuestRegister={jest.fn()}
      />,
    )

    await act(async () => {
      await Promise.resolve()
    })

    await act(async () => {
      await fireEvent.press(getByText('Начать квест'))
      await Promise.resolve()
    })
    await act(async () => {
      await fireEvent.press(getByLabelText('Далее'))
    })
    await act(async () => {
      await fireEvent.press(getByLabelText('Далее'))
    })
    expect(getByTestId('quest-guest-gate')).toBeTruthy()

    // Закрываем гейт: гость должен оказаться на ПРОЙДЕННОЙ точке 2, а не на точке 3.
    await act(async () => {
      await fireEvent.press(getByTestId('quest-guest-gate-dismiss'))
    })
    expect(queryByTestId('quest-guest-gate')).toBeNull()
    expect(getByText('Точка 2')).toBeTruthy()
    // Точка пройдена — поля ответа/кнопки «Далее» на ней нет.
    expect(queryByLabelText('Далее')).toBeNull()
    expect(getByRole('button', { name: 'Следующий шаг' })).toBeTruthy()

    // Явная кнопка под сохранённым ответом ведёт дальше и снова показывает гейт:
    // пользователь не обязан догадываться, что продолжение спрятано в навигации.
    await act(async () => {
      await fireEvent.press(getByTestId('quest-step-continue'))
    })
    expect(getByTestId('quest-guest-gate')).toBeTruthy()
    expect(queryByLabelText('Далее')).toBeNull()
  })

  it('counts optional answers towards the guest handoff limit, without counting the intro', async () => {
    const guestSteps = steps.map((step, index) => ({
      ...step, pointRole: index === 0 ? 'optional' as const : 'required' as const,
    }))
    const view = await render(
      <QuestWizard
        title="Тест-квест"
        steps={guestSteps}
        finale={finale}
        intro={intro}
        storageKey="guest_optional_limit"
        guestMode
        guestFreeSteps={1}
        initialProgress={{
          currentIndex: 2, unlockedIndex: 2,
          answers: { intro: 'start', s1: 'ответ' }, attempts: {}, hints: {}, showMap: false,
        }}
      />,
    )
    expect(view.getByTestId('quest-guest-gate')).toBeTruthy()
    expect(view.queryByText('Task s2')).toBeNull()
  })

  it('keeps future unanswered points behind the guest gate when selected from the route', async () => {
    const guestSteps = [
      { ...steps[0], hint: 'Подсказка', answerDisplay: 'ответ', answer: (value: string) => value === 'ответ' },
      ...steps.slice(1),
    ]
    const view = await render(
      <QuestWizard
        title="Тест-квест"
        steps={guestSteps}
        finale={finale}
        intro={intro}
        storageKey="guest_route_selection"
        guestMode
        guestFreeSteps={1}
        initialProgress={{
          currentIndex: 2,
          unlockedIndex: 2,
          answers: { s2: 'ответ' },
          attempts: {},
          hints: {},
          showMap: false,
        }}
      />,
    )

    await fireEvent.press(view.getByTestId('quest-route-strip'))
    await fireEvent.press(view.getByTestId('quest-route-row-s3'))
    expect(view.getByTestId('quest-guest-gate')).toBeTruthy()
    expect(view.queryByText('Task s3')).toBeNull()

    await fireEvent.press(view.getByTestId('quest-route-strip'))
    await fireEvent.press(view.getByTestId('quest-route-row-s1'))
    expect(view.getByTestId('quest-guest-gate')).toBeTruthy()
    expect(mockQueueAnalyticsEvent).not.toHaveBeenCalledWith('quest_point_1_hint_open', expect.anything())

    await fireEvent.press(view.getByTestId('quest-route-strip'))
    await fireEvent.press(view.getByTestId('quest-route-row-intro'))
    expect(view.queryByTestId('quest-guest-gate')).toBeNull()
    expect(view.getByTestId('quest-intro-start')).toBeTruthy()

    await fireEvent.press(view.getByTestId('quest-route-strip'))
    await fireEvent.press(view.getByTestId('quest-route-row-s2'))
    expect(view.queryByTestId('quest-guest-gate')).toBeNull()
    expect(view.getByText('Точка 2')).toBeTruthy()
  })

  it('returns from the last completed point to the finale with an explicit action', async () => {
    const { getByLabelText, getByRole, getByText, getByTestId } = await render(
      <QuestWizard
        title="Тест-квест"
        steps={steps}
        finale={finale}
        intro={intro}
        storageKey="completed_step_navigation_quest"
        questId="test-quest"
      />,
    )

    await act(async () => {
      await Promise.resolve()
    })
    await act(async () => {
      await fireEvent.press(getByText('Начать квест'))
      await Promise.resolve()
    })
    await act(async () => {
      await fireEvent.press(getByLabelText('Далее'))
      await Promise.resolve()
    })
    await act(async () => {
      await fireEvent.press(getByLabelText('Далее'))
      await Promise.resolve()
    })
    await act(async () => {
      await fireEvent.press(getByLabelText('Далее'))
      await Promise.resolve()
    })

    expect(mockQuestFinalePanel).toHaveBeenCalled()

    await act(async () => {
      // #2149: на телефоне точки — в листе «Маршрут» за полосой маршрута;
      // #2146: пройденная несёт галочку вместо номера — ищем по подписи.
      await fireEvent.press(getByTestId('quest-route-strip'))
    })
    await act(async () => {
      await fireEvent.press(getByLabelText(/Точка 3 из \d+, пройдена/))
    })
    expect(getByRole('button', { name: 'Перейти к финалу' })).toBeTruthy()

    mockQuestFinalePanel.mockClear()
    await act(async () => {
      await fireEvent.press(getByTestId('quest-step-continue'))
    })
    expect(mockQuestFinalePanel).toHaveBeenCalled()
  })

  it('opens the finale when the last required point is skipped', async () => {
    const manualSteps = [
      { ...makeStep('required-1', 'Точка 1'), answer: (value: string) => value === 'ok' },
      { ...makeStep('required-2', 'Точка 2'), answer: (value: string) => value === 'ok' },
    ]
    const { getByLabelText, getByText } = await render(
      <QuestWizard
        title="Тест-квест"
        steps={manualSteps}
        finale={finale}
        intro={intro}
        storageKey="last_required_skip_quest"
        questId="test-quest"
      />,
    )

    await act(async () => {
      await Promise.resolve()
    })
    await act(async () => {
      await fireEvent.press(getByText('Начать квест'))
      await Promise.resolve()
    })
    await act(async () => {
      await fireEvent.press(getByLabelText('Пропустить шаг'))
    })

    mockQuestFinalePanel.mockClear()
    await act(async () => {
      await fireEvent.press(getByLabelText('Пропустить шаг'))
    })
    expect(mockQuestFinalePanel).toHaveBeenCalled()
  })

  it('opens the finale after completing the last optional point', async () => {
    const stepsWithLastOptional = [
      { ...makeStep('required', 'Обязательная точка'), pointRole: 'required' as const },
      { ...makeStep('optional', 'Необязательная точка'), pointRole: 'optional' as const },
    ]
    const { getByLabelText, getByTestId, getByText } = await render(
      <QuestWizard
        title="Тест-квест"
        steps={stepsWithLastOptional}
        finale={finale}
        intro={intro}
        storageKey="last_optional_completion_quest"
        questId="test-quest"
      />,
    )

    await act(async () => {
      await Promise.resolve()
    })
    await act(async () => {
      await fireEvent.press(getByText('Начать квест'))
      await Promise.resolve()
    })
    await act(async () => {
      await fireEvent.press(getByLabelText('Далее'))
    })
    expect(mockQuestFinalePanel).toHaveBeenCalled()

    await act(async () => {
      // #2149: точка открывается строкой листа «Маршрут» за полосой маршрута.
      await fireEvent.press(getByTestId('quest-route-strip'))
    })
    await act(async () => {
      await fireEvent.press(getByLabelText(/Точка 2 из \d+/))
    })
    mockQuestFinalePanel.mockClear()
    // #3727: на необязательной остановке посещение — отдельное явное действие.
    await act(async () => {
      await fireEvent.press(getByTestId('quest-step-optional-visit'))
    })
    expect(mockQuestFinalePanel).toHaveBeenCalled()
  })

  it('uses the shared Belkraj excursions section for a native quest', async () => {
    mockQuestWizardResponsiveModel = {
      ...mockQuestWizardResponsiveModel,
      screenW: 1200,
      isMobile: false,
      headerInScreenRow: false,
      compactNav: false,
      useWideInlineLayout: true,
      useWideExcursionsSidebar: true,
    }
    const city = {
      id: 'minsk',
      name: 'Минск',
      lat: 53.9,
      lng: 27.56,
      countryCode: 'BY',
    }

    await render(
      <QuestWizard
        title="Тест-квест"
        steps={steps}
        finale={finale}
        intro={intro}
        storageKey="native_belkraj_quest"
        questId="test-quest"
        city={city}
      />,
    )

    expect(mockQuestExcursionsInline).toHaveBeenCalledWith(
      expect.objectContaining({ city, title: 'Тест-квест' }),
    )
  })

  it('passes the bicycle routing profile to the quest map for bike-tagged quests', async () => {
    await render(
      <QuestWizard
        title="Велоквест"
        steps={steps}
        finale={finale}
        intro={intro}
        storageKey="bike_route_quest"
        questId="bike-quest"
        tags={['bike']}
      />,
    )

    expect(mockQuestDesktopMapPanel).toHaveBeenCalledWith(
      expect.objectContaining({ routeMode: 'bike' }),
    )
  })
})

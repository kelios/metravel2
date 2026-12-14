/**
 * Web-семантика карточки шага в настоящем DOM react-native-web.
 *
 * #3679: переключатель подсказки сообщает раскрытое состояние (`aria-expanded`)
 * и ссылается `aria-controls` на существующую область подсказки.
 * #3678: пустая и пробельная отправка помечает поле `aria-invalid`, связывает
 * его через `aria-describedby` с сообщением `role="alert"` и возвращает фокус в
 * поле; правка или смена шага снимает связь. Пустой ввод не становится попыткой.
 * #3720: заголовок точки фокусируется программно, но не встаёт в Tab-обход.
 */
import type { Root } from 'react-dom/client'
import type { QuestStep } from '@/components/quests/types'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let useState: typeof import('react').useState
let createRoot: typeof import('react-dom/client').createRoot
let QuestStepCard: typeof import('@/components/quests/questWizardStepCard').QuestStepCard
let QuestDesktopMapPanel: typeof import('@/components/quests/questWizardSections').QuestDesktopMapPanel
let createQuestWizardStyles: typeof import('@/components/quests/questWizardStyles').createQuestWizardStyles
let buildAnswerChecker: typeof import('@/utils/questAdapters').buildAnswerChecker
let recordQuestAnswerAttempt: jest.Mock

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  jest.doMock('react-native-gesture-handler', () => ({
    GestureHandlerRootView: ({ children }: { children: unknown }) => children,
    PinchGestureHandler: ({ children }: { children: unknown }) => children,
    State: { ACTIVE: 4 },
  }))
  jest.doMock('@/components/quests/QuestPointNavigator', () => () => null)
  jest.doMock('@/components/quests/QuestStepInaccuracyAction', () => () => null)
  jest.doMock('@/utils/haptics', () => ({ hapticNotification: jest.fn() }))
  jest.doMock('@/utils/questAnswerTelemetry', () => ({ recordQuestAnswerAttempt: jest.fn() }))
  ;({ act, createElement, useState } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ QuestStepCard } = require('@/components/quests/questWizardStepCard'))
  ;({ QuestDesktopMapPanel } = require('@/components/quests/questWizardSections'))
  ;({ createQuestWizardStyles } = require('@/components/quests/questWizardStyles'))
  ;({ buildAnswerChecker } = require('@/utils/questAdapters'))
  ;({ recordQuestAnswerAttempt } = require('@/utils/questAnswerTelemetry'))
})

const makeStep = (id: string, hint?: string) => ({
  id,
  title: `Point ${id}`,
  location: 'Warsaw',
  story: 'Story',
  task: 'Task',
  hint,
  lat: 52.25,
  lng: 21.01,
  answer: buildAnswerChecker('exact', 'bazyliszek'),
})

type HarnessApi = { setStep: (step: ReturnType<typeof makeStep>) => void }

const mount = async (initialStep: QuestStep, extra: Record<string, unknown> = {}) => {
  const { getThemedColors } = require('@/constants/designSystem')
  const colors = getThemedColors(false)
  const styles = createQuestWizardStyles(colors, false, 1440)
  const onSubmit = jest.fn()
  const onWrongAttempt = jest.fn()
  const onAnswerAttempt = jest.fn()
  const api: HarnessApi = { setStep: () => undefined }

  function Harness() {
    const [step, setStep] = useState(initialStep)
    const [hints, setHints] = useState<Record<string, boolean>>({})
    api.setStep = setStep
    return createElement(QuestStepCard, {
      colors,
      styles,
      step,
      index: 2,
      attempts: 0,
      hintVisible: !!hints[step.id],
      continueLabel: 'Next',
      onContinue: jest.fn(),
      onSubmit,
      onWrongAttempt,
      onAnswerAttempt,
      onToggleHint: () => setHints((prev) => ({ ...prev, [step.id]: !prev[step.id] })),
      onSkip: jest.fn(),
      onSkipFarStep: jest.fn(),
      onSkipStuckStep: jest.fn(),
      showMap: false,
      onToggleMap: jest.fn(),
      showLocationControls: false,
      questNumericId: 129,
      ...extra,
    } as any)
  }

  const host = document.createElement('div')
  document.body.appendChild(host)
  let root: Root | undefined
  await act(async () => {
    root = createRoot(host)
    root.render(createElement(Harness))
  })
  const unmount = async () => {
    await act(async () => root?.unmount())
    host.remove()
  }
  return { host, api, onSubmit, onWrongAttempt, onAnswerAttempt, unmount }
}

const input = (host: HTMLElement) => host.querySelector<HTMLInputElement>('input')!
const checkButton = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-testid="quest-step-check"]')!

const typeInto = async (field: HTMLInputElement, text: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setter.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('QuestStepCard web a11y', () => {
  beforeEach(() => {
    recordQuestAnswerAttempt.mockClear()
  })

  it.each([
    ['pl', 'Rodzaj miejsca', 'Muzeum'],
    ['en', 'Type', 'Museum'],
  ] as const)('#4167: labels the museum type as a noun in %s', async (locale, label, value) => {
    const { default: i18n } = require('@/i18n/instance')
    await i18n.changeLanguage(locale)
    let cleanup: (() => Promise<void>) | undefined
    try {
      const { host, unmount } = await mount({ ...makeStep('p2'), poiInfo: { isMuseum: true } })
      cleanup = unmount
      const visitorInfo = host.querySelector('[data-testid="quest-step-visitor-info"]')
      expect(visitorInfo).not.toBeNull()
      expect(visitorInfo?.textContent).toContain(`${label}${value}`)
      expect(visitorInfo?.textContent).not.toContain('Wpisz')
    } finally {
      await cleanup?.()
      await i18n.changeLanguage('ru')
    }
  })

  it('#3656: navigation options have named button semantics and a single tab stop each', async () => {
    const { host, unmount } = await mount(makeStep('p2'), { showLocationControls: true })
    try {
      const toggle = host.querySelector<HTMLElement>('[aria-label="Показать варианты навигации"]')!
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      await act(async () => { toggle.click() })
      expect(toggle.getAttribute('aria-expanded')).toBe('true')

      const labels = ['Google Maps', 'Organic Maps', 'Waze', 'Яндекс.Навигатор', 'MAPS.ME', 'OpenStreetMap']
      const options = Array.from(host.querySelectorAll<HTMLElement>('[role="button"]'))
        .filter((button) => labels.includes(button.textContent ?? ''))
      expect(options.map((button) => button.textContent)).toEqual(labels)
      for (const option of options) {
        expect(option.tabIndex).toBe(0)
        expect(option.querySelector('[tabindex="0"], button, a[href]')).toBeNull()
      }
      await act(async () => { toggle.click() })
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(host.contains(options[0])).toBe(false)
    } finally {
      await unmount()
    }
  })

  it('#3656: the separate wide-layout map panel exposes the same button names', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const { getThemedColors } = require('@/constants/designSystem')
    const colors = getThemedColors(false)
    const styles = createQuestWizardStyles(colors, false, 1440)
    const step = makeStep('p2')
    const openCurrentStepInMap = jest.fn()
    function Harness() {
      const [expanded, setExpanded] = useState(false)
      return createElement(QuestDesktopMapPanel, {
        colors, styles, currentStep: step, steps: [step], compactDesktopLayout: false,
        useWideInlineLayout: true, desktopNavExpanded: expanded, setDesktopNavExpanded: setExpanded,
        showMap: false, toggleMap: jest.fn(), openCurrentStepInMap, copyCurrentStepCoords: jest.fn(),
      })
    }
    try {
      await act(async () => { root.render(createElement(Harness)) })
      const toggle = host.querySelector<HTMLElement>('[aria-label="Показать варианты навигации"]')!
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      await act(async () => { toggle.click() })
      const labels = ['Google Maps', 'Organic Maps', 'Waze', 'Яндекс.Навигатор', 'MAPS.ME', 'OpenStreetMap']
      const items = Array.from(host.querySelectorAll<HTMLElement>('[role="button"]'))
        .filter((button) => labels.includes(button.textContent ?? ''))
      expect(items.map((item) => item.textContent)).toEqual(labels)
      expect(items.every((item) => item.tabIndex === 0)).toBe(true)
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      await act(async () => { items[0].click() })
      expect(openCurrentStepInMap).toHaveBeenCalledTimes(1)
      expect(openCurrentStepInMap).toHaveBeenCalledWith('google')
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('#3679: hint toggle exposes expanded state and controls the real hint region', async () => {
    const { host, api, unmount } = await mount(makeStep('p2', 'Look at the tail'))
    try {
      const toggle = host.querySelector<HTMLElement>('[data-testid="quest-step-hint-toggle"]')!
      const region = host.querySelector<HTMLElement>('[data-testid="quest-step-hint-region"]')!
      const controls = toggle.getAttribute('aria-controls')

      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(controls).toBeTruthy()
      expect(document.getElementById(controls!)).toBe(region)
      expect(toggle.getAttribute('aria-label')).toBe('Показать подсказку')

      await act(async () => { toggle.click() })
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(toggle.getAttribute('aria-label')).toBe('Скрыть подсказку')
      expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toBe(region)

      await act(async () => { toggle.click() })
      expect(toggle.getAttribute('aria-expanded')).toBe('false')

      // Другая точка: связь ведёт на её собственную, существующую область.
      await act(async () => { api.setStep(makeStep('p3', 'Count the windows')) })
      const nextToggle = host.querySelector<HTMLElement>('[data-testid="quest-step-hint-toggle"]')!
      const nextRegion = document.getElementById(nextToggle.getAttribute('aria-controls')!)
      expect(nextRegion).not.toBeNull()
      expect(nextRegion!.textContent).toContain('Count the windows')
      expect(host.querySelectorAll('[data-testid="quest-step-hint-region"]')).toHaveLength(1)
    } finally {
      await unmount()
    }
  })

  it.each([
    ['empty', ''],
    ['whitespace', '   '],
  ])('#3678: %s submit marks the field invalid, links the alert and refocuses the field', async (_label, raw) => {
    const { host, onSubmit, onWrongAttempt, onAnswerAttempt, unmount } = await mount(makeStep('p2'))
    try {
      const field = input(host)
      expect(field.hasAttribute('aria-invalid')).toBe(false)
      expect(field.hasAttribute('aria-describedby')).toBe(false)

      if (raw) await typeInto(field, raw)
      const button = checkButton(host)
      button.focus()
      await act(async () => { button.click() })

      expect(field.getAttribute('aria-invalid')).toBe('true')
      const describedBy = field.getAttribute('aria-describedby')
      const message = describedBy ? document.getElementById(describedBy) : null
      expect(message).not.toBeNull()
      expect(message!.getAttribute('role')).toBe('alert')
      expect(message!.textContent).toBe('Введите ответ')
      expect(document.activeElement).toBe(field)

      expect(onSubmit).not.toHaveBeenCalled()
      expect(onWrongAttempt).not.toHaveBeenCalled()
      expect(onAnswerAttempt).not.toHaveBeenCalled()
      expect(recordQuestAnswerAttempt).not.toHaveBeenCalled()
      expect(host.querySelector('[data-testid="quest-step-cooldown-note"]')).toBeNull()

      await typeInto(field, 'b')
      expect(field.hasAttribute('aria-invalid')).toBe(false)
      expect(field.hasAttribute('aria-describedby')).toBe(false)
      expect(document.getElementById(describedBy!)).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('#3678: Enter on an empty field gives the same linked error; another step starts clean', async () => {
    const { host, api, unmount } = await mount(makeStep('p2'))
    try {
      const field = input(host)
      field.focus()
      await act(async () => {
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      expect(field.getAttribute('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(field)

      await act(async () => { api.setStep(makeStep('p3')) })
      expect(input(host).hasAttribute('aria-invalid')).toBe(false)
      expect(input(host).hasAttribute('aria-describedby')).toBe(false)
      expect(host.querySelector('[role="alert"]')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('#3609: a free answer explains the rule before the field and has a visible action', async () => {
    const freeStep = { ...makeStep('free'), answer: buildAnswerChecker('any_text', '{"min_length":4}') }
    const { host, api, onSubmit, onWrongAttempt, unmount } = await mount(freeStep)
    try {
      const field = input(host)
      const note = document.getElementById(field.getAttribute('aria-describedby')!)!
      const action = checkButton(host)
      expect(note.textContent).toContain('правильного варианта нет')
      expect(note.textContent).toContain('4 символа')
      expect(note.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(action.textContent).toBe('Сохранить ответ и продолжить')
      expect(action.getAttribute('aria-label')).toBe(action.textContent)

      await act(async () => { action.click() })
      const noteAndError = field.getAttribute('aria-describedby')!.split(' ')
      expect(noteAndError).toHaveLength(2)
      expect(document.getElementById(noteAndError[0])).toBe(note)
      expect(document.getElementById(noteAndError[1])?.getAttribute('role')).toBe('alert')

      await typeInto(field, 'да')
      await act(async () => { action.click() })
      expect(onWrongAttempt).toHaveBeenCalledTimes(1)
      expect(onSubmit).not.toHaveBeenCalled()
      expect(field.getAttribute('aria-invalid')).toBe('true')
      const [ruleId, lengthErrorId] = field.getAttribute('aria-describedby')!.split(' ')
      expect(ruleId).toBe(note.id)
      const lengthError = document.getElementById(lengthErrorId)
      expect(lengthError?.getAttribute('role')).toBe('alert')
      expect(lengthError?.textContent).toContain('Слишком коротко')

      await typeInto(field, 'Просто моё наблюдение')
      expect(field.hasAttribute('aria-invalid')).toBe(false)
      expect(field.getAttribute('aria-describedby')).toBe(note.id)
      await act(async () => {
        action.click()
        await new Promise(resolve => setTimeout(resolve, 210))
      })
      expect(onSubmit).toHaveBeenCalledWith('Просто моё наблюдение')

      await act(async () => { api.setStep(makeStep('exact')) })
      expect(checkButton(host).getAttribute('aria-label')).toBe('Проверить ответ')
      expect(input(host).hasAttribute('aria-describedby')).toBe(false)
    } finally {
      await unmount()
    }
  })

  it('#4032: typing does not replace the free answer field’s visible accessible label', async () => {
    const { default: i18n } = require('@/i18n/instance')
    const { within } = require('@testing-library/dom')
    const freeStep = { ...makeStep('free'), answer: buildAnswerChecker('any_text', '{"min_length":4}') }
    await i18n.changeLanguage('en')
    let cleanup: (() => Promise<void>) | undefined
    try {
      const { host, api, unmount } = await mount(freeStep)
      cleanup = unmount
      const field = within(host).getByRole('textbox', { name: 'Your answer:' }) as HTMLInputElement
      const label = document.getElementById(field.getAttribute('aria-labelledby')!)
      const note = document.getElementById(field.getAttribute('aria-describedby')!)
      expect(label).toBe(within(host).getByText('Your answer:'))
      expect(label!.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(note?.textContent).toContain('At least 4 characters.')

      await typeInto(field, 'A carved arch')
      expect(field.value).toBe('A carved arch')
      expect(within(host).getByRole('textbox', { name: 'Your answer:' })).toBe(field)
      expect(within(host).getByText('Your answer:')).toBe(label)
      expect(field.getAttribute('aria-describedby')).toBe(note?.id)

      await act(async () => { api.setStep(makeStep('exact')) })
      expect(within(host).queryByText('Your answer:')).toBeNull()
      expect(input(host).hasAttribute('aria-labelledby')).toBe(false)
    } finally {
      await cleanup?.()
      await i18n.changeLanguage('ru')
    }
  })

  it('#3678: a real wrong answer keeps its previous, unlinked rendering', async () => {
    const { host, onWrongAttempt, unmount } = await mount(makeStep('p2'))
    try {
      const field = input(host)
      await typeInto(field, 'smok')
      await act(async () => { checkButton(host).click() })
      expect(onWrongAttempt).toHaveBeenCalledTimes(1)
      expect(recordQuestAnswerAttempt).toHaveBeenCalledTimes(1)
      expect(field.hasAttribute('aria-invalid')).toBe(false)
      expect(host.querySelector('[role="alert"]')).toBeNull()
    } finally {
      await unmount()
    }
  })

  it('#3720: the step title is a programmatic focus target outside the Tab order', async () => {
    const { host, unmount } = await mount(makeStep('p2'))
    try {
      const title = Array.from(host.querySelectorAll<HTMLElement>('[tabindex="-1"]'))
        .find((node) => node.textContent === 'Point p2')
      expect(title).toBeDefined()
      title!.focus()
      expect(document.activeElement).toBe(title)
    } finally {
      await unmount()
    }
  })
})

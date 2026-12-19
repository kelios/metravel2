/**
 * #4369: обложка квеста на стартовой карточке. Блок есть только на intro, у
 * квеста без обложки и при ошибке загрузки места под него нет, а пропсы, из
 * которых `ImageCardMedia` собирает адрес кадра, совпадают с серверным документом.
 */
import { act, cleanup, render } from '@testing-library/react-native'

import { QuestStepCard } from '@/components/quests/questWizardStepCard'
import QuestIntroCover from '@/components/quests/QuestIntroCover'
import { QUEST_COVER_MEDIA_PROPS, QUEST_INTRO_COVER_HEIGHT } from '@/components/quests/questCoverMedia'
import { createQuestWizardStyles } from '@/components/quests/questWizardStyles'
import { headingTypography } from '@/components/ui/headingLayout'
import { getThemedColors } from '@/constants/designSystem'
import { buildAnswerChecker } from '@/utils/questAdapters'
import { normalizeMediaUrl } from '@/utils/mediaUrl'

const mediaProps: Array<Record<string, unknown>> = []
jest.mock('@/components/ui/ImageCardMedia', () => {
  const { View } = require('react-native')
  return (props: Record<string, unknown>) => {
    mediaProps.push(props)
    return <View testID="cover-media" />
  }
})
jest.mock('@/utils/questAnswerTelemetry', () => ({ recordQuestAnswerAttempt: jest.fn() }))

const colors = getThemedColors(false) as any
const COVER = 'https://metravel.by/quest-cover/minsk-cipher.webp'

const renderCard = (stepId: string, introCoverSlot?: React.ReactNode) => {
  const styles = createQuestWizardStyles(colors, true, 390)
  return render(
    <QuestStepCard
      {...({
        colors, styles, index: stepId === 'intro' ? 0 : 1, attempts: 0, hintVisible: false, continueLabel: 'Дальше',
        onContinue: jest.fn(), onSubmit: jest.fn(), onWrongAttempt: jest.fn(), onToggleHint: jest.fn(),
        onSkip: jest.fn(), onSkipFarStep: jest.fn(), onSkipStuckStep: jest.fn(), showMap: false, onToggleMap: jest.fn(),
        step: { id: stepId, title: 'Вокзал', location: 'Минск', story: '', task: '', lat: 53.89, lng: 27.55,
          answer: buildAnswerChecker('any', '') },
        introCoverSlot,
      } as any)}
    />,
  )
}

afterEach(async () => {
  mediaProps.length = 0
  await cleanup()
})

it('рисует обложку над стартовой карточкой и не рисует её на шагах', async () => {
  const slot = <QuestIntroCover src={COVER} height={QUEST_INTRO_COVER_HEIGHT.mobile} />
  const intro = await renderCard('intro', slot)
  expect(intro.getByTestId('quest-intro-cover')).toBeTruthy()
  expect(intro.getByTestId('quest-intro-start')).toBeTruthy()
  await cleanup()
  const step = await renderCard('step-1', slot)
  expect(step.queryByTestId('quest-intro-cover')).toBeNull()
})

it('без обложки стартовая карточка не держит место под неё', async () => {
  const intro = await renderCard('intro')
  expect(intro.queryByTestId('quest-intro-cover')).toBeNull()
  expect(intro.queryByTestId('cover-media')).toBeNull()
})

it('резервирует высоту до загрузки и убирает блок, если кадр не загрузился', async () => {
  const screen = await render(<QuestIntroCover src={COVER} height={QUEST_INTRO_COVER_HEIGHT.mobile} />)
  expect(screen.getByTestId('quest-intro-cover').props.style).toEqual(
    expect.arrayContaining([{ height: QUEST_INTRO_COVER_HEIGHT.mobile }]),
  )
  const props = mediaProps[mediaProps.length - 1] as { onTerminalError: () => void; alt: string }
  expect(props.alt).toBe('')
  await act(async () => props.onTerminalError())
  expect(screen.queryByTestId('quest-intro-cover')).toBeNull()
})

it('высоты обложки укладываются в макет: телефон 132–160, desktop 220–280', () => {
  expect(QUEST_INTRO_COVER_HEIGHT.mobile).toBeGreaterThanOrEqual(132)
  expect(QUEST_INTRO_COVER_HEIGHT.mobile).toBeLessThanOrEqual(160)
  expect(QUEST_INTRO_COVER_HEIGHT.desktop).toBeGreaterThanOrEqual(220)
  expect(QUEST_INTRO_COVER_HEIGHT.desktop).toBeLessThanOrEqual(280)
})

it('адрес кадра собирается из тех же пропсов, что у серверного документа', async () => {
  await render(<QuestIntroCover src={COVER} height={QUEST_INTRO_COVER_HEIGHT.desktop} />)
  expect(mediaProps[mediaProps.length - 1]).toMatchObject({ src: COVER, ...QUEST_COVER_MEDIA_PROPS })
})

it.each([
  ['/quest-cover/minsk-cipher.webp'],
  ['https://metravel.by/quest-cover/minsk-cipher.webp'],
])('серверная проекция и бандл приводят обложку %s к одному адресу', (raw) => {
  const previous = process.env.EXPO_PUBLIC_API_URL
  process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by/api'
  try {
    // `absoluteImage` в scripts/lib/questWebProjection.js.
    expect(normalizeMediaUrl(raw)).toBe(new URL(raw, 'https://metravel.by').href)
  } finally {
    process.env.EXPO_PUBLIC_API_URL = previous
  }
})

it('заголовок квеста в боковой панели desktop берёт кегль из шкалы заголовков', () => {
  const styles = createQuestWizardStyles(colors, false, 1440) as any
  expect(styles.compactSidebarTitle).toMatchObject(headingTypography(1, 'narrow'))
})

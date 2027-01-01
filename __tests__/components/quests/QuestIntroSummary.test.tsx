import React from 'react'
import { render } from '@testing-library/react-native'
import QuestIntroSummary, { QuestIntroAge } from '@/components/quests/QuestIntroSummary'
import { resolveQuestAdmission } from '@/utils/questTags'
import { getQuestAgeBadgeLabel, getQuestAgeCategory } from '@/utils/questAudience'
import type { QuestRouteGeometryState } from '@/components/quests/useQuestRouteGeometry'

const route = (patch: Partial<QuestRouteGeometryState> = {}): QuestRouteGeometryState => ({
  status: 'ready', source: 'routed', distanceM: 4500, durationS: 2400,
  track: [[27, 53], [27.1, 53.1]], ...patch,
})

describe('quest introduction summary (#3065)', () => {
  it('shows real catalog values and the routed distance before start', async () => {
    const view = await render(<QuestIntroSummary ticketRequired={false} durationMin={90} difficulty="medium" pointsCount={5} routeComplete route={route()} />)
    expect(view.getByTestId('quest-intro-offer').props.children).toBe('Бесплатно · без гида · 5 точек · 1 ч 30 мин')
    expect(view.getByText('Средне')).toBeTruthy()
    expect(view.getByText('4,5 км')).toBeTruthy()
  })

  it('names the points once and leaves out an unknown duration instead of guessing it (#3219)', async () => {
    const view = await render(<QuestIntroSummary ticketRequired={false} pointsCount={9} routeComplete route={route()} />)
    expect(view.getByTestId('quest-intro-offer').props.children).toBe('Бесплатно · без гида · 9 точек')
    expect(view.queryByText('Точки')).toBeNull()
    expect(view.queryByText('9')).toBeNull()
  })

  // #3822: территория по билету — «Бесплатно» не обещаем, остальная строка та же.
  it('replaces the free promise with ticketed entry for a ticketed quest (#3822)', async () => {
    const view = await render(<QuestIntroSummary durationMin={90} pointsCount={5} routeComplete route={route()} ticketRequired />)
    expect(view.getByTestId('quest-intro-offer').props.children).toBe('Вход по билету · без гида · 5 точек · 1 ч 30 мин')
    await view.rerender(<QuestIntroSummary pointsCount={5} routeComplete route={route()} ticketRequired />)
    expect(view.getByTestId('quest-intro-offer').props.children).toBe('Вход по билету · без гида · 5 точек')
  })

  it('shows no price on a cold entry until the ticket requirement is known (#3916)', async () => {
    const props = { pointsCount: 5, routeComplete: true, route: route() }
    const view = await render(<QuestIntroSummary {...props} metaLoading />)
    const offer = () => view.getByTestId('quest-intro-offer').props.children
    expect(offer()).toBe('Без гида · 5 точек')
    await view.rerender(<QuestIntroSummary {...props} durationMin={90} />)
    expect(offer()).toBe('Без гида · 5 точек · 1 ч 30 мин')
    await view.rerender(<QuestIntroSummary {...props} durationMin={90} ticketRequired />)
    expect(offer()).toBe('Вход по билету · без гида · 5 точек · 1 ч 30 мин')
  })

  it.each([
    { tags: ['ticket-required'], pointRole: 'required', openingHours: 'Вт–вс. Пн выходной.', remind: true },
    { tags: ['ticket-required'], pointRole: 'optional', openingHours: 'Вт–вс. Пн выходной.', remind: false },
    { tags: [], pointRole: 'required', openingHours: 'Задание выполняется с тротуара.', remind: false },
    { tags: [], pointRole: 'required', openingHours: '', remind: false },
    { tags: ['ticket-required'], pointRole: 'required', openingHours: ' ', remind: false },
  ])('keeps the format independent of the schedule (#3916) %j', async ({ tags, pointRole, openingHours, remind }) => {
    const admission = resolveQuestAdmission({ tags, steps: [{ pointRole, poiInfo: { openingHours } }] })
    const view = await render(<QuestIntroSummary {...admission} pointsCount={7} routeComplete route={route()} />)
    expect(view.getByTestId('quest-intro-self-guided').props.children).toBe(remind
      ? 'Проходите квест самостоятельно, в своём темпе. Перед поездкой уточните часы работы.'
      : 'Проходите квест самостоятельно, в своём темпе.')
  })

  it('distinguishes loading, absent metadata and an unrouted fallback', async () => {
    const view = await render(<QuestIntroSummary metaLoading pointsCount={2} routeComplete route={route({ status: 'loading', source: 'direct' })} />)
    expect(view.getAllByText('Загрузка…')).toHaveLength(2)
    await view.rerender(<QuestIntroSummary pointsCount={2} routeComplete route={route({ status: 'fallback', source: 'direct' })} />)
    expect(view.getAllByText('Нет данных')).toHaveLength(2)
    expect(view.queryByText('4,5 км')).toBeNull()
  })

  it('does not present a partial route as a complete distance', async () => {
    const view = await render(<QuestIntroSummary pointsCount={3} routeComplete={false} route={route()} />)
    expect(view.queryByText('4,5 км')).toBeNull()
    expect(view.getAllByText('Нет данных')).toHaveLength(2)
  })
})


it('uses exactly the catalog age recommendation on both intro presentations and never invents age', async () => {
  const props = { pointsCount: 5, routeComplete: true, route: route(), durationMin: 90, difficulty: 'medium' as const }
  const summary = await render(<QuestIntroSummary {...props} tags={['kids', 'age-8-10']} />)
  for (const tags of [['kids', 'age-8-10'], ['teens', 'age-11-14'], ['kids']]) {
    await summary.rerender(<QuestIntroSummary {...props} tags={tags} />)
    const expected = getQuestAgeBadgeLabel(getQuestAgeCategory(tags))!
    expect(summary.getByText('Рекомендуемый возраст')).toBeTruthy()
    expect(summary.getByText(expected)).toBeTruthy()
    const compact = await render(<QuestIntroAge tags={tags} />)
    expect(compact.getByText(expected)).toBeTruthy()
    await compact.unmount()
  }
  await summary.rerender(<QuestIntroSummary {...props} tags={['history']} />)
  expect(summary.queryByText('Рекомендуемый возраст')).toBeNull()
  const compact = await render(<QuestIntroAge tags={undefined} />)
  expect(compact.queryByTestId('quest-intro-native-age')).toBeNull()
})

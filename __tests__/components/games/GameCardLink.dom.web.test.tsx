import type React from 'react'

import type { GameActivity } from '@/components/games/gameActivity'
import { gameActivityConditions, gameActivityRules, gameActivityTitle } from '@/components/games/gameActivityText'
import { manifestGames } from '../home/homeGamesFixtures'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let WalkDeckPanel: typeof import('@/components/games/WalkDeckPanel').default
let ActivitySlotCard: typeof import('@/components/games/slot/ActivitySlotCard').default
let SlotLinkRow: typeof import('@/components/games/slot/ActivitySlotRow').SlotLinkRow

jest.mock('expo-router', () => {
  const mockReact = require('react')
  return {
    router: { push: jest.fn() },
    Link: ({ href, asChild, children, ...props }: any) => (asChild
      ? mockReact.cloneElement(mockReact.Children.only(children), { ...props, href })
      : mockReact.createElement('a', { ...props, href }, children)),
  }
})
jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: jest.fn(), sendAnalyticsEvent: jest.fn() }))

// Колода первого выпуска «Городские следопыты»: условия и правила приходят из меты манифеста.
const deck = manifestGames.find(item => item.kind === 'deck') as GameActivity

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  WalkDeckPanel = require('@/components/games/WalkDeckPanel').default
  ActivitySlotCard = require('@/components/games/slot/ActivitySlotCard').default
  SlotLinkRow = require('@/components/games/slot/ActivitySlotRow').SlotLinkRow
})

afterEach(() => testDom.cleanup())

/** Текст описания ссылки: строки, на которые указывает `aria-describedby`, в порядке ссылок. */
function describedText(link: HTMLElement): string[] {
  const ids = (link.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
  return ids.map(id => document.getElementById(id)?.textContent ?? `<нет #${id}>`)
}

it('keeps a short link name and describes the deck card by its audience, conditions and rules (#4410)', () => {
  expect(deck).toBeTruthy()
  testDom.render(createElement(WalkDeckPanel, { deck }))
  const link = testDom.screen.getByRole('link', { name: `Играть онлайн: ${deck.title}` })
  const description = describedText(link)
  expect(description).toEqual(['Детская колода', gameActivityConditions(deck), gameActivityRules(deck).text])
  expect(description.join(' ')).toMatch(/От 6 лет/)
  // Описанные строки — внутри самой карточки, видимые, а не скрытый дубль.
  for (const id of link.getAttribute('aria-describedby')!.split(' ')) expect(link.contains(document.getElementById(id))).toBe(true)
})

it('describes the slot card by its kind and conditions and the row by its note, with unique ids per card', () => {
  testDom.render(createElement('div', null,
    createElement(ActivitySlotCard, { activity: deck, entry: 'slot', onClick: jest.fn(), fluid: true }),
    createElement(SlotLinkRow, {
      kind: 'quest', title: 'Тайны Несвижа', note: 'Квест · 2 часа', href: '/quests/1', accessibilityLabel: 'Открыть: Тайны Несвижа',
      onPress: jest.fn(),
    }),
  ))
  const card = testDom.screen.getByRole('link', { name: `Открыть: ${gameActivityTitle(deck).text}` })
  expect(describedText(card)[0]).toBe('Игра для прогулки')
  expect(describedText(card)[1]).toMatch(/От 6 лет/)
  const row = testDom.screen.getByRole('link', { name: 'Открыть: Тайны Несвижа' })
  expect(describedText(row)).toEqual(['Квест · 2 часа'])
  expect(card.getAttribute('aria-describedby')).not.toBe(row.getAttribute('aria-describedby'))
})

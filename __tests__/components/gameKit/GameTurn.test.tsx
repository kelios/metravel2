import { fireEvent, render } from '@testing-library/react-native'

import GameEngine from '@/components/gameKit/GameEngine'
import { GameProvider } from '@/components/gameKit/GameProvider'
import { gameText } from '@/components/gameKit/gameText'
import type { KitGame } from '@/components/gameKit/types'

const photo = { kind: 'reveal', image: '/photo.webp', alt: 'Photo', options: ['A', 'B'], answer: 1 } satisfies KitGame
const memory = { kind: 'memory', pairs: [{ label: 'A', image: '/a.webp' }, { label: 'B', image: '/b.webp' }] } satisfies KitGame
const statements = {
  kind: 'truefalse',
  items: [{ statement: 'A', isTrue: false, explain: 'X' }, { statement: 'B', isTrue: true, explain: 'Y' }],
} satisfies KitGame
const question = { question: 'Q', min: 0, max: 100, answer: 55, step: 5, unit: 'm' }
const estimate = { kind: 'estimate', questions: [question, { ...question, answer: 56 }] } satisfies KitGame

async function setup(game: KitGame, host = false) {
  const turn = { host, onAnswer: jest.fn(), onNext: jest.fn() }
  const onComplete = jest.fn()
  const draw = (locked: boolean) => (
    <GameProvider
      paper={{ paper: 'white', tag: 'white', ink: 'black', inkMuted: 'gray', gold: 'gold', edge: 'gray', success: 'green' }}
      cover={{ tile: 'white', edge: 'gray', icon: 'black' }}
      namespace={gameText}
      turn={{ ...turn, locked }}
      Medal={() => null}
      renderResult={() => null}
    >
      <GameEngine game={game} onComplete={onComplete} seed="test" onOpenLink={jest.fn()} />
    </GameProvider>
  )
  const view = await render(draw(true))
  const lock = (locked: boolean) => view.rerender(draw(locked))
  const press = (id: string) => fireEvent.press(view.getByTestId(`game-${id}`))
  return { ...turn, onComplete, view, lock, press }
}

it('keeps the reveal board locked and settles only fresh guesses', async () => {
  const { view, lock, press, onAnswer, onComplete } = await setup(photo)
  await press('reveal-tile-0')
  await press('reveal-option-0')
  expect(view.getByTestId('game-reveal-tile-0')).toBeTruthy()
  expect(onAnswer).not.toHaveBeenCalled()
  await lock(false)
  await press('reveal-option-0')
  await press('reveal-option-0')
  await press('reveal-option-1')
  expect(onAnswer.mock.calls).toEqual([[false], [true]])
  expect(onComplete).toHaveBeenCalledTimes(1)
})

it('counts a memory attempt only on the second distinct card', async () => {
  const { view, lock, press, onAnswer } = await setup(memory)
  await press('memory-card-0')
  expect(view.getByTestId('game-memory-cover-0')).toBeTruthy()
  await lock(false)
  await press('memory-card-0')
  await press('memory-card-0')
  expect(onAnswer).not.toHaveBeenCalled()
  await press('memory-card-1')
  await press('memory-card-2')
  await press('memory-card-3')
  expect(onAnswer.mock.calls).toEqual([[true], [true]])
})

it('settles a mismatched memory pair only once', async () => {
  const { lock, press, onAnswer } = await setup(memory)
  await lock(false)
  await press('memory-card-0')
  await press('memory-card-2')
  await press('memory-card-3')
  expect(onAnswer.mock.calls).toEqual([[false]])
})

it('blocks answering and advancing independently, retaining the explanation', async () => {
  const { view, lock, press, onAnswer, onNext, onComplete } = await setup(statements)
  await press('truefalse-false')
  expect(onAnswer).not.toHaveBeenCalled()
  await lock(false)
  await press('truefalse-true')
  await lock(true)
  await press('truefalse-next')
  expect(view.getByText('X')).toBeTruthy()
  expect(onNext).not.toHaveBeenCalled()
  await lock(false)
  await press('truefalse-next')
  await press('truefalse-true')
  await press('truefalse-next')
  expect(onAnswer.mock.calls).toEqual([[false], [true]])
  expect(onNext).toHaveBeenCalledTimes(1)
  expect(onComplete).toHaveBeenCalledTimes(1)
})

it('scores only three-star estimates, including the 5% boundary', async () => {
  const { view, lock, press, onAnswer, onNext, onComplete } = await setup(estimate)
  await press('estimate-minus')
  await press('estimate-submit')
  expect(view.getByText('50 m')).toBeTruthy()
  expect(onAnswer).not.toHaveBeenCalled()
  await lock(false)
  await press('estimate-submit')
  await lock(true)
  await press('estimate-next')
  expect(onNext).not.toHaveBeenCalled()
  await lock(false)
  await press('estimate-next')
  await press('estimate-submit')
  expect(onAnswer.mock.calls).toEqual([[true], [false]])
  expect(onNext).toHaveBeenCalledTimes(1)
  expect(onComplete).toHaveBeenCalledTimes(1)
})

it.each([
  { game: photo, control: 'reveal-option-0', verdict: 'reveal-answer' },
  { game: statements, control: 'truefalse-true', verdict: 'truefalse-verdict' },
  { game: estimate, control: 'estimate-track', verdict: 'estimate-verdict' },
])('lets the host show the $game.kind answer only after unlocking', async ({ game, control, verdict }) => {
  const { view, lock, press, onAnswer } = await setup(game, true)
  expect(view.queryByTestId(`game-${control}`)).toBeNull()
  await press('show-answer')
  expect(onAnswer).not.toHaveBeenCalled()
  await lock(false)
  await press('show-answer')
  expect(view.getByTestId(`game-${verdict}`)).toBeTruthy()
  expect(onAnswer.mock.calls).toEqual([[true]])
  expect(view.queryByTestId('game-show-answer')).toBeNull()
  if (game.kind === 'truefalse') expect(view.getByText('Выдумка')).toBeTruthy()
  if (game.kind === 'reveal') expect(view.getByText('B')).toBeTruthy()
  if (game.kind === 'estimate') expect(view.getByText(/55 m/)).toBeTruthy()
})

it('allows the host to read the choices without revealing or scoring the answer', async () => {
  const { view, press, onAnswer } = await setup(photo, true)
  expect(view.queryByText('A')).toBeNull()
  await press('show-choices')
  expect(view.getByText('A')).toBeTruthy()
  expect(view.getByText('B')).toBeTruthy()
  expect(view.queryByTestId('game-reveal-answer')).toBeNull()
  expect(onAnswer).not.toHaveBeenCalled()
})

import { fireEvent, render, screen } from '@testing-library/react-native'

import GamePassport from '@/components/games/passport/GamePassport'
import { useGamePassport } from '@/components/games/passport/useGamePassport'
import { i18n } from '@/i18n'
import { startGameFileAction } from '@/utils/games/gameFileAction'
import { shareOrCopy } from '@/utils/shareOrCopy'

jest.mock('@/components/games/passport/useGamePassport', () => ({ useGamePassport: jest.fn() }))
jest.mock('@/utils/games/gameFileAction', () => ({ startGameFileAction: jest.fn() }))
jest.mock('@/utils/shareOrCopy', () => ({ shareOrCopy: jest.fn() }))
jest.mock('expo-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
}))

const empty = { guest: true, stamps: [], activities: 0, formats: 0, firstHref: '/games/raskraska-mir' }

beforeEach(async () => {
  jest.clearAllMocks()
  await i18n.changeLanguage('ru')
})

it('offers a guest three empty slots and a blank booklet without a sign-in', async () => {
  jest.mocked(useGamePassport).mockReturnValue(empty)
  jest.mocked(startGameFileAction).mockResolvedValue(true)
  await render(<GamePassport />)
  expect(screen.getAllByTestId('game-passport-slot', { includeHiddenElements: true })).toHaveLength(3)
  expect(screen.getByTestId('game-passport-first')).toBeTruthy()
  expect(screen.getByText('0/1')).toBeTruthy()
  expect(screen.getByTestId('game-passport-guest')).toBeTruthy()
  await fireEvent.press(screen.getByTestId('game-passport-pdf'))
  expect(startGameFileAction).toHaveBeenCalledWith('/game-passport/ru.pdf')
  expect(screen.queryByTestId('game-passport-stamp')).toBeNull()
})

it('dates the owner stamp in UTC and shares only the count and public games link', async () => {
  jest.mocked(useGamePassport).mockReturnValue({
    ...empty, guest: false, activities: 1, formats: 1,
    stamps: [{ key: 'travel:946', label: 'Несвиж', day: '2026-12-21' }],
  })
  jest.mocked(shareOrCopy).mockResolvedValue('copied')
  await render(<GamePassport />)
  expect(screen.getByText('Несвиж')).toBeTruthy()
  expect(screen.getByText('21.12.2026')).toBeTruthy()
  expect(screen.getByText('1/1')).toBeTruthy()
  expect(screen.queryByTestId('game-passport-first')).toBeNull()
  expect(screen.queryByTestId('game-passport-guest')).toBeNull()
  await fireEvent.press(screen.getByTestId('game-passport-share'))
  const [request] = jest.mocked(shareOrCopy).mock.calls[0]
  expect(request.web.url).toMatch(/\/games$/)
  expect(request.copyText).toContain('1')
  expect(JSON.stringify(request)).not.toMatch(/Несвиж|946|2026|profile/)
})

it('displays the three badge thresholds without awarding extra progress above the target', async () => {
  jest.mocked(useGamePassport).mockReturnValue({
    ...empty, activities: 6, formats: 4,
    stamps: [{ key: 'travel:1', label: 'Мир', day: '2026-12-21' }],
  })
  await render(<GamePassport />)
  for (const text of ['Первая игра', '1/1', 'Три штампа', '1/3', 'Три формата', '3/3']) {
    expect(screen.getByText(text)).toBeTruthy()
  }
})

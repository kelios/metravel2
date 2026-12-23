import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import type { CharacterPathOption } from '@/api/gamification'
import CharacterPathChoice from '@/components/achievements/CharacterPathChoice'

const mockMutate = jest.fn()
jest.mock('@/hooks/useGamification', () => ({ useChooseCharacterPath: () => ({ mutate: mockMutate, isPending: false }) }))
jest.mock('@/components/achievements/GamificationIcons', () => ({ ProgressionAnimalMedallion: () => null }))
const option = (slug: string, canSelect: boolean): CharacterPathOption => ({
  slug, name: slug, description: 'fixture', emoji: '', score: 0, level: null, canSelect,
  lockedReason: canSelect ? null : 'Unlocks at level 5',
} as CharacterPathOption)

it('makes the mixed locked path noninteractive and explains the actual unlock level', async () => {
  const tree = await render(<CharacterPathChoice options={[option('fox', true), option('dog', false)]} />)
  const locked = tree.getByTestId('character-path-dog')
  expect(locked.props.accessibilityState.disabled).toBe(true)
  expect(locked.props.accessibilityHint).toContain('5')
  await fireEvent.press(locked)
  expect(mockMutate).not.toHaveBeenCalled()
  await fireEvent.press(tree.getByTestId('character-path-fox'))
  expect(mockMutate).toHaveBeenCalledWith({ pathSlug: 'fox' })
  expect(mockMutate).toHaveBeenCalledTimes(1)
})
it('shows all-locked options without allowing a choice', async () => {
  mockMutate.mockClear()
  const tree = await render(<CharacterPathChoice options={[option('dog', false), option('fox', false)]} />)
  for (const slug of ['dog', 'fox']) {
    const path = tree.getByTestId(`character-path-${slug}`)
    expect(path.props.accessibilityState.disabled).toBe(true)
    await fireEvent.press(path)
  }
  expect(mockMutate).not.toHaveBeenCalled()
})

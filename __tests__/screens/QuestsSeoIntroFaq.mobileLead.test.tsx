import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import QuestsSeoIntroFaq from '@/screens/tabs/QuestsSeoIntroFaq'

// #2781: on a phone the /quests intro took the whole first screen. The lead is
// clamped to three lines with a toggle; the full text stays in the markup.
// On wider screens the intro is one row: a single-line lead, the same toggle
// and the scenario link, so the quest grid starts right under the header.
const mockBreakpoints = { isMobile: true }
jest.mock('@/hooks/useResponsive', () => ({
  useBreakpoints: () => mockBreakpoints,
}))
jest.mock('expo-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
}))

beforeEach(() => {
  mockBreakpoints.isMobile = true
})

it('clamps the lead on a phone and expands it on demand without dropping the text', async () => {
  const view = await render(<QuestsSeoIntroFaq variant="intro" lead="Длинное описание городских квестов" />)
  const lead = view.getByTestId('quests-seo-lead')
  expect(lead.props.numberOfLines).toBe(3)
  expect(lead.props.children).toBe('Длинное описание городских квестов')
  expect(view.getByTestId('quests-seo-eyebrow')).toBeTruthy()

  await fireEvent.press(view.getByTestId('quests-seo-lead-toggle'))
  expect(view.getByTestId('quests-seo-lead').props.numberOfLines).toBeUndefined()
  expect(view.getByText('Свернуть')).toBeTruthy()
})

it('keeps the intro to one row on wider screens and expands the full lead on demand', async () => {
  mockBreakpoints.isMobile = false
  const view = await render(<QuestsSeoIntroFaq variant="intro" lead="Длинное описание городских квестов" />)
  const lead = view.getByTestId('quests-seo-lead')
  expect(lead.props.numberOfLines).toBe(1)
  expect(lead.props.children).toBe('Длинное описание городских квестов')
  // The chip repeats the first words of the lead and would push it off the row.
  expect(view.queryByTestId('quests-seo-eyebrow')).toBeNull()
  expect(view.getByTestId('quests-seo-scenario-link')).toBeTruthy()
  expect(view.getByTestId('quests-seo-intro').props.dataSet).toEqual({ questsLeadClamped: true })

  await fireEvent.press(view.getByTestId('quests-seo-lead-toggle'))
  expect(view.getByTestId('quests-seo-lead').props.numberOfLines).toBeUndefined()
  expect(view.getByTestId('quests-seo-intro').props.dataSet).toEqual({ questsLeadClamped: false })
  expect(view.getByText('Свернуть')).toBeTruthy()
})

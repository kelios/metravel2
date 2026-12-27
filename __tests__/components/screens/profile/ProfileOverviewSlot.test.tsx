import { fireEvent, render } from '@testing-library/react-native'
import { ProfileOverviewTab } from '@/components/screens/profile/ProfileOverviewSlot.web'

const mockImport = jest.fn()
const mockOpen = jest.fn()
let mockOnline = false

jest.mock('@/components/screens/profile/ProfileOverviewTab', () => {
  mockImport()
  if (!mockOnline) throw new Error('Overview import offline')
  const { createElement } = require('react')
  const { Pressable, Text } = require('react-native')
  return {
    ProfileOverviewTab: ({ userId, onStartQuest }: { userId: string; onStartQuest: () => void }) =>
      createElement(Pressable, { onPress: onStartQuest }, createElement(Text, null, userId)),
  }
})
jest.mock('@/utils/logger', () => ({ logError: jest.fn() }))

it('loads the overview on selection and retries the rejected import after reconnecting', async () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    const overview = (
      <ProfileOverviewTab
        userProp={{ name: 'Test', email: '', hasDisplayName: true }}
        profile={{} as never}
        userId="fixture-owner"
        travelsCount={1}
        onCreateRoute={jest.fn()}
        onStartQuest={mockOpen}
      />
    )
    const view = await render(<>{null}</>)
    expect(mockImport).not.toHaveBeenCalled()
    await view.rerender(overview)
    await view.findByText('Overview import offline', {}, { timeout: 4000 })
    const failed = mockImport.mock.calls.length
    expect(failed).toBeGreaterThan(0)
    mockOnline = true
    await fireEvent.press(view.getByRole('button'))
    await fireEvent.press(await view.findByText('fixture-owner'))
    expect(mockImport.mock.calls.length).toBeGreaterThan(failed)
    expect(mockOpen).toHaveBeenCalledTimes(1)
    await view.rerender(<>{null}</>)
    await view.rerender(overview)
    expect(await view.findByText('fixture-owner')).toBeTruthy()
  } finally {
    consoleError.mockRestore()
  }
})

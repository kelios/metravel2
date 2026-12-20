import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { Platform } from 'react-native'
import QuestsMobileToolbar from '@/screens/tabs/QuestsMobileToolbar'

jest.mock('@expo/vector-icons/Feather', () => 'Feather')
jest.mock('@/components/layout/NavigationIcon', () => 'NavigationIcon')

it('offers a visible web stepper only on overflow and a return at the end (#4352)', async () => {
  const platform = Platform.OS
  const onAction = jest.fn()
  try {
    (Platform as { OS: string }).OS = 'web'
    const view = await render(<QuestsMobileToolbar
      styles={{}} colors={{}} searchField={null} sortChips={null} viewMode="list"
      onToggleViewMode={onAction} onOpenFilterDrawer={onAction}
      selectedCityId={null} kidsFilterId="kids" bikeFilterId="bike" nearbyId="nearby"
      onShowKids={onAction} onShowBike={onAction} onShowNearby={onAction}
      geoRequesting={false} showResetChip={false} onResetFilters={onAction}
    />)
    const scroller = view.getByTestId('quests-mobile-chips')
    await fireEvent(scroller, 'layout', { nativeEvent: { layout: { width: 250 } } })
    await fireEvent(scroller, 'contentSizeChange', 230, 44)
    expect(view.queryByTestId('quests-mobile-chips-step')).toBeNull()
    await fireEvent(scroller, 'contentSizeChange', 500, 44)
    expect(view.getByRole('button', { name: 'Ещё темы и фильтры' })).toBeTruthy()
    await fireEvent.scroll(scroller, { nativeEvent: { contentOffset: { x: 250, y: 0 } } })
    expect(view.getByRole('button', { name: 'К началу списка тем' })).toBeTruthy()
  } finally {
    (Platform as { OS: string }).OS = platform
  }
})

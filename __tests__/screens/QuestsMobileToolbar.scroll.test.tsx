import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { sendAnalyticsEvent } from '@/utils/analytics'
import QuestsMobileToolbar from '@/screens/tabs/QuestsMobileToolbar'

jest.mock('@expo/vector-icons/Feather', () => 'Feather')
jest.mock('@/components/layout/NavigationIcon', () => 'NavigationIcon')
jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn() }))

it('offers a visible web stepper only on overflow and a return at the end (#4352)', async () => {
  const platform = Platform.OS
  const onAction = jest.fn()
  try {
    (Platform as { OS: string }).OS = 'web'
    const view = await render(<QuestsMobileToolbar
      styles={{}} colors={{}} searchField={null} sortChips={null} viewMode="list"
      onToggleViewMode={onAction} onOpenFilterDrawer={onAction}
      selectedCityId={null} themeChips={[{ id: 'mystic', selectionId: '__theme__:mystic', label: 'Мистика', icon: 'map' }]}
      onShowTheme={onAction} kidsFilterId="kids" bikeFilterId="bike" nearbyId="nearby"
      onShowKids={onAction} onShowBike={onAction} onShowNearby={onAction}
      geoRequesting={false} showResetChip={false} onResetFilters={onAction}
    />)
    const scroller = view.getByTestId('quests-mobile-chips')
    await fireEvent(scroller, 'layout', { nativeEvent: { layout: { width: 250 } } })
    await fireEvent(scroller, 'contentSizeChange', 230, 44)
    expect(view.queryByTestId('quests-mobile-chips-step')).toBeNull()
    await fireEvent(scroller, 'contentSizeChange', 500, 44)
    await fireEvent.press(view.getByRole('button', { name: 'Ещё темы и фильтры' }))
    expect(sendAnalyticsEvent).toHaveBeenNthCalledWith(1, 'quest_catalog_theme_reveal')
    await fireEvent.press(view.getByTestId('quests-show-theme-mystic'))
    expect(sendAnalyticsEvent).toHaveBeenNthCalledWith(2, 'quest_catalog_theme_open')
    expect(onAction).toHaveBeenCalledWith('__theme__:mystic')
    await fireEvent.scroll(scroller, { nativeEvent: { contentOffset: { x: 250, y: 0 } } })
    await fireEvent.press(view.getByRole('button', { name: 'К началу списка тем' }))
    expect(sendAnalyticsEvent).toHaveBeenCalledTimes(2)
  } finally {
    (Platform as { OS: string }).OS = platform
  }
})

it('keeps «nearby» first with and without the reset chip (#5467)', async () => {
  const onAction = jest.fn()
  const toolbar = (showResetChip: boolean) => (
    <QuestsMobileToolbar
      styles={{}} colors={{}} searchField={null} sortChips={null} viewMode="list"
      onToggleViewMode={onAction} onOpenFilterDrawer={onAction} selectedCityId={showResetChip ? 'nearby' : null}
      kidsFilterId="kids" bikeFilterId="bike" nearbyId="nearby" onShowKids={onAction} onShowBike={onAction}
      onShowNearby={onAction} geoRequesting={false} showResetChip={showResetChip} onResetFilters={onAction}
    />
  )
  const view = await render(toolbar(false))
  const chips = () => view.getAllByRole('button').map((chip) => chip.props.testID as string)
    .filter((id) => /^quests-(show|reset)/.test(id))
  expect(chips()).toEqual(['quests-show-nearby', 'quests-show-kids', 'quests-show-bike'])
  await view.rerender(toolbar(true))
  expect(chips()).toEqual(['quests-show-nearby', 'quests-reset-filters', 'quests-show-kids', 'quests-show-bike'])
})

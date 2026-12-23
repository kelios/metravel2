import React from 'react'
import { Platform } from 'react-native'
import { fireEvent, render, within } from '@testing-library/react-native'

import { PointsListBulkMapBar } from '@/components/UserPoints/PointsListBulkMapBar'

const styles = { bulkMapBar: {}, bulkMapBarRow: {}, bulkMapBarText: {} }

const renderBar = async (overrides: Partial<React.ComponentProps<typeof PointsListBulkMapBar>> = {}) => {
  const props = {
    styles: styles as never,
    isWideScreenWeb: false,
    bulkProgress: null,
    selectedCount: 0,
    isBulkWorking: false,
    onBackToList: jest.fn(),
    onClearSelection: jest.fn(),
    onOpenBulkEdit: jest.fn(),
    onOpenDeleteSelected: jest.fn(),
    onDone: jest.fn(),
    ...overrides,
  }
  const view = await render(<PointsListBulkMapBar {...props} />)
  return { view, props }
}

const labelledInRow = (view: { getByTestId: (id: string) => React.ReactElement }) => within(view.getByTestId('bulk-map-actions'))
  .getAllByRole('button')
  .filter((button) => button.props.testID !== 'bulk-map-more')

describe('PointsListBulkMapBar actions', () => {
  const originalOS = Platform.OS
  beforeAll(() => { (Platform.OS as string) = 'android' })
  afterAll(() => { (Platform.OS as string) = originalOS })

  it('shows list and done when nothing is selected', async () => {
    const { view, props } = await renderBar()
    expect(labelledInRow(view).map((button) => button.props.testID)).toEqual(['bulk-map-list', 'bulk-map-done'])
    expect(view.queryByTestId('bulk-map-more')).toBeNull()
    await fireEvent.press(view.getByTestId('bulk-map-list'))
    expect(props.onBackToList).toHaveBeenCalledTimes(1)
    await fireEvent.press(view.getByTestId('bulk-map-done'))
    expect(props.onDone).toHaveBeenCalledTimes(1)
  })

  it('keeps at most three labelled actions when points are selected and puts the rest in the menu', async () => {
    const { view, props } = await renderBar({ selectedCount: 2 })
    const labelled = labelledInRow(view)
    expect(labelled.length).toBeLessThanOrEqual(3)
    expect(labelled.map((button) => button.props.testID)).toEqual(['bulk-map-edit', 'bulk-map-done'])
    expect(view.queryByTestId('bulk-map-menu-delete')).toBeNull()

    await fireEvent.press(view.getByTestId('bulk-map-more'))
    await fireEvent.press(view.getByTestId('bulk-map-menu-list'))
    expect(props.onBackToList).toHaveBeenCalledTimes(1)
    await fireEvent.press(view.getByTestId('bulk-map-more'))
    await fireEvent.press(view.getByTestId('bulk-map-menu-clear'))
    expect(props.onClearSelection).toHaveBeenCalledTimes(1)
    await fireEvent.press(view.getByTestId('bulk-map-more'))
    await fireEvent.press(view.getByTestId('bulk-map-menu-delete'))
    expect(props.onOpenDeleteSelected).toHaveBeenCalledTimes(1)
  })

  it('does not run row or menu actions while a bulk job is in progress', async () => {
    const { view, props } = await renderBar({ selectedCount: 2, isBulkWorking: true })
    await fireEvent.press(view.getByTestId('bulk-map-edit'))
    await fireEvent.press(view.getByTestId('bulk-map-done'))
    await fireEvent.press(view.getByTestId('bulk-map-more'))
    expect(props.onOpenBulkEdit).not.toHaveBeenCalled()
    expect(props.onDone).not.toHaveBeenCalled()
    expect(view.queryByTestId('bulk-map-menu-delete')).toBeNull()
  })
})

import React from 'react'
import { Platform } from 'react-native'
import { act, fireEvent, render, within } from '@testing-library/react-native'

import { PointsListBulkMapBar } from '@/components/UserPoints/PointsListBulkMapBar'

const styles = { bulkMapBar: {}, bulkMapBarRow: {}, bulkMapBarText: {} }

const renderBar = async (overrides: Partial<React.ComponentProps<typeof PointsListBulkMapBar>> = {}) => {
  const props = {
    styles: styles as never,
    isWideScreenWeb: false,
    bulkProgress: null,
    selectedCount: 0,
    menuScope: { isCurrent: () => true },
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


describe('PointsListBulkMapBar delayed native actions', () => {
  const originalOS = Platform.OS
  beforeEach(() => { (Platform.OS as string) = 'ios'; jest.useFakeTimers() })
  afterEach(() => { jest.useRealTimers(); (Platform.OS as string) = originalOS })

  const drainDismiss = () => act(async () => { jest.advanceTimersByTime(450) })
  const chooseDelete = async (view: Awaited<ReturnType<typeof renderBar>>['view']) => {
    await fireEvent.press(view.getByTestId('bulk-map-more'))
    await fireEvent.press(view.getByTestId('bulk-map-menu-delete'))
  }

  it('runs the current delete exactly once after the sheet closes', async () => {
    const { view, props } = await renderBar({ selectedCount: 2 })
    await chooseDelete(view)
    expect(props.onOpenDeleteSelected).not.toHaveBeenCalled()
    await drainDismiss()
    expect(props.onOpenDeleteSelected).toHaveBeenCalledTimes(1)
    await drainDismiss()
    expect(props.onOpenDeleteSelected).toHaveBeenCalledTimes(1)
  })

  it.each(['selection replacement', 'owner ABA', 'busy', 'zero selection'] as const)('drops a pending delete after %s', async mutation => {
    let currentSession = true
    const { view, props } = await renderBar({ selectedCount: 2, menuScope: { isCurrent: () => currentSession } })
    await chooseDelete(view)
    expect(props.onOpenDeleteSelected).not.toHaveBeenCalled()
    if (mutation === 'owner ABA') {
      // The captured session can become invalid before the next React render.
      currentSession = false
    } else {
      const updates = mutation === 'busy' ? { isBulkWorking: true } : mutation === 'zero selection' ? { selectedCount: 0 } : { menuScope: { isCurrent: () => true } }
      await view.rerender(<PointsListBulkMapBar {...props} {...updates} />)
    }
    await drainDismiss()
    expect(props.onOpenDeleteSelected).not.toHaveBeenCalled()
    expect(props.onClearSelection).not.toHaveBeenCalled()
    if (mutation === 'zero selection') {
      await view.rerender(<PointsListBulkMapBar {...props} />)
      expect(view.queryByTestId('bulk-map-menu-delete')).toBeNull()
    }
  })

  it('retires the old open menu when a different same-count selection renders, before any action is chosen', async () => {
    const { view, props } = await renderBar({ selectedCount: 2 })
    await fireEvent.press(view.getByTestId('bulk-map-more'))
    expect(view.getByTestId('bulk-map-menu-delete')).toBeTruthy()
    await view.rerender(<PointsListBulkMapBar {...props} menuScope={{ isCurrent: () => true }} />)
    expect(view.queryByTestId('bulk-map-menu-delete')).toBeNull()
    expect(props.onOpenDeleteSelected).not.toHaveBeenCalled()
  })
})

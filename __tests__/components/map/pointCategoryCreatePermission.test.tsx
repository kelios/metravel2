// #4237: глобальную категорию точки создаёт только персонал (#4232, IsAdminUser).
// Остальным оба редактора точки не показывают «добавить категорию», а отказ
// сервера 403 объясняется пользователю, а не выводится сырым «Forbidden».

import React from 'react'
import { render as renderDom } from '@testing-library/react'
import { render as renderNative } from '@testing-library/react-native'

import MarkersListComponent from '@/components/map/MarkersListComponent'
import PointEditorSheet from '@/components/travel/stepRoute/PointEditorSheet'
import { useAuthStore } from '@/stores/authStore'
import { INITIAL_AUTH_STATE } from '@/stores/authState'
import { canCreatePointCategory } from '@/hooks/usePointCategoryCreateAllowed'
import { createPointCategory } from '@/api/misc'
import { ApiError } from '@/api/clientErrors'
import type { MarkerData } from '@/types/types'

const mockMultiSelectProps: Array<Record<string, unknown>> = []
jest.mock('@/components/forms/MultiSelectField', () => {
  const ReactLib = require('react')
  return (props: Record<string, unknown>) => {
    mockMultiSelectProps.push(props)
    return ReactLib.createElement(ReactLib.Fragment, null)
  }
})
jest.mock('@/components/travel/PhotoUploadWithPreview', () => () => null)
jest.mock('@/components/ui/ToastHost', () => () => null)
jest.mock('@/utils/pointCategoryDictionaryQuery', () => ({ requestPointCategoryDictionaryRefresh: jest.fn() }))

const mockRequest = jest.fn()
jest.mock('@/api/client', () => {
  const { ApiError: RealApiError } = jest.requireActual('@/api/clientErrors')
  return { apiClient: { request: (...args: unknown[]) => mockRequest(...args) }, ApiError: RealApiError }
})
jest.mock('@/utils/secureStorage', () => ({
  getSecureItem: jest.fn().mockResolvedValue('native-token'),
}))

const originalFlag = process.env.EXPO_PUBLIC_POINT_CATEGORY_CREATE
const marker: MarkerData = { id: 7, lat: 53.9, lng: 27.5, country: null, address: 'Минск', categories: [1], image: null }
const categories = [{ id: 1, name: 'Кафе' }]

const lastAllowCreate = () => mockMultiSelectProps[mockMultiSelectProps.length - 1]?.allowCreate

const renderPointEditorSheet = () =>
  renderNative(
    <PointEditorSheet
      visible
      marker={marker}
      index={0}
      categoryTravelAddress={categories}
      onSave={jest.fn()}
      onRemove={jest.fn()}
      onClose={jest.fn()}
    />,
  )

const renderMapEditModal = () =>
  renderDom(
    <MarkersListComponent
      markers={[marker]}
      categoryTravelAddress={categories}
      handleMarkerChange={jest.fn()}
      handleImageUpload={jest.fn()}
      handleMarkerRemove={jest.fn()}
      editingIndex={0}
      setEditingIndex={jest.fn()}
    />,
  )

describe('создание категории точки — только персонал', () => {
  beforeEach(() => {
    mockMultiSelectProps.length = 0
    mockRequest.mockReset()
    delete process.env.EXPO_PUBLIC_POINT_CATEGORY_CREATE
    useAuthStore.setState({ ...INITIAL_AUTH_STATE, isAuthenticated: true, authReady: true, userId: '5' })
  })

  afterAll(() => {
    if (originalFlag === undefined) delete process.env.EXPO_PUBLIC_POINT_CATEGORY_CREATE
    else process.env.EXPO_PUBLIC_POINT_CATEGORY_CREATE = originalFlag
  })

  it('правило: флаг включён и пользователь — персонал', () => {
    expect(canCreatePointCategory(true)).toBe(true)
    expect(canCreatePointCategory(false)).toBe(false)
    expect(canCreatePointCategory(undefined)).toBe(false)
    process.env.EXPO_PUBLIC_POINT_CATEGORY_CREATE = 'false'
    expect(canCreatePointCategory(true)).toBe(false)
  })

  it.each([
    ['мастер маршрута (PointEditorSheet)', renderPointEditorSheet],
    ['карта (EditMarkerModal)', renderMapEditModal],
  ])('%s: автор не видит «добавить категорию», персонал видит', async (_name, renderEditor) => {
    await renderEditor()
    expect(lastAllowCreate()).toBe(false)

    mockMultiSelectProps.length = 0
    useAuthStore.setState({ isSuperuser: true })
    await renderEditor()
    expect(lastAllowCreate()).toBe(true)
  })

  it('403 сервера — понятная причина и путь «выбрать из списка», не «Forbidden»', async () => {
    mockRequest.mockRejectedValueOnce(new ApiError(403, 'Forbidden', { detail: 'You do not have permission to perform this action.' }))

    await expect(createPointCategory('Смотровые площадки')).rejects.toThrow(
      'Новые категории добавляет администратор. Выберите категорию из списка.',
    )
  })

  it('другие ошибки не подменяются', async () => {
    const failure = new ApiError(500, 'Server error')
    mockRequest.mockRejectedValueOnce(failure)

    await expect(createPointCategory('Смотровые площадки')).rejects.toBe(failure)
  })
})

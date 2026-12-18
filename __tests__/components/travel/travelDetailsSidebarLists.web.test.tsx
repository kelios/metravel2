import React, { Suspense } from 'react'
import { Text } from 'react-native'
import { render, screen, waitFor } from '@testing-library/react-native'

/**
 * #4309: код стрелок по похожим маршрутам едет в чанке «Рядом». Граница отдаёт
 * компонент синхронно, как только этот чанк загружен: стрелки строятся из ответа
 * «Рядом» и встают в тот же коммит, что и данные, без отложенной обёртки.
 */
const mockNearLoads = jest.fn()

jest.mock('@/components/travel/NearTravelList', () => {
  mockNearLoads()
  const react = require('react')
  const rn = require('react-native')
  return {
    __esModule: true,
    default: () => react.createElement(rn.Text, { testID: 'near-list' }, 'near'),
    RelatedNavigationArrows: () => react.createElement(rn.Text, { testID: 'arrows' }, 'arrows'),
  }
})
jest.mock('@/components/travel/PopularTravelList', () => ({ __esModule: true, default: () => null }))

describe('travelDetailsSidebarLists.web: компонент стрелок приходит с чанком «Рядом»', () => {
  it('до загрузки «Рядом» компонента нет, после — он отдаётся синхронно и без второго запроса', async () => {
    const lists = require('@/components/travel/details/sections/travelDetailsSidebarLists.web')
    expect(lists.getNavigationArrowsComponent()).toBeNull()
    expect(mockNearLoads).not.toHaveBeenCalled()

    await render(
      <Suspense fallback={<Text>loading</Text>}>
        <lists.NearTravelListComponent />
      </Suspense>,
    )
    await waitFor(() => expect(screen.getByTestId('near-list')).toBeTruthy())

    const Arrows = lists.getNavigationArrowsComponent()
    expect(Arrows).not.toBeNull()
    expect(mockNearLoads).toHaveBeenCalledTimes(1)

    // Это сам компонент из чанка «Рядом», а не отложенная обёртка: секция
    // рисует его без Suspense, загрузчик второй раз не вызывается.
    expect(Arrows).toBe(require('@/components/travel/NearTravelList').RelatedNavigationArrows)
    expect(mockNearLoads).toHaveBeenCalledTimes(1)
  })
})

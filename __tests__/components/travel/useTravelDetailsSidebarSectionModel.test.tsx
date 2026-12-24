import { renderHook } from '@testing-library/react-native'

import { useTravelDetailsSidebarSectionModel } from '@/components/travel/details/hooks/useTravelDetailsSidebarSectionModel'
import type { Travel } from '@/types/types'

let mockShouldLoad = false
let mockInFlight = 0
jest.mock('@/hooks/useProgressiveLoading', () => ({
  useProgressiveLoad: () => ({ shouldLoad: mockShouldLoad, setElementRef: jest.fn() }),
}))
jest.mock('@tanstack/react-query', () => ({ useIsFetching: () => mockInFlight }))

// #4304: секция объявляла себя готовой до отправки запросов, резерв высоты снимался,
// и «Похожие» через секунду сдвигали комментарии на 1387 px.
describe('useTravelDetailsSidebarSectionModel: готовность списков', () => {
  const listsFetching = async (id: number) => {
    const { result } = await renderHook(() =>
      useTravelDetailsSidebarSectionModel({ canRenderHeavy: true, travel: { id } as Travel }))
    return result.current.listsFetching
  }

  beforeEach(() => {
    mockShouldLoad = false
    mockInFlight = 0
  })

  it('ждёт, пока запросы ещё не отправлены', async () => {
    expect(await listsFetching(470)).toBe(true)
  })

  it('ждёт ответа после отправки и отпускает, когда запросов нет', async () => {
    mockShouldLoad = true
    mockInFlight = 1
    expect(await listsFetching(470)).toBe(true)
    mockInFlight = 0
    expect(await listsFetching(470)).toBe(false)
  })

  it('не ждёт запроса, которого без номера статьи не будет', async () => {
    expect(await listsFetching(0)).toBe(false)
  })
})

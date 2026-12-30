import { renderHook } from '@testing-library/react-native'

import { useRowArrivalTypes } from '@/components/listTravel/useRowArrivalTypes'

it('separates the rows of every arrived portion and keeps earlier types stable', async () => {
  const { result, rerender } = await renderHook((rows: number) => useRowArrivalTypes(rows), { initialProps: 0 })
  const types = (...rows: number[]) => rows.map(index => result.current(null, index))
  await rerender(7)
  const [first] = types(0)
  expect(types(0, 6)).toEqual([first, first])
  await rerender(14)
  expect(types(0, 6)).toEqual([first, first])
  expect(types(7)[0]).not.toBe(first)
  expect(types(7)).toEqual(types(13))
  await rerender(20)
  expect(new Set(types(0, 7, 14)).size).toBe(3)
  // Новая выдача короче прежней: счёт порций начинается заново.
  await rerender(5)
  await rerender(9)
  expect(types(4)[0]).not.toBe(types(5)[0])
})

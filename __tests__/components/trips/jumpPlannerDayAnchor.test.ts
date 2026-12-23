import { jumpPlannerDayAnchor } from '@/components/trips/planning/scrollPlannerNodeIntoView'

test('#4648 day header scrolls and focuses exact web node; native inner list measures exact anchor', () => {
  const target = { scrollIntoView: jest.fn(), focus: jest.fn() }
  jumpPlannerDayAnchor(target, { kind: 'web' })
  expect(target.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
  expect(target.focus).toHaveBeenCalledWith({ preventScroll: true })
  const page = jest.fn()
  jumpPlannerDayAnchor(target, { kind: 'page', scroll: page })
  expect(page).toHaveBeenCalledWith(target)
  let callback: (x: number, y: number) => void = () => undefined
  const measured = { measureLayout: jest.fn((_inner, success) => { callback = success }) }
  const inner = {}; const scroll = jest.fn(); let current = true
  jumpPlannerDayAnchor(measured, { kind: 'list', inner, scroll, current: () => current })
  expect(measured.measureLayout).toHaveBeenCalledWith(inner, expect.any(Function), expect.any(Function))
  callback(0, 1632)
  expect(scroll).toHaveBeenCalledWith(1632)
  current = false; callback(0, 2)
  expect(scroll).toHaveBeenCalledTimes(1)
})


test('#4648 outer page reversed native measurements, stale child and unmount cannot jump', () => {
  const { createPlannerPageScrollController } = require('@/components/trips/planning/PlannerPageScrollView') as typeof import('@/components/trips/planning/PlannerPageScrollView')
  type ViewInstance = import('react-native').ViewInstance
  type ScrollViewInstance = import('react-native').ScrollViewInstance
  const scrollTo = jest.fn()
  let scroll = { scrollTo } as unknown as ScrollViewInstance
  const inner = {} as ViewInstance
  const callbacks: Array<(x: number, y: number) => void> = []
  const node = { measureLayout: (_inner: unknown, success: (x: number, y: number) => void) => callbacks.push(success) } as unknown as ViewInstance
  const controller = createPlannerPageScrollController(() => scroll, () => inner)
  controller.scrollToNode(node)
  controller.scrollToNode(node)
  callbacks[1](0, 1700); callbacks[0](0, 100)
  expect(scrollTo.mock.calls).toEqual([[{ y: 1700, animated: true }]])
  let live = true
  controller.scrollToNode(node, () => live)
  live = false; callbacks[2](0, 1200)
  controller.scrollToNode(node)
  controller.cancel(); callbacks[3](0, 1900)
  controller.scrollToNode(node)
  const replacement = jest.fn(); scroll = { scrollTo: replacement } as unknown as ScrollViewInstance
  callbacks[4](0, 42)
  expect(scrollTo).toHaveBeenCalledTimes(1)
  expect(replacement).not.toHaveBeenCalled()
})

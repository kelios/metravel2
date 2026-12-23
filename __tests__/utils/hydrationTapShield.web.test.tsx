import type React from 'react'
import { createHydrationTapShield, getHydrationTapShieldScript } from '@/utils/hydrationTapShield'

/**
 * #3467: на настоящем react-dom — раннее нажатие не гидратирует страницу внутри
 * события, а действие выполняется ровно один раз.
 */
let React_: typeof import('react')
let hydrateRoot: typeof import('react-dom/client').hydrateRoot
let renderToString: typeof import('react-dom/server').renderToString

let container: HTMLDivElement
let frames: FrameRequestCallback[]
let cleanups: Array<() => void>
let clock: number
/** События, которые щит считает нажатием человека; его собственный повтор сюда не входит. */
let userEvents: WeakSet<Event>
const never = new Promise<void>(() => {})

beforeAll(() => {
  jest.resetModules()
  React_ = require('react')
  ;({ renderToString } = require('react-dom/server.node'))
  ;({ hydrateRoot } = require('react-dom/client'))
})

beforeEach(() => {
  jest.useFakeTimers()
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = false
  frames = []
  clock = 0
  userEvents = new WeakSet()
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb))
  jest.spyOn(window.performance, 'now').mockImplementation(() => clock)
  cleanups = []
  freshContainer()
})

afterEach(() => {
  for (const cleanup of cleanups) cleanup()
  jest.useRealTimers()
  jest.restoreAllMocks()
})

function freshContainer() {
  const node = document.createElement('div')
  document.body.appendChild(node)
  container = node
  cleanups.push(() => node.remove())
}

const shield = () =>
  createHydrationTapShield(window, container, 1000, (event) => userEvents.has(event))

function fire(target: Element, type: string, init: Record<string, unknown> = {}) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, detail: 1, button: 0, ...init })
  if (type.startsWith('pointer')) {
    Object.defineProperties(event, { pointerType: { value: 'mouse' }, isPrimary: { value: true } })
  }
  userEvents.add(event)
  target.dispatchEvent(event)
  return event
}

function tap(target: Element, init?: Record<string, unknown>) {
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) fire(target, type, init)
  return fire(target, 'click', init)
}

function paint(ms = 16) {
  clock += ms
  for (const cb of frames.splice(0)) cb(clock)
  // Ровно одна макрозадача: таймеры самого React остаются в очереди.
  jest.advanceTimersByTime(0)
}

const hydrated = (node: Element) => Object.keys(node).some((key) => key.startsWith('__reactFiber$'))
const q = (id: string) => container.querySelector(`#${id}`)!

function mount(onAction: () => void, options: { suspend?: () => boolean; body?: React.ReactNode } = {}) {
  let client = false
  const h = React_.createElement
  const Inner = () => {
    if (client && options.suspend?.()) throw never
    return h('div', null, options.body, h('button', { id: 'action', onClick: onAction }, 'go'))
  }
  const App = () => h('main', null, h(React_.Suspense, { fallback: null }, h(Inner)))
  container.innerHTML = renderToString(h(App))
  client = true
  return () => {
    const root = hydrateRoot(container, h(App))
    const page = container
    cleanups.unshift(() => {
      // Корень, который ещё не гидратирован, React размонтирует с ошибкой: сперва догидратировать.
      page.querySelector('button')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      root.unmount()
    })
  }
}

it('без щита нажатие гидратирует страницу внутри pointerdown (контроль)', () => {
  mount(jest.fn())()
  fire(q('action'), 'pointerdown')
  expect(hydrated(q('action'))).toBe(true)
})

it('со щитом страница внутри жеста не гидратируется, действие выполняется один раз после кадра', () => {
  const onAction = jest.fn()
  const hydrate = mount(onAction)
  shield()
  hydrate()
  const click = tap(q('action'))
  expect(hydrated(q('action'))).toBe(false)
  expect(click.defaultPrevented).toBe(true)
  for (const cb of frames.splice(0)) cb(0)
  expect(onAction).not.toHaveBeenCalled()
  jest.advanceTimersByTime(0)
  expect(onAction).toHaveBeenCalledTimes(1)
  paint()
  paint()
  expect(onAction).toHaveBeenCalledTimes(1)
})

it('повтор касания начинается с touchstart: галерея открывает фото по touchend', () => {
  const seen: string[] = []
  const hydrate = mount(jest.fn())
  shield()
  hydrate()
  class FakeTouch { constructor(init: object) { Object.assign(this, init) } }
  class FakeTouchEvent extends Event {
    constructor(type: string, init: any) { super(type, init); Object.assign(this, { touches: init.touches, changedTouches: init.changedTouches }) }
  }
  Object.assign(window, { Touch: FakeTouch, TouchEvent: FakeTouchEvent })
  try {
    for (const type of ['touchstart', 'touchend', 'mousedown', 'click']) {
      container.addEventListener(type, (event) => seen.push(`${event.type}:${(event as TouchEvent).touches?.length ?? '-'}`))
    }
    const down = new MouseEvent('pointerdown', { bubbles: true })
    Object.defineProperties(down, { pointerType: { value: 'touch' }, isPrimary: { value: true } })
    userEvents.add(down)
    q('action').dispatchEvent(down)
    fire(q('action'), 'click')
    expect(seen).toEqual([])
    paint()
    expect(seen).toEqual(['touchstart:1', 'touchend:0', 'click:-'])
  } finally {
    delete (window as any).Touch
    delete (window as any).TouchEvent
  }
})

it('браузер без конструктора Touch: повтор идёт событиями мыши, нажатие не теряется', () => {
  const onAction = jest.fn()
  const seen: string[] = []
  const hydrate = mount(onAction)
  shield()
  hydrate()
  for (const type of ['touchstart', 'mousedown', 'mouseup']) container.addEventListener(type, () => seen.push(type))
  Object.assign(window, { Touch: class { constructor() { throw new TypeError('Illegal constructor') } } })
  try {
    const down = new MouseEvent('pointerdown', { bubbles: true })
    Object.defineProperties(down, { pointerType: { value: 'touch' }, isPrimary: { value: true } })
    userEvents.add(down)
    q('action').dispatchEvent(down)
    fire(q('action'), 'click')
    paint()
    expect(seen).toEqual(['mousedown', 'mouseup'])
    expect(onAction).toHaveBeenCalledTimes(1)
  } finally {
    delete (window as any).Touch
  }
})

it('прокрутка до гидратации не гидратирует страницу и ничего не нажимает', () => {
  const onAction = jest.fn()
  const hydrate = mount(onAction)
  shield()
  hydrate()
  for (const type of ['pointerdown', 'pointercancel', 'touchmove', 'touchend']) fire(q('action'), type)
  paint()
  expect(hydrated(q('action'))).toBe(false)
  expect(onAction).not.toHaveBeenCalled()
})

it('после гидратации события идут в React напрямую', () => {
  const onAction = jest.fn()
  const hydrate = mount(onAction)
  shield()
  hydrate()
  jest.runAllTimers()
  // Корень закоммичен, граница — нет: первый жест держим, следующий уже нет.
  tap(q('action'))
  paint()
  expect(onAction).toHaveBeenCalledTimes(1)
  const click = tap(q('action'))
  expect(click.defaultPrevented).toBe(false)
  expect(onAction).toHaveBeenCalledTimes(2)
  expect(frames).toHaveLength(0)
})

it('пока чанк границы не загружен, повтор ждёт; действие всё равно одно', () => {
  const onAction = jest.fn()
  let suspended = true
  const hydrate = mount(onAction, { suspend: () => suspended })
  shield()
  hydrate()
  tap(q('action'))
  paint()
  paint()
  expect(onAction).not.toHaveBeenCalled()
  suspended = false
  paint()
  expect(onAction).toHaveBeenCalledTimes(1)
})

it('ожидание ограничено секундой: дальше нажатие уходит браузеру', () => {
  const clicks: Event[] = []
  const hydrate = mount(jest.fn(), { suspend: () => true })
  shield()
  hydrate()
  tap(q('action'))
  container.addEventListener('click', (event) => clicks.push(event), true)
  paint(500)
  expect(clicks).toHaveLength(0)
  paint(600)
  paint()
  expect(clicks).toHaveLength(1)
  expect(frames).toHaveLength(0)
})

it('из нескольких нажатий до гидратации выполняется одно', () => {
  const onAction = jest.fn()
  const hydrate = mount(onAction)
  shield()
  hydrate()
  tap(q('action'))
  tap(q('action'))
  paint()
  expect(onAction).toHaveBeenCalledTimes(1)
})

it('отменённый touchend гасит click, как в браузере', () => {
  const onAction = jest.fn()
  const hydrate = mount(onAction)
  shield()
  hydrate()
  class FakeTouchEvent extends Event {
    constructor(type: string, init: any) { super(type, init); Object.assign(this, { touches: init.touches, changedTouches: init.changedTouches }) }
  }
  Object.assign(window, { Touch: class {}, TouchEvent: FakeTouchEvent })
  try {
    container.addEventListener('touchend', (event) => event.preventDefault())
    const down = new MouseEvent('pointerdown', { bubbles: true })
    Object.defineProperties(down, { pointerType: { value: 'touch' }, isPrimary: { value: true } })
    userEvents.add(down)
    q('action').dispatchEvent(down)
    fire(q('action'), 'click')
    paint()
    expect(hydrated(q('action'))).toBe(true)
    expect(onAction).not.toHaveBeenCalled()
  } finally {
    delete (window as any).Touch
    delete (window as any).TouchEvent
  }
})

it('экран почистил query до повтора: нажатие не теряется', () => {
  const onAction = jest.fn()
  const hydrate = mount(onAction)
  shield()
  hydrate()
  const before = window.location.href
  window.history.replaceState(null, '', '?stale=1')
  tap(q('action'))
  window.history.replaceState(null, '', before)
  paint()
  expect(onAction).toHaveBeenCalledTimes(1)
})

it('смена пути до повтора отменяет его', () => {
  const onAction = jest.fn()
  const hydrate = mount(onAction)
  shield()
  hydrate()
  tap(q('action'))
  const before = window.location.href
  window.history.replaceState(null, '', '/other')
  try {
    paint()
    expect(onAction).not.toHaveBeenCalled()
  } finally {
    window.history.replaceState(null, '', before)
  }
})

describe('что щит не трогает', () => {
  const setup = () => {
    freshContainer()
    const h = React_.createElement
    const hydrate = mount(jest.fn(), {
      body: h('div', null,
        h('input', { id: 'input' }),
        h('a', { id: 'inside', href: '/map' }, 'map'),
        h('a', { id: 'blank', href: '/map', target: '_blank' }, 'map'),
        h('a', { id: 'mail', href: 'mailto:a@example.com' }, 'mail'),
        h('a', { id: 'other', href: 'https://example.com/' }, 'other')),
    })
    shield()
    hydrate()
  }
  /** Доходит ли событие до слушателей React (они стоят на том же корне, но позже щита). */
  const reaches = (run: () => void, type: string) => {
    const spy = jest.fn()
    container.addEventListener(type, spy, true)
    run()
    container.removeEventListener(type, spy, true)
    return spy.mock.calls.length > 0
  }

  it('поле ввода, правую кнопку и нажатие с модификатором', () => {
    setup()
    expect(reaches(() => fire(q('input'), 'pointerdown'), 'pointerdown')).toBe(true)
    setup()
    expect(reaches(() => fire(q('action'), 'pointerdown', { button: 2 }), 'pointerdown')).toBe(true)
    setup()
    expect(reaches(() => fire(q('inside'), 'pointerdown', { ctrlKey: true }), 'pointerdown')).toBe(true)
  })

  it('click клавиатуры и скринридера', () => {
    setup()
    expect(reaches(() => fire(q('action'), 'click', { detail: 0 }), 'click')).toBe(true)
    setup()
    fire(q('action'), 'pointerdown')
    expect(reaches(() => fire(q('action'), 'click', { detail: 0 }), 'click')).toBe(true)
  })

  it.each(['blank', 'mail', 'other'])('ссылку %s открывает браузер: без отмены и без повтора', (id) => {
    setup()
    expect(tap(q(id)).defaultPrevented).toBe(false)
    expect(frames).toHaveLength(0)
  })

  it('внутреннюю ссылку повторяет', () => {
    setup()
    expect(tap(q('inside')).defaultPrevented).toBe(true)
    expect(frames).toHaveLength(1)
  })
})

it('незнакомая структура React — события проходят как без щита', () => {
  container.innerHTML = '<button id="action">go</button>'
  ;(container as any).__reactContainer$test = { get child() { throw new Error('changed') } }
  shield()
  expect(tap(q('action')).defaultPrevented).toBe(false)
})

it('нажатие до hydrateRoot: click, пришедший уже в React, не теряется', () => {
  const onAction = jest.fn()
  const hydrate = mount(onAction)
  shield()
  fire(q('action'), 'pointerdown')
  hydrate()
  fire(q('action'), 'click')
  expect(hydrated(q('action'))).toBe(false)
  paint()
  expect(onAction).toHaveBeenCalledTimes(1)
})

it('встраиваемый скрипт самодостаточен', () => {
  container.id = 'root'
  expect(() => new Function(getHydrationTapShieldScript())()).not.toThrow()
  expect(getHydrationTapShieldScript()).not.toContain('</script')
})

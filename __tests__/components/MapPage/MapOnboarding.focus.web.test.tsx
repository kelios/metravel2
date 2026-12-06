import { fireEvent, waitFor, within } from '@testing-library/dom'
import '@testing-library/jest-dom'

let act: typeof import('react').act
let createRoot: typeof import('react-dom/client').createRoot
let MapOnboarding: typeof import('@/components/MapPage/MapOnboarding').MapOnboarding
let restartMapOnboarding: typeof import('@/components/MapPage/MapOnboarding').restartMapOnboarding

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ act } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ MapOnboarding, restartMapOnboarding } = require('@/components/MapPage/MapOnboarding'))
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    primary: '#6f9488',
    primaryLight: '#eef5f2',
    surface: '#ffffff',
    text: '#222222',
    textMuted: '#666666',
    border: '#d9d9d9',
    boxShadows: { heavy: 'none' },
    shadows: { heavy: {} },
  }),
}))

jest.mock('@expo/vector-icons/Feather', () => () => null)

let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

const render = (tree: React.ReactNode) => act(async () => root.render(tree))
const click = (node: Element) => act(async () => { fireEvent.click(node) })
const keyDown = (node: Element, key: string, shiftKey = false) => act(async () => {
  fireEvent.keyDown(node, { key, shiftKey })
})

async function renderTour() {
  await render(
    <>
      <button onClick={(event) => restartMapOnboarding(event.currentTarget)}>Map help</button>
      <a href="/about">About</a>
      <MapOnboarding layout="desktop" mobileWebCoachmark={false} />
    </>,
  )

  const trigger = within(host).getByRole('button', { name: 'Map help' })
  await click(trigger)
  return trigger
}

it('opens a named modal, wraps Tab, advances the step and restores its trigger on Escape', async () => {
  const trigger = await renderTour()
  const screen = within(host)
  const dialog = screen.getByRole('dialog', { name: 'Карта путешествий' })
  const controls = within(dialog)
  const close = controls.getByRole('button', { name: 'Закрыть подсказку' })
  const skip = controls.getByRole('button', { name: 'Пропустить' })
  const next = controls.getByRole('button', { name: 'Далее' })

  expect(dialog).toHaveAttribute('aria-modal', 'true')
  expect(dialog).toHaveAccessibleDescription()
  expect(close).toHaveFocus()
  await keyDown(close, 'Tab')
  expect(skip).toHaveFocus()
  await keyDown(skip, 'Tab')
  expect(next).toHaveFocus()
  await keyDown(next, 'Tab')
  expect(close).toHaveFocus()
  await keyDown(close, 'Tab', true)
  expect(next).toHaveFocus()

  await click(next)
  expect(dialog).toHaveAccessibleName('Настройте фильтры')
  await keyDown(next, 'Escape')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await waitFor(() => expect(trigger).toHaveFocus())
})

it('keeps focus restoration through a deferred launch and through skip, close and completion', async () => {
  const layersAndTour = (showTour: boolean) => (
    <>
      <button>Layer settings</button>
      {showTour && <MapOnboarding layout="phone" mobileWebCoachmark={false} />}
    </>
  )

  await render(layersAndTour(false))
  const screen = within(host)
  const toolbar = screen.getByRole('button', { name: 'Layer settings' })
  await act(async () => restartMapOnboarding(toolbar))
  await render(layersAndTour(true))
  await click(screen.getByRole('button', { name: 'Пропустить' }))
  await waitFor(() => expect(toolbar).toHaveFocus())

  await act(async () => restartMapOnboarding(toolbar))
  await click(screen.getByRole('button', { name: 'Закрыть подсказку' }))
  await waitFor(() => expect(toolbar).toHaveFocus())

  await act(async () => restartMapOnboarding(toolbar))
  for (let step = 0; step < 3; step++) {
    await click(screen.getByRole('button', { name: 'Далее' }))
  }
  await click(screen.getByRole('button', { name: 'Готово' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await waitFor(() => expect(toolbar).toHaveFocus())
})

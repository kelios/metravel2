import { fireEvent, within } from '@testing-library/dom'
import '@testing-library/jest-dom'

let act: typeof import('react').act
let createRoot: typeof import('react-dom/client').createRoot
let ViewModeBar: typeof import('@/components/travel/PointListChrome').PointListViewModeBar
let useState: typeof import('react').useState
let ExpandedContent: typeof import('@/components/travel/PointListChrome').PointListExpandedContent

jest.mock('@expo/vector-icons/Feather', () => () => null)
jest.mock('@/components/travel/PointListRow', () => ({
  __esModule: true,
  default: ({ point }: { point: { address: string } }) => <div><button>{point.address}</button></div>,
}))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ act, useState } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ PointListExpandedContent: ExpandedContent, PointListViewModeBar: ViewModeBar } = require('@/components/travel/PointListChrome'))
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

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

async function renderPoints(count: number, mode: 'grid' | 'list') {
  const points = Array.from({ length: count }, (_, index) => ({
    id: String(index),
    address: `Point ${index + 1}`,
    coord: '52.1,23.7',
  }))
  const noop = () => {}
  await act(async () => root.render(
    <>
      <button>Outside the list</button>
      <ExpandedContent
        addingPointId={null}
        colors={{ primary: '#638d79', primaryDark: '#456958', textMuted: '#555555' }}
        getCategoryLabel={() => ''}
        getImageUrl={() => undefined}
        handleAddPoint={noop}
        isWebGrid={mode === 'grid'}
        keyExtractor={(item) => item.id}
        numColumns={2}
        onCopy={noop}
        onOpenMap={noop}
        onShare={noop}
        renderItem={({ item }) => (
          <article tabIndex={0} aria-label={item.address}>
            <button>Copy {item.address}</button>
          </article>
        )}
        safePoints={points}
        shouldRenderNativeList={false}
        shouldRenderWebCardsMode={mode === 'grid'}
        shouldRenderWebListMode={mode === 'list'}
        styles={{}}
      />
    </>,
  ))
  return within(host)
}

it.each(['grid', 'list'] as const)('announces successive pages and recovers focus when the %s pager disappears', async (mode) => {
  const screen = await renderPoints(62, mode)
  const more = screen.getByTestId('travel-points-show-more')
  const status = screen.getByRole('status')
  expect(status).toBeEmptyDOMElement()
  more.focus()

  await act(async () => { fireEvent.click(more) })
  expect(more).toHaveFocus()
  expect(status).toHaveTextContent('Показано ещё 20 точек. Всего 40.')
  await act(async () => { fireEvent.click(more) })
  expect(more).toHaveFocus()
  expect(status).toHaveTextContent('Показано ещё 20 точек. Всего 60.')
  await act(async () => { fireEvent.click(more) })
  expect(screen.queryByTestId('travel-points-show-more')).not.toBeInTheDocument()
  expect(status).toHaveTextContent('Показаны ещё 2 точки. Всего 62.')
  expect(screen.getByRole(mode === 'grid' ? 'article' : 'button', { name: 'Point 61' })).toHaveFocus()
})

it('keeps focus elsewhere if the dismissed pager did not own it', async () => {
  const screen = await renderPoints(38, 'grid')
  const outside = screen.getByRole('button', { name: 'Outside the list' })
  outside.focus()
  await act(async () => { fireEvent.click(screen.getByTestId('travel-points-show-more')) })
  expect(outside).toHaveFocus()
  expect(screen.getByRole('status')).toHaveTextContent('Показано ещё 18 точек. Всего 38.')
})

it('announces exactly one pressed view and retains focus when switching cards and list (#4081)', async () => {
  function Harness() {
    const [mode, setMode] = useState<'cards' | 'list'>('cards')
    return <ViewModeBar colors={{ primary: '#638d79', primaryDark: '#456958', textMuted: '#555' }} onSelect={setMode} styles={{}} viewMode={mode} />
  }

  await act(async () => root.render(<Harness />))
  const screen = within(host)
  const cards = screen.getByRole('button', { name: 'Карточки', pressed: true })
  const list = screen.getByRole('button', { name: 'Список', pressed: false })
  list.focus()
  await act(async () => { fireEvent.click(list) })
  expect(list).toHaveFocus()
  expect(list).toHaveAttribute('aria-pressed', 'true')
  expect(cards).toHaveAttribute('aria-pressed', 'false')
  cards.focus()
  await act(async () => { fireEvent.click(cards) })
  expect(cards).toHaveFocus()
  expect(cards).toHaveAttribute('aria-pressed', 'true')
  expect(list).toHaveAttribute('aria-pressed', 'false')
})

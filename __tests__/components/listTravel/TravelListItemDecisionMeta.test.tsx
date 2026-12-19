import { render } from '@testing-library/react-native'

import TravelListItemDecisionMeta from '@/components/listTravel/TravelListItemDecisionMeta'
import { CardDistanceOriginNamedContext } from '@/components/listTravel/cardDistanceOriginNamedContext'
import type { TravelCardDecisionMeta } from '@/components/listTravel/travelCardDecisionMeta'

const meta: TravelCardDecisionMeta = {
  duration: '1 день',
  distance: 'Краков — 120 км',
  distanceValue: '120 км',
  distanceBasis: null,
  months: null,
  line: '1 день · Краков — 120 км',
  match: null,
}
const styles = { decisionMeta: {}, matchedPointRow: {}, matchedPointName: {} } as any

const flatText = (node: any): string =>
  node == null || typeof node === 'boolean' ? '' :
  typeof node === 'string' || typeof node === 'number' ? String(node) :
  Array.isArray(node) ? node.map(flatText).join('') : flatText(node.props?.children)

// #3919, #3566: город отсчёта на карточке назван всегда, кроме /search, где его
// называет соседний ряд «Расстояния от».
describe('TravelListItemDecisionMeta', () => {
  it('keeps the named origin outside the catalog controls (article, profile)', async () => {
    const { getByTestId, queryByTestId } = await render(
      <TravelListItemDecisionMeta meta={meta} styles={styles} iconColor="#000" />,
    )
    expect(getByTestId('decision-meta').props.children).toBe('1 день · Краков — 120 км')
    expect(queryByTestId('decision-meta-distance')).toBeNull()
  })

  it('visibly explains the separate distance basis on a card with a match', async () => {
    const { getByTestId, getByText } = await render(
      <CardDistanceOriginNamedContext.Provider value>
        <TravelListItemDecisionMeta
          meta={{
            ...meta,
            distanceBasis: 'По прямой до первой сохранённой точки с координатами',
            distanceBasisShort: 'по прямой до 1-й точки на карте',
            match: { label: 'В маршруте: Морское Око', more: null },
          }}
          styles={styles}
          iconColor="#000"
        />
      </CardDistanceOriginNamedContext.Provider>,
    )
    const line = getByTestId('decision-meta')
    expect(line.props.numberOfLines).toBe(1)
    expect(line.props.accessibilityLabel).toContain('По прямой до первой сохранённой точки с координатами')
    expect(flatText(getByTestId('decision-meta-distance-basis').props.children)).toBe('120 км · по прямой до 1-й точки на карте')
    expect(getByText('В маршруте: Морское Око')).toBeTruthy()
  })

  it('shows only the distance next to «Расстояния от» on /search', async () => {
    const { getByTestId } = await render(
      <CardDistanceOriginNamedContext.Provider value>
        <TravelListItemDecisionMeta meta={meta} styles={styles} iconColor="#000" />
      </CardDistanceOriginNamedContext.Provider>,
    )
    const line = getByTestId('decision-meta')
    expect(line.props.accessibilityLabel).toBe('1 день · Краков — 120 км')
    expect(flatText(getByTestId('decision-meta-distance').props.children)).toContain('120 км')
    expect(flatText(line.props.children)).not.toContain('Краков')
  })
})

import { buildPreferredNavigationActions, createPreferredNavigator } from '@/components/places/preferredNavigator'
import { buildPlaceListCardActionModel } from '@/components/places/placeListCardActionModel'
import type { ActionChip } from '@/components/places/PlaceListCard.types'
import { buildOrganicMapsUrl } from '@/components/MapPage/Map/mapLinks'

it('only stores explicitly chosen provider, opens the next point callback, and keeps menu/clear', async () => {
  const values = new Map<string, string>()
  const storage = {
    getItem: jest.fn(async key => values.get(key) ?? null),
    setItem: jest.fn(async (key, value) => { values.set(key, value) }),
  }
  const store = createPreferredNavigator(storage)
  await store.hydrate()
  const open = jest.fn()
  const actions = (coord: string, name: string): ActionChip[] => [
    { key: 'organic', label: 'Organic Maps', icon: 'compass', onPress: () => open(buildOrganicMapsUrl(coord, name)) },
    { key: 'google', label: 'Google Maps', icon: 'map-pin', onPress: () => open('google') },
  ]
  const first = actions('53.9,27.5', 'First')
  const choice = buildPreferredNavigationActions(first, store.read(), next => { void store.set(next) })
  expect(choice.quickAction).toBeUndefined()
  first[0].onPress()
  expect(storage.setItem).not.toHaveBeenCalled()
  open.mockClear()
  choice.controls.find(action => action.key === 'prefer-organic')!.onPress()
  expect(open).not.toHaveBeenCalled()
  expect(store.read()).toBe('organic')
  const second = actions('50,16', 'Second')
  const next = buildPreferredNavigationActions(second, store.read(), selected => { void store.set(selected) })
  const model = buildPlaceListCardActionModel({
    actionBudget: true, isCompactActionCard: true, popupAligned: true, hasCoord: true,
    showTitleInContent: true, showActionRow: true, inlineActions: [next.quickAction!],
    mapActions: second, menuActions: next.controls, quickActions: [],
  })
  model.visibleInlineActions[0].onPress()
  expect(open).toHaveBeenCalledWith(buildOrganicMapsUrl('50,16', 'Second'))
  expect(model.overflowActions).toEqual(expect.arrayContaining(second))
  expect(model.overflowHasMapActions).toBe(true)
  model.overflowActions.find(action => action.key === 'clear-preferred-navigator')!.onPress()
  expect(store.read()).toBeNull()
  expect(buildPreferredNavigationActions(second, store.read(), jest.fn()).quickAction).toBeUndefined()
})

it('does not replace explicit choice with stale hydration or persist points', async () => {
  let resolve!: (value: string) => void
  const getItem = jest.fn(() => new Promise<string>(done => { resolve = done }))
  const setItem = jest.fn(async () => undefined)
  const store = createPreferredNavigator({ getItem, setItem })
  const pending = store.hydrate()
  await Promise.resolve()
  const written = store.set('organic')
  resolve('google')
  await pending
  await written
  expect(store.read()).toBe('organic')
  expect(setItem).toHaveBeenCalledWith(expect.any(String), 'organic')
})

import { createMapDraftStorage } from '@/utils/mapTripPlanDraftStorage'
import type { TripPlanDraftInput } from '@/utils/tripPlanDraft'

const draft: TripPlanDraftInput = { title: 'Map', description: '', days: 1, transport: 'foot',
  points: [{type:'map',title:'A',lat:50,lng:20},{type:'map',title:'B',lat:51,lng:21}] }
const scope = (owner: string | null, current = () => true) => ({owner,current})
function fixture() {
  const values = new Map<string,string>()
  let handoff: string | null = null
  let counter = 0
  const storage = {
    getItem: jest.fn(async key => values.get(key) ?? null),
    setItem: jest.fn(async (key,value) => { values.set(key,value) }),
    removeItem: jest.fn(async key => { values.delete(key) }),
  }
  const store = createMapDraftStorage(storage, {read:()=>handoff,write:value=>{handoff=value}}, () => 'draft0' + ++counter)
  return { store, storage, values }
}

it('isolates late A save, B draft and stale foreign link/clear', async () => {
  const {store,storage,values} = fixture()
  let owner = 'A'
  let release!: () => void
  let started!: () => void
  const entered = new Promise<void>(resolve => {started=resolve})
  storage.setItem.mockImplementationOnce((key,value) => new Promise(resolve => {
    started()
    release = () => {values.set(key,value);resolve()}
  }))
  const late = store.save(draft,scope('A',()=>owner==='A'))
  await entered
  owner='B'
  const second = store.save({...draft,title:'B draft'},scope('B',()=>owner==='B'))
  release()
  expect(await late).toBeNull()
  const b = (await second)!
  expect(await store.intake('draft01',scope('B'))).toEqual({status:'unavailable'})
  await store.clear('draft01',scope('B'))
  expect(await store.intake('draft01',scope('A'))).toMatchObject({status:'loaded',draft:{owner:'A'}})
  expect(await store.intake(b,scope('B'))).toMatchObject({status:'loaded',draft:{title:'B draft',owner:'B'}})
  expect(storage.removeItem).not.toHaveBeenCalled()
})

it('requires same-tab intentional guest sign-in and explicit single-owner claim before exposing coordinates', async () => {
  const {store} = fixture()
  const id = (await store.save(draft,scope(null)))!
  expect(await store.intake(id,scope('A'))).toEqual({status:'unavailable'})
  expect(await store.claim(id,scope('A'))).toEqual({status:'unavailable'})
  expect(store.arm(id,scope(null))).toBe(true)
  expect(await store.intake(id,scope('A'))).toEqual({status:'claim'})
  expect(await store.intake(id,scope('B'))).toEqual({status:'unavailable'})
  expect(await store.claim(id,scope('B'))).toEqual({status:'unavailable'})
  expect(await store.claim(id,scope('A'))).toMatchObject({status:'loaded',draft:{owner:'A',points:draft.points.map(p=>expect.objectContaining(p))}})
  expect(await store.intake(id,scope('B'))).toEqual({status:'unavailable'})
  expect(await store.intake(id,scope('A'))).toMatchObject({status:'loaded'})
})

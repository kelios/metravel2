import AsyncStorage from '@react-native-async-storage/async-storage'
import { createSearchHistoryStore } from '@/stores/searchHistoryStore'

const KEY = 'metravel_search_history'
function deferred<T>() {
  let resolve!: (value:T) => void
  const promise = new Promise<T>(res => {resolve=res})
  return {promise,resolve}
}
describe('guest local search history coordinator', () => {
  beforeEach(() => jest.clearAllMocks())
  it('deduplicates hydration and replays add/remove before disk read', async () => {
    const read = deferred<string|null>()
    jest.mocked(AsyncStorage.getItem).mockImplementationOnce(() => read.promise)
    const store = createSearchHistoryStore()
    const first = store.getState().load()
    expect(store.getState().load()).toBe(first)
    const add = store.getState().addQuery(' Łódź ')
    const remove = store.getState().removeQuery('Kraków')
    read.resolve(JSON.stringify(['Kraków','Gdańsk']))
    await Promise.all([first,add,remove])
    expect(AsyncStorage.getItem).toHaveBeenCalledTimes(1)
    expect(store.getState()).toMatchObject({history:['Łódź','Gdańsk'],_loaded:true,_hydration:'ready'})
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(KEY, JSON.stringify(['Łódź','Gdańsk']))
  })
  it('clear invalidates a delayed read without resurrecting disk or dropping a later add', async () => {
    const read = deferred<string|null>()
    jest.mocked(AsyncStorage.getItem).mockImplementationOnce(() => read.promise)
    const store = createSearchHistoryStore()
    const loading = store.getState().load()
    await Promise.resolve()
    await store.getState().clearHistory()
    await store.getState().addQuery('Nowy')
    read.resolve(JSON.stringify(['stale']))
    await loading
    expect(store.getState().history).toEqual(['Nowy'])
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(KEY, JSON.stringify(['Nowy']))
  })
  it('serializes in-flight writes, newest snapshot last, and reload equals disk', async () => {
    let disk = '[]'
    const first = deferred<void>()
    jest.mocked(AsyncStorage.getItem).mockImplementation(() => Promise.resolve(disk))
    jest.mocked(AsyncStorage.setItem).mockImplementationOnce(async (_,value) => {await first.promise;disk=value})
      .mockImplementation(async (_,value) => {disk=value})
    const store = createSearchHistoryStore()
    await store.getState().load()
    const add = store.getState().addQuery('A')
    await Promise.resolve()
    const remove = store.getState().removeQuery('A')
    const last = store.getState().addQuery('B')
    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1)
    first.resolve()
    await Promise.all([add,remove,last])
    expect(JSON.parse(disk)).toEqual(['B'])
    const reopened = createSearchHistoryStore()
    await reopened.getState().load()
    expect(reopened.getState().history).toEqual(['B'])
  })
  it('does not overwrite unknown disk after read error, retries pending on next load', async () => {
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce(JSON.stringify(['older']))
    const store = createSearchHistoryStore()
    await store.getState().addQuery('current')
    expect(store.getState()._hydration).toBe('error')
    expect(AsyncStorage.setItem).not.toHaveBeenCalled()
    await store.getState().load()
    expect(store.getState().history).toEqual(['current','older'])
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(KEY, JSON.stringify(['current','older']))
  })
})

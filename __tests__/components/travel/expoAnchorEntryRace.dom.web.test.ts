import fs from 'node:fs'
import path from 'node:path'

const adapterPath = require.resolve('expo-router/build/global-state/browserHistoryAdapter')
const historyPath = require.resolve('expo-router/build/global-state/browserHistory')

// Load the exact Expo implementation; when exercising a local isolated
// worktree, pass copies with the repo patch applied instead of modifying the
// canonical checkout's shared node_modules.
function loadModule<T>(filename: string, dependencies: Record<string, unknown> = {}): T {
  const file = process.env.METRAVEL_TEST_PATCHED_EXPO_HISTORY
    ? path.join(process.env.METRAVEL_TEST_PATCHED_EXPO_HISTORY, path.basename(filename))
    : filename
  const module = { exports: {} }
  new Function('module', 'exports', 'require', fs.readFileSync(file, 'utf8'))(
    module, module.exports, (name: string) => dependencies[name] ?? {},
  )
  return module.exports as T
}

const { createBrowserHistoryAdapter } = loadModule<typeof import('expo-router/build/global-state/browserHistoryAdapter')>(adapterPath)
const { restoreNavigationFromBrowser } = loadModule<typeof import('expo-router/build/global-state/browserHistory')>(historyPath, {
  './getPathForState': { getPathForState: (state: { href: string }) => state.href },
})
const page = '/travels/article'
const anchor = page + '#travel-answer-hill'

async function scenario(quickBack: boolean) {
  type BrowserHistory = import('expo-router/build/global-state/browserHistory.types').BrowserHistory
  type State = BrowserHistory['entries'][number]['state'] & { href: string }
  const state = { href: page } as State
  const source = { id: 'test:0', path: page, state }
  let tracked: BrowserHistory = { entries: [source], index: 0, idPrefix: 'test', entrySeq: 1 }
  let current = { state }
  const adapter = createBrowserHistoryAdapter()
  const originHistory = window.history.replaceState.bind(window.history)
  let result: ReturnType<typeof restoreNavigationFromBrowser<typeof current>> | undefined
  const unlisten = adapter.listen(change => {
    result = restoreNavigationFromBrowser(tracked, current, change,
      { browserHistoryIdPrefix: 'test' }, (previous, intent) => {
        if (intent.type === 'NAVIGATE_TO_HREF') {
          return { state: { ...previous.state, href: intent.payload.href } }
        }
        // The source is re-selected by the router's ordinary RESET intent.
        return { state: { ...state } }
      })
    tracked = result.history ?? tracked
    current = result.result
    result.events.forEach(adapter.apply)
  })
  try {
    originHistory(null, '', anchor)
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
    expect(result?.events).toHaveLength(1)
    if (quickBack) {
      // Select the source between reducer dispatch and consumption of the
      // queued replace, without relying on a slow/fast event-loop timer.
      originHistory({ id: source.id }, '', page)
      window.dispatchEvent(new PopStateEvent('popstate', { state: { id: source.id } }))
      await Promise.resolve()
      expect(location.pathname + location.hash).toBe(page)
      expect(window.history.state).toEqual({ id: source.id })
      // Forward still selects the native entry and registers it normally.
      originHistory(null, '', anchor)
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
    }
    await Promise.resolve()
    expect(location.pathname + location.hash).toBe(anchor)
    expect(window.history.state).toEqual({ id: quickBack ? 'test:2' : 'test:1' })
  } finally {
    unlisten()
    originHistory(null, '', '/')
  }
}

it('does not overwrite the source when Back beats Expo’s queued anchor registration', async () => scenario(true))
it('registers the hash entry when it is still current', async () => scenario(false))

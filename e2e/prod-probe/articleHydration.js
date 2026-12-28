'use strict'
// #3467. Только в testing после проверки operation gate, один гостевой документ.
// node e2e/prod-probe/articleHydration.js <sha> <more|search> <early|late>
// Стек нужен для диагностики, время INP меряется отдельно без этого перехвата.
const { openProdProbe, buildSource, formatProbeError, PROD_BASE_URL, isHydrationPageError } = require('./prodProbe')
const articlePath = '/travels/zabroshennye-usadby-i-zamki-belarusi-38-mest'
const dockId = target => target === 'more' ? 'footer-item-more' : 'footer-item-home'

// Передаётся в page.addInitScript, поэтому не замыкается на переменные Node.
function install() {
  const wrapped = new WeakSet()
  sessionStorage.setItem('recommendations_visible', 'false')
  const state = window.__probe = { commits: 0, wrapped: 0, sheets: 0, taps: [], clicks: [], moves: [], errors: [], start: performance.timeOrigin }
  const now = () => ({ at: performance.now(), path: location.pathname })
  const container = () => {
    const root = document.getElementById('root')
    const key = root && Object.keys(root).find(k => k.startsWith('__reactContainer$'))
    return key ? root[key]?.stateNode?.current : null
  }
  window.__pending = () => {
    const root = container()
    if (!root || root.memoizedState?.isDehydrated) return -1
    let count = 0
    const queue = [root]
    while (queue.length) {
      const node = queue.pop()
      if ((node.tag === 13 || node.tag === 31) && node.memoizedState?.dehydrated) count++
      for (let child = node.child; child; child = child.sibling) queue.push(child)
    }
    return count
  }
  window.addEventListener('metravel:footer-more', e => {
    if (e.detail?.open && state.taps.length) state.sheets++
  })
  const id = event => event.target.closest('[data-testid^="footer-item-"]')?.dataset.testid
  window.addEventListener('pointerdown', e => {
    if (e.isTrusted) state.taps.push({ ...now(), id: id(e),
      early: !!container()?.memoizedState?.isDehydrated || !Object.keys(e.target).some(k => k.startsWith('__reactFiber$')) })
  }, true)
  window.addEventListener('click', e => state.clicks.push({ ...now(), id: id(e), trusted: e.isTrusted }), true)
  for (const method of ['pushState','replaceState']) {
    const original = history[method]
    history[method] = function(...args) {
      const before = location.pathname
      const result = original.apply(this, args)
      if (before !== location.pathname) state.moves.push({ ...now(), method })
      return result
    }
  }
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, isDisabled: false, renderers: new Map(), checkDCE(){}, inject(){return 1},
    onCommitFiberUnmount(){}, onScheduleFiberRoot(){}, onPostCommitFiberRoot(){},
    onCommitFiberRoot(_, root) {
      state.commits++
      if (wrapped.has(root) || typeof root.onRecoverableError !== 'function') return
      const previous = root.onRecoverableError
      root.onRecoverableError = function(error, info) {
        try {
          state.errors.push({ ...now(), code: String(error?.message).match(/#\d+/)?.[0] || 'recoverable',
            stack: info?.componentStack?.slice(0, 6000), pending: window.__pending() })
        } finally { previous.apply(this, arguments) }
      }
      wrapped.add(root)
      state.wrapped++
    }
  }
}

function passed({ stats, target, phase, markerUnchanged, articleSSR, errors, cap, failure }) {
  if (!markerUnchanged || !articleSSR || errors.length || cap || failure) return false
  if (!stats?.wrapped || stats.pending !== 0 || stats.errors.length || stats.taps.length !== 1) return false
  const [tap] = stats.taps
  const early = phase === 'early'
  if (tap.id !== dockId(target) || tap.path !== articlePath || tap.early !== early) return false
  if (stats.clicks.length !== (early ? 2 : 1) || stats.clicks.some((click, i) =>
    click.id !== tap.id || click.trusted !== (i === 0) || click.path !== articlePath)) return false
  // requestOpenDockMore: до загрузки контроллера доступна страница /more, затем лист.
  const moves = stats.moves.filter(move => move.at >= tap.at)
  if (stats.sheets) return target === 'more' && stats.sheets === 1 && stats.sheetOpen && stats.path === articlePath && !moves.length
  const expected = target === 'more' ? '/more' : '/search'
  return !stats.sheetOpen && moves.length === 1 && moves[0].path === expected && stats.path === expected
}

async function matchesBuild(sha) {
  const marker = await buildSource()
  return marker.sha === sha && marker.dirty === false
}

async function probe(sha, target, phase) {
  const load = require('node:os').loadavg()[0]
  if (!/^[a-f0-9]{40}$/.test(sha) || !['more', 'search'].includes(target) || !['early', 'late'].includes(phase)) {
    throw Error('usage: articleHydration.js <sha> <more|search> <early|late>')
  }
  if (load >= 4) throw Error('load >= 4')
  if (!(await matchesBuild(sha))) throw Error('marker mismatch')
  const pixel = require('playwright').devices['Pixel 7']
  const session = await openProdProbe({
    auth: false, viewport: pixel.viewport, contextOptions: { ...pixel, locale: 'ru-RU', serviceWorkers: 'block' },
  })
  const { page, context } = session
  const report = { sha, target, phase, load, requests: 0, blocked: 0, cap: 0, errors: [] }
  try {
    await context.route('**/*', route => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.origin !== PROD_BASE_URL || !['GET', 'HEAD'].includes(req.method())) {
        report.blocked++
        if (req.method() === 'POST' && req.url() === PROD_BASE_URL + '/api/travels/682/view/') {
          return route.fulfill({ status: 204 })
        }
        return route.abort()
      }
      if (++report.requests > 130) { report.cap++; return route.abort() }
      return route.continue()
    })
    page.on('pageerror', err => report.errors.push(formatProbeError(err)))
    page.on('console', msg => {
      if (isHydrationPageError(msg.text()) || /hydrat|Minified React error/i.test(msg.text())) {
        report.errors.push(formatProbeError(msg.text()))
      }
    })
    await page.addInitScript(install)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const response = await page.goto(articlePath, { waitUntil: 'commit' })
    if (response?.status() !== 200 || response.url() !== PROD_BASE_URL + articlePath) throw Error('unexpected article response')
    // Не ждём тело документа до нажатия: так можно упустить саму гидратацию.
    const ssr = response.text().then(html => /data-ssr-html-island=["']description["']/.test(html), () => false)
    await page.getByTestId(dockId(target)).first().waitFor({ state: 'attached' })
    await page.waitForFunction(() => {
      const root = document.getElementById('root')
      return root && Object.keys(root).some(k => k.startsWith('__reactContainer$'))
    }, null, { polling: 'raf' })
    if (phase === 'late') await page.waitForFunction(() => window.__pending() === 0)
    const { width, height } = page.viewportSize()
    await page.touchscreen.tap(width * (target === 'more' ? .9 : .1), height - 30)
    report.articleSSR = await ssr
    await page.waitForFunction(action => action === 'search' ? location.pathname === '/search' :
      location.pathname === '/more' || document.body.dataset.footerMoreOpen === 'true', target, { timeout: 10000 })
    await page.waitForFunction(() => window.__pending() === 0, null, { timeout: 15000 })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  } catch (e) {
    report.failure = formatProbeError(e)
  } finally {
    report.stats = await page.evaluate(() => ({
      ...window.__probe, path: location.pathname, pending: window.__pending?.(), sheetOpen: document.body.dataset.footerMoreOpen === 'true',
    })).catch(() => null)
    await session.close()
  }
  report.markerUnchanged = await matchesBuild(sha)
  console.log(JSON.stringify(report))
  if (!passed(report)) process.exitCode = 1
}

module.exports = { install, passed }
if (require.main === module) probe(...process.argv.slice(2)).catch(err => {
  console.error(formatProbeError(err))
  process.exitCode = 2
})

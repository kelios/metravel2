#!/usr/bin/env node

const http = require('http')
const https = require('https')
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')
const { URL } = require('url')
const { compressStaticAssets, verifyStaticAssets } = require('./precompress-static-assets')

const buildDir = process.env.E2E_BUILD_DIR
  ? path.resolve(process.env.E2E_BUILD_DIR)
  : path.join(__dirname, '..', 'dist')

const host = process.env.E2E_HOST || '127.0.0.1'
const port = Number(process.env.E2E_WEB_PORT || process.env.PORT || '8085')

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

const compressibleExts = new Set(['.html', '.js', '.css', '.json', '.svg', '.map', '.ttf', '.woff', '.woff2', '.xml', '.txt'])
const staticRoot = path.join(buildDir, '_expo', 'static')

const DYNAMIC_SEGMENT_REGEX = /^\[[^/]+\]$/

function listDirEntries(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

// Expo Router exports a dynamic route under its literal `[name]` file or folder,
// and production nginx maps a request onto it segment by segment
// (`/quests/<city>/<questId>` -> `/quests/[city]/[questId].html`, nginx.conf:685).
// Имена сегментов берутся из самой сборки, а не из списка в этом файле: со
// списком `['[param]', '[id]']` маршрут с любым другим именем (`[city]`,
// `[questId]`) молча уезжал в `index.html`, и тест мерил домашнюю оболочку
// вместо своей страницы. Литеральный сегмент проверяется раньше динамического —
// тот же приоритет, что у `try_files $uri.html ... /quests/[city]/[questId].html`.
function getDynamicRouteFallbackCandidates(pathname, resolvedPath) {
  const ext = path.extname(pathname)
  if (ext) return []

  const segments = pathname.split('/').filter(Boolean)
  if (segments.length === 0) return []

  const candidates = []
  const seen = new Set()

  const pushCandidate = (filePath, replacements) => {
    if (filePath === `${resolvedPath}.html`) return
    if (seen.has(filePath)) return
    seen.add(filePath)
    // The exported catch-all renders the missing page even for a client-side navigation.
    const statusCode = filePath === path.join(buildDir, '[...missing].html') ? 404 : 200
    candidates.push({ filePath, replacements, statusCode })
  }

  const walk = (dir, index, replacements) => {
    const segment = segments[index]

    if (index === segments.length - 1) {
      for (const entry of listDirEntries(dir)) {
        if (!entry.isFile() || !entry.name.endsWith('.html')) continue
        const token = entry.name.slice(0, -'.html'.length)
        if (!DYNAMIC_SEGMENT_REGEX.test(token)) continue
        pushCandidate(path.join(dir, entry.name), { ...replacements, [token]: segment })
      }
      return
    }

    walk(path.join(dir, segment), index + 1, replacements)

    for (const entry of listDirEntries(dir)) {
      if (!entry.isDirectory() || !DYNAMIC_SEGMENT_REGEX.test(entry.name)) continue
      walk(path.join(dir, entry.name), index + 1, { ...replacements, [entry.name]: segment })
    }
  }

  walk(buildDir, 0, {})

  return candidates
}

// Полный порядок прод-nginx для HTML-маршрута: `try_files $uri $uri.html
// $uri/index.html` (nginx.conf:829, `/quests` — :445), затем литеральный
// динамический сегмент. Без шага `$uri/index.html` маршрут-папка (`/quests`,
// `/trips`, `/trips/plan`) уезжал в корневой `[...missing].html`, и e2e
// получали первым кадром «Страница не найдена» вместо своей страницы; под
// нагрузкой эта оболочка висела до гидратации и роняла `gotoWithRetry` (#2175).
function getHtmlFallbackCandidates(pathname, resolvedPath) {
  if (path.extname(pathname)) return []
  return [
    { filePath: `${resolvedPath}.html`, replacements: {} },
    { filePath: path.join(resolvedPath, 'index.html'), replacements: {} },
    ...getDynamicRouteFallbackCandidates(pathname, resolvedPath),
  ]
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function applyDynamicReplacements(html, replacements) {
  let next = html

  for (const [token, value] of Object.entries(replacements || {})) {
    if (!token) continue

    const escapedToken = escapeRegExp(token)
    const escapedValue = String(value)

    // Only patch user-visible SEO placeholders and route-like values.
    // Do not touch asset paths such as `/_expo/static/js/web/[param]-hash.js`,
    // otherwise the browser requests a non-existent slug-specific bundle and
    // receives HTML instead of JavaScript.
    next = next.replace(
      new RegExp(`(["'])\\/travels\\/${escapedToken}(?=(["'#?]|\\/|$))`, 'g'),
      `$1/travels/${escapedValue}`
    )
    next = next.replace(
      new RegExp(`(["'])\\/article\\/${escapedToken}(?=(["'#?]|\\/|$))`, 'g'),
      `$1/article/${escapedValue}`
    )
    next = next.replace(
      new RegExp(`(["'])\\/user\\/${escapedToken}(?=(["'#?]|\\/|$))`, 'g'),
      `$1/user/${escapedValue}`
    )
    next = next.replace(
      new RegExp(`(https:\\/\\/metravel\\.by\\/(?:travels|article|user)\\/)${escapedToken}(?=(["'#?]|\\/|$))`, 'g'),
      `$1${escapedValue}`
    )
    next = next.replace(
      new RegExp(`(<title[^>]*>)${escapedToken}(?=(?:\\s*\\|\\s*MeTravel)?<\\/title>)`, 'g'),
      `$1${escapedValue}`
    )
    next = next.replace(
      new RegExp(`(<h1[^>]*>)${escapedToken}(?=<\\/h1>)`, 'g'),
      `$1${escapedValue}`
    )
    next = next.replace(
      new RegExp(`(<meta[^>]+(?:content|href)=["'])${escapedToken}(?=(?:["']))`, 'g'),
      `$1${escapedValue}`
    )
  }

  return next
}

// Production nginx negotiates Brotli (verified static q11 JS/CSS copies,
// dynamic q6) or gzip q6. Match that transport without changing source bytes
// or counting streaming responses as zero-length in the transfer tracker.
function selectEncoding(header, compressible, mayGzip) {
  const qualities = new Map()
  for (const token of (header || '').split(',')) {
    const [name, ...parameters] = token.toLowerCase().split(';')
    const encoding = name.trim()
    if (!encoding) continue
    let quality = 1
    for (const parameter of parameters) {
      const match = /^q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.exec(parameter.trim())
      if (!match) { quality = 0; break }
      quality = Number(match[1])
    }
    qualities.set(encoding, Math.max(qualities.get(encoding) ?? 0, quality))
  }
  const compressedQuality = (name) => qualities.get(name) ?? qualities.get('*') ?? 0
  const identityQuality = qualities.get('identity') ?? (qualities.get('*') === 0 ? 0 : 1)
  const candidates = [
    ['br', compressible ? compressedQuality('br') : 0],
    ['gzip', mayGzip ? compressedQuality('gzip') : 0],
    ['identity', identityQuality],
  ]
  // An implicit identity is the fallback rather than a preference over an
  // explicitly acceptable compressed format. An explicit quality is respected.
  if (!qualities.has('identity') && identityQuality > 0 && candidates.some(([name, q]) => name !== 'identity' && q > 0)) {
    candidates[2][1] = 0
  }
  return candidates.sort((a, b) => b[1] - a[1]).find(([, q]) => q > 0)?.[0] ?? null
}

function sendCompressed(req, res, contentType, data, fileExt, sourcePath) {
  res.setHeader('Content-Type', contentType)
  const compressible = compressibleExts.has(fileExt)
  const encoding = selectEncoding(req.headers['accept-encoding'], compressible, compressible && data.length >= 256)
  res.setHeader('Vary', 'Accept-Encoding')
  const send = (payload, coding) => {
    if (coding !== 'identity') res.setHeader('Content-Encoding', coding)
    res.setHeader('Content-Length', payload.length)
    res.end(req.method === 'HEAD' ? undefined : payload)
  }
  const failure = () => {
    res.statusCode = 500
    const payload = Buffer.from('Unable to encode static response')
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    send(payload, 'identity')
  }
  if (!encoding) {
    res.statusCode = 406
    return send(Buffer.alloc(0), 'identity')
  }
  if (encoding === 'identity') return send(data, encoding)
  if (encoding === 'gzip') {
    return zlib.gzip(data, { level: 6 }, (err, payload) => err ? failure() : send(payload, encoding))
  }
  const dynamicBrotli = () => zlib.brotliCompress(data, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length },
  }, (err, payload) => err ? failure() : send(payload, encoding))
  const relative = sourcePath && path.relative(staticRoot, sourcePath)
  const isStaticCopy = relative && !relative.startsWith('..' + path.sep) && relative !== '..' &&
    !path.isAbsolute(relative) && /\.(?:js|css)$/.test(relative)
  if (!isStaticCopy) return dynamicBrotli()
  // Static copies were verified using the exact production compressor before
  // listening. Also recheck the selected copy against the bytes read for this
  // response: a concurrently replaced/orphaned copy must not serve stale JS.
  fs.readFile(sourcePath + '.br', (err, payload) => {
    if (err) return err.code === 'ENOENT' ? dynamicBrotli() : failure()
    zlib.brotliDecompress(payload, (decodeErr, decoded) => {
      if (decodeErr || !decoded.equals(data)) return failure()
      send(payload, encoding)
    })
  })
}

async function prepareStaticDelivery() {
  if (!fs.existsSync(staticRoot)) return
  await compressStaticAssets(buildDir)
  const verified = await verifyStaticAssets(buildDir)
  if (verified.problems.length) throw new Error(`Static Brotli verification failed: ${verified.problems.join('; ')}`)
  console.log(`[web build] verified ${verified.copies} production-format Brotli static copies`)
}

// Fail-closed, как и `scripts/e2e-target-safety.js`: не выведенный таргет — это
// ЛОКАЛЬНЫЙ бэкенд, никогда не прод. Раньше все три ветки ниже падали на
// `https://metravel.by`, и запуск сервера без явного `E2E_API_PROXY_TARGET`
// молча уводил весь регрессионный набор на боевой API: набор зеленел на проде,
// а локальные дефекты оставались невидимыми. Явный прод по-прежнему работает —
// он проходит первой веткой как заданный таргет (`E2E_SUITE=production-smoke`
// выставляет его сам).
const { DEFAULT_LOCAL_E2E_API_URL } = require('./e2e-target-safety')
// Заданный таргет возвращается через `URL.toString()`, поэтому и фолбэк
// нормализуется так же: иначе три ветки отдают две разные формы одной строки.
const LOCAL_FALLBACK_TARGET = new URL(DEFAULT_LOCAL_E2E_API_URL).toString()

// Параметризовано ради тестируемости: решение о таргете — предохранитель, и он
// обязан проверяться, а не держаться на честном слове модульных констант.
const resolveApiProxyTarget = (env = process.env, serverHost = host, serverPort = port) => {
  const defaultProxyTarget = (env.E2E_API_URL || env.EXPO_PUBLIC_API_URL || '').trim()
  const requestedProxyTarget = (
    env.E2E_API_PROXY_TARGET ||
    defaultProxyTarget ||
    LOCAL_FALLBACK_TARGET
  ).trim()

  try {
    const parsed = new URL(requestedProxyTarget)
    const parsedPort = Number(parsed.port || (parsed.protocol === 'https:' ? '443' : '80'))
    const listenPort = Number(serverPort)
    const samePort = Number.isFinite(parsedPort) && Number.isFinite(listenPort) && parsedPort === listenPort
    const sameHost =
      parsed.hostname === serverHost ||
      (parsed.hostname === 'localhost' && serverHost === '127.0.0.1') ||
      (parsed.hostname === '127.0.0.1' && serverHost === 'localhost')

    // Guard against accidental self-proxying (e.g. EXPO_PUBLIC_API_URL points to the local E2E server).
    if (sameHost && samePort) return LOCAL_FALLBACK_TARGET
    return parsed.toString()
  } catch {
    return LOCAL_FALLBACK_TARGET
  }
}
const apiProxyTarget = resolveApiProxyTarget()
const allowInsecureProxy = String(process.env.E2E_API_PROXY_INSECURE || '').toLowerCase() === 'true'
// `/media-resize/` — legacy-роуты прокси (`legacy_upload`, `legacy_conversion`).
// С #1204 conversion-ключи идут своими family-роутами, а здесь остаются класс
// `uploads/**` и прямые ссылки в бакет. Проксировать всё равно обязательно: без
// этого картинки уходят в SPA-фолбэк (index.html с кодом 200 вместо кадра), сеть
// не успокаивается и perf-бюджеты падают по таймауту.
//
// По той же причине в наборе есть `/travel-description-image/`: `/travel-image/`
// его префиксом НЕ является, а с #1204 conversion-ключи этого семейства перестали
// уходить на проксируемый `/media-resize/legacy/` и остаются на своём роуте.
// `/quest-poster/` — тот же family-роут, что `/quest-cover/`: без прокси финал
// квеста получает index.html вместо кадра.
// `/ai/` — служба metravel-assist (#2459); отдельный target, по умолчанию локальный `npm run ai:assist:dev`.
const aiProxyTarget = String(process.env.E2E_AI_PROXY_TARGET || 'http://127.0.0.1:8787').replace(/\/+$/, '')
const aiProxyPaths = ['/ai/']
const proxyPaths = ['/api/', '/api', '/travel-image/', '/travel-description-image/', '/address-image/', '/quest-cover/', '/quest-poster/', '/avatar/', '/gallery/', '/uploads/', '/media/', '/media-resize/']
// Default timeout is intentionally generous: in CI/local E2E the upstream can be slow,
// and we prefer test stability over aggressively failing long requests.
const proxyTimeoutMs = Number(process.env.E2E_API_PROXY_TIMEOUT_MS || '60000')
const proxyDebug = String(process.env.E2E_API_PROXY_DEBUG || '').toLowerCase() === 'true'
const expectedUnavailableUpstreamCodes = new Set([
  'EAI_AGAIN',
  'ECONNREFUSED',
  'EHOSTDOWN',
  'ENETDOWN',
  'ENETUNREACH',
  'ETIMEDOUT',
])

const isExpectedProxyTransportFailure = (error) => {
  const message = error && error.message ? error.message : String(error || '')
  return (
    expectedUnavailableUpstreamCodes.has(error && error.code) ||
    message.includes('Proxy timeout after') ||
    message.includes('socket hang up')
  )
}

// Keep proxy agents bounded to avoid socket/file-descriptor exhaustion in long E2E runs.
const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 50, maxFreeSockets: 10 })
const httpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 50,
  maxFreeSockets: 10,
  rejectUnauthorized: !allowInsecureProxy,
})

let isShuttingDown = false

const hopByHopHeaders = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

const isSameLocalProxyHost = (url, requestHost) => {
  if (!requestHost) return false

  try {
    const requestUrl = new URL(`http://${requestHost}`)
    const samePort = url.port === requestUrl.port
    const sameHostname =
      url.hostname === requestUrl.hostname ||
      (['127.0.0.1', 'localhost'].includes(url.hostname) &&
        ['127.0.0.1', 'localhost'].includes(requestUrl.hostname))
    return samePort && sameHostname
  } catch {
    return false
  }
}

const rewriteLocalProxyUrl = (value, requestHost, upstreamOrigin) => {
  if (!value) return value

  try {
    const parsed = new URL(value)
    if (!isSameLocalProxyHost(parsed, requestHost)) return value
    return new URL(`${parsed.pathname}${parsed.search}${parsed.hash}`, `${upstreamOrigin}/`).toString()
  } catch {
    return value
  }
}

const buildProxyHeaders = (headers, upstreamUrl) => {
  const result = {}
  for (const [key, value] of Object.entries(headers || {})) {
    if (!key) continue
    const lower = key.toLowerCase()
    if (hopByHopHeaders.has(lower)) continue
    if (lower === 'host') continue
    result[key] = value
  }

  const requestHost = headers && headers.host
  if (typeof result.origin === 'string') {
    try {
      const originUrl = new URL(result.origin)
      if (isSameLocalProxyHost(originUrl, requestHost)) {
        result.origin = upstreamUrl.origin
      }
    } catch {
      // Preserve malformed/non-URL origins so the upstream can reject them.
    }
  }
  if (typeof result.referer === 'string') {
    result.referer = rewriteLocalProxyUrl(result.referer, requestHost, upstreamUrl.origin)
  }

  result.host = upstreamUrl.host
  return result
}

const proxyRequest = (req, res, target) => {
  try {
    const targetUrl = new URL(target)
    const isHttps = targetUrl.protocol === 'https:'
    const proxyModule = isHttps ? https : http
    const upstreamPath = req.url || '/'
    const upstreamUrl = new URL(upstreamPath, targetUrl)

    let clientClosed = false
    const markClientClosed = () => {
      clientClosed = true
    }

    req.on('aborted', markClientClosed)
    res.on('close', markClientClosed)

    const proxyReq = proxyModule.request(
      {
        hostname: upstreamUrl.hostname,
        port: upstreamUrl.port || (isHttps ? 443 : 80),
        path: upstreamUrl.pathname + upstreamUrl.search,
        method: req.method,
        agent: isHttps ? httpsAgent : httpAgent,
        // The browser talks to this local reverse proxy, while Django validates
        // unsafe requests against the upstream origin. Rewrite only this proxy's
        // own Origin/Referer; unrelated origins remain untouched and rejectable.
        headers: buildProxyHeaders(req.headers, upstreamUrl),
        ...(isHttps && allowInsecureProxy ? { rejectUnauthorized: false } : null),
      },
      (proxyRes) => {
        try {
          if (clientClosed) {
            try {
              proxyRes.destroy()
            } catch {
              // ignore
            }
            return
          }
          if (proxyDebug) {
            console.log(`[Proxy] ${req.method || 'GET'} ${upstreamPath} -> ${proxyRes.statusCode || 0}`)
          }

          proxyRes.on('error', (error) => {
            if (clientClosed) return
            if (res.headersSent || res.writableEnded) return
            const message = error && error.message ? error.message : String(error)
            if (!isShuttingDown && proxyDebug && !isExpectedProxyTransportFailure(error)) {
              console.warn(`[Proxy] Upstream response error: ${message}`)
            }
            res.statusCode = 502
            res.end('Proxy error')
          })

          res.on('error', () => {
            try {
              proxyRes.destroy()
            } catch {
              // ignore
            }
          })

          // Forward status + headers, but guard against invalid header values that can crash Node.
          res.statusCode = proxyRes.statusCode || 200
          const headers = proxyRes.headers || {}
          for (const [key, value] of Object.entries(headers)) {
            if (!key) continue
            if (value == null) continue
            try {
              res.setHeader(key, value)
            } catch (e) {
              if (proxyDebug) {
                const msg = e && e.message ? e.message : String(e)
                console.warn(`[Proxy] Skipping invalid header "${key}": ${msg}`)
              }
            }
          }

          proxyRes.pipe(res)
        } catch (error) {
          if (clientClosed) return
          if (res.headersSent || res.writableEnded) return
          const message = error && error.message ? error.message : String(error)
          if (!isShuttingDown) {
            console.error('❌ API proxy error:', message)
          }
          res.statusCode = 502
          res.end('Proxy error')
          try {
            proxyRes.destroy()
          } catch {
            // ignore
          }
        }
      }
    )

    let timeoutTimer = null
    if (Number.isFinite(proxyTimeoutMs) && proxyTimeoutMs > 0) {
      timeoutTimer = setTimeout(() => {
        try {
          proxyReq.destroy(new Error(`Proxy timeout after ${proxyTimeoutMs}ms`))
        } catch {
          // ignore
        }
      }, proxyTimeoutMs)
      if (typeof timeoutTimer.unref === 'function') timeoutTimer.unref()
    }

    const clearTimeoutTimer = () => {
      if (!timeoutTimer) return
      clearTimeout(timeoutTimer)
      timeoutTimer = null
    }

    proxyReq.on('response', clearTimeoutTimer)
    proxyReq.on('close', clearTimeoutTimer)

    proxyReq.on('error', (error) => {
      clearTimeoutTimer()
      if (clientClosed) return
      if (res.headersSent || res.writableEnded) return

      const message = error && error.message ? error.message : String(error)
      // A missing local/dev API is a supported guest-E2E state. The proxy still
      // returns 502/504 so assertions see the failure; avoid duplicating it as
      // noisy server stderr unless explicit proxy debugging is enabled.
      const isTimeout = typeof message === 'string' && message.includes('Proxy timeout after')
      const isExpectedTransportFailure =
        isExpectedProxyTransportFailure(error) ||
        (error && (error.code === 'ECONNRESET' || error.code === 'EPIPE'))

      if (!isExpectedTransportFailure && !isShuttingDown) {
        console.error('❌ API proxy error:', message)
      } else if (proxyDebug && !isShuttingDown) {
        console.warn(`[Proxy] Upstream unavailable for ${req.url || '/'}: ${message}`)
      }

      res.statusCode = isTimeout ? 504 : 502
      res.end('Proxy error')
    })

    res.on('close', () => {
      if (!clientClosed) return
      try {
        proxyReq.destroy()
      } catch {
        // ignore
      }
    })

    const method = (req.method || 'GET').toUpperCase()
    const maybeHasBody =
      !['GET', 'HEAD', 'OPTIONS'].includes(method) &&
      (req.headers['content-length'] != null || req.headers['transfer-encoding'] != null)

    if (maybeHasBody) {
      req.pipe(proxyReq)
    } else {
      proxyReq.end()
    }
  } catch (error) {
    console.error('❌ API proxy error:', error && error.message ? error.message : error)
    res.statusCode = 500
    res.end('Proxy error')
  }
}

const server = http.createServer((req, res) => {
  try {
    const shouldProxyAi = aiProxyPaths.some((prefix) => req.url && req.url.startsWith(prefix))
    if (shouldProxyAi) {
      proxyRequest(req, res, aiProxyTarget)
      return
    }
    const shouldProxy = proxyPaths.some((prefix) => req.url && req.url.startsWith(prefix))
    if (shouldProxy) {
      proxyRequest(req, res, apiProxyTarget)
      return
    }

    const url = new URL(req.url || '/', `http://${host}:${port}`)
    let pathname = decodeURIComponent(url.pathname)
    if (pathname.endsWith('/')) pathname += 'index.html'
    if (pathname.toLowerCase().endsWith('.br')) {
      res.statusCode = 404
      res.end('Not found')
      return
    }

    const resolvedPath = path.join(buildDir, pathname)

    if (!resolvedPath.startsWith(buildDir)) {
      res.statusCode = 403
      res.end('Forbidden')
      return
    }

    fs.readFile(resolvedPath, (err, data) => {
      if (err) {
        const htmlCandidates = getHtmlFallbackCandidates(pathname, resolvedPath)

        const sendIndexFallback = () => {
          const indexPath = path.join(buildDir, 'index.html')
          fs.readFile(indexPath, (fallbackErr, fallbackData) => {
            if (fallbackErr) {
              res.statusCode = 404
              res.end('Not found')
              return
            }
            sendCompressed(req, res, 'text/html; charset=utf-8', fallbackData, '.html')
          })
        }

        const tryDynamicFallback = (candidates, idx = 0) => {
          if (idx >= candidates.length) {
            sendIndexFallback()
            return
          }
          const candidate = candidates[idx]
          if (!candidate || !candidate.filePath || !candidate.filePath.startsWith(buildDir)) {
            tryDynamicFallback(candidates, idx + 1)
            return
          }
          fs.readFile(candidate.filePath, (candidateErr, candidateData) => {
            if (candidateErr) {
              tryDynamicFallback(candidates, idx + 1)
              return
            }
            res.statusCode = candidate.statusCode ?? 200
            const rawHtml = candidateData.toString('utf8')
            const html = applyDynamicReplacements(rawHtml, candidate.replacements)
            sendCompressed(req, res, 'text/html; charset=utf-8', Buffer.from(html, 'utf8'), '.html')
          })
        }

        tryDynamicFallback(htmlCandidates)
        return
      }

      const ext = path.extname(resolvedPath).toLowerCase()
      const contentType = contentTypes[ext] || 'application/octet-stream'
      sendCompressed(req, res, contentType, data, ext, resolvedPath)
    })
  } catch {
    res.statusCode = 500
    res.end('Server error')
  }
})

const shutdown = () => {
  isShuttingDown = true
  server.close(() => process.exit(0))
}

if (require.main === module) {
  if (!fs.existsSync(buildDir)) {
    console.error(`❌ Build directory not found: ${buildDir}`)
    console.error('Run `npm run build:web` first to generate the web export.')
    process.exit(1)
  }

  server.on('error', (error) => {
    console.error('❌ Failed to start web server:', error)
    process.exit(1)
  })

  prepareStaticDelivery().then(() => server.listen(port, host, () => {
    console.log(`✅ Web build server running at http://${host}:${port}`)
    // Таргет прокси печатается всегда: молчаливый сервер — это как раз тот
    // случай, когда весь набор уходит не на тот API и никто этого не видит.
    console.log(`   API proxy → ${apiProxyTarget}`)
  })).catch((error) => {
    console.error('❌ Static delivery preparation failed:', error.message)
    process.exit(1)
  })

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)

  // Keep the server alive during long e2e runs even if an unexpected async error slips through.
  // Prefer logging over crashing to avoid cascading `ERR_CONNECTION_REFUSED` test failures.
  process.on('uncaughtException', (err) => {
    if (isShuttingDown) return
    console.error('❌ Uncaught exception in web build server:', err)
  })

  process.on('unhandledRejection', (reason) => {
    if (isShuttingDown) return
    console.error('❌ Unhandled rejection in web build server:', reason)
  })
}

module.exports = {
  getDynamicRouteFallbackCandidates,
  getHtmlFallbackCandidates,
  isExpectedProxyTransportFailure,
  resolveApiProxyTarget,
  prepareStaticDelivery,
  server,
}

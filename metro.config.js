// @ts-nocheck
// Windows + Node 24: Metro опускает дескрипторы тысячами параллельных open()
// и валится с EMFILE посреди dev-сессии. graceful-fs ставит очередь повторов
// вместо краша. Dev-only (metro.config не попадает в бандл).
require('graceful-fs').gracefulify(require('fs'))

// Node < 20 does not implement Array.prototype.toReversed/toSorted/etc.
// Metro's config loader uses `toReversed()` in recent versions.
if (!Array.prototype.toReversed) {
  Object.defineProperty(Array.prototype, 'toReversed', {
    value: function toReversed() {
      return Array.prototype.slice.call(this).reverse()
    },
    writable: true,
    configurable: true,
  })
}

const { getDefaultConfig } = require('expo/metro-config')
const fs = require('fs')
const path = require('path')
const { pipeline } = require('stream')
const { URL } = require('url')

const { artifactDirectories, pathPattern } = require('./scripts/lib/artifactDirectories')

// #5239: единственная точка, через которую проходит JS-бандл любого нативного релиза —
// Gradle, Xcode и EAS. К этому моменту Expo CLI уже дочитал `.env` в process.env.
const {
  assertNativeReleaseAiFlags,
  isNativeReleaseBundleCommand,
} = require('./scripts/lib/nativeReleaseFlags')
if (isNativeReleaseBundleCommand(process.argv)) {
  assertNativeReleaseAiFlags(process.env, 'Native release bundle')
}

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)
config.transformerPath = require.resolve('./scripts/lib/webExpoManifestTransformer')
// Production transforms read inputs outside Metro's own key: locale catalogs,
// cross-module locale facts, the inlined Expo config, Babel toolchain versions.
// Every one of them is listed in scripts/lib/metroCacheInputs.js, so the warm
// deploy cache (#2982) never serves a module built from a stale input.
// Preserve Expo's existing cache-version prefix.
if (process.env.NODE_ENV === 'production') {
  const { getTransformCacheRevision } = require('./scripts/lib/metroCacheInputs')
  config.cacheVersion = `${config.cacheVersion || ''}:${getTransformCacheRevision(__dirname)}`
}
const previousEnhanceMiddleware = config.server && config.server.enhanceMiddleware
// Фолбэк CORS-прокси, когда EXPO_PUBLIC_API_URL не задан: локальный бэкенд.
// Дев-стенд (http://192.168.50.36) подключается только явным EXPO_PUBLIC_API_URL.
const DEFAULT_DEV_API_HOST = 'http://localhost:8000'
// metravel-assist (`npm run ai:assist:dev`, PORT 8787) для блоков смыслового подбора (#2459).
const DEFAULT_DEV_AI_ASSIST_HOST = 'http://127.0.0.1:8787'

if (process.env.METRAVEL_QUIET_METRO === '1') {
  config.reporter = { update: () => {} }
}

const isSameLocalOrigin = (targetUrl, requestHost) => {
  if (!targetUrl || !requestHost) return false

  try {
    const parsedTarget = new URL(targetUrl)
    const parsedRequest = new URL(
      `http://${String(requestHost).trim().replace(/^https?:\/\//i, '')}`
    )

    const targetPort = Number(parsedTarget.port || (parsedTarget.protocol === 'https:' ? '443' : '80'))
    const requestPort = Number(parsedRequest.port || '80')
    if (targetPort !== requestPort) return false

    const targetHost = parsedTarget.hostname
    const requestHostname = parsedRequest.hostname
    return (
      targetHost === requestHostname ||
      (targetHost === 'localhost' && requestHostname === '127.0.0.1') ||
      (targetHost === '127.0.0.1' && requestHostname === 'localhost')
    )
  } catch {
    return false
  }
}

// ✅ PERF: Don't watch or crawl large generated folders.
// This repo contains sizeable build/test artifacts (dist, reports, etc.) that can
// cause Metro's file crawling to balloon memory usage and crash with V8 OOM.
// Expo crawls absolute paths and watches project-relative paths. On Windows the
// watcher normalizes separators to '/', while the crawler uses native paths.
const separator = String.raw`[/\\]`
const rootPattern = pathPattern(__dirname.split(path.sep).join('/'), separator)
const metroIgnored = [...artifactDirectories, 'e2e'].map((dir) =>
  new RegExp(`^(?:${rootPattern}${separator})?${pathPattern(dir, separator)}(?:${separator}|$)`),
)
config.resolver.blockList = [config.resolver.blockList ?? []].flat().concat(metroIgnored)

// ✅ PERF: Enable inline requires — defers module execution until first use.
// This dramatically reduces TBT because heavy modules (reanimated, leaflet, PDF, quill, etc.)
// won't execute at startup even though they're in the same bundle.
config.transformer = {
  ...config.transformer,
  getTransformOptions: async () => ({
    transform: {
      experimentalImportSupport: false,
      inlineRequires: true,
    },
  }),
}

// ⚠️ НЕ трогаем resolver несколько раз
config.resolver = {
  ...config.resolver,
  resolverMainFields: ['react-native', 'main', 'browser'],
  assetExts: [...config.resolver.assetExts, 'ico'],
}

// ❌ react-native-maps — ТОЛЬКО native
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName.startsWith('react-native-svg/lib/module/')) {
    const mapped = moduleName.replace('react-native-svg/lib/module/', 'react-native-svg/lib/commonjs/')
    const candidate = path.resolve(__dirname, 'node_modules', mapped)
    const filePath = fs.existsSync(candidate)
      ? candidate
      : fs.existsSync(candidate + '.js')
        ? candidate + '.js'
        : candidate

    return {
      filePath,
      type: 'sourceFile',
    }
  }

  if (platform === 'web' && moduleName === 'react-native-svg') {
    return {
      filePath: path.resolve(__dirname, 'node_modules/react-native-svg/lib/commonjs/index.js'),
      type: 'sourceFile',
    }
  }

  if (platform === 'web' && moduleName.startsWith('react-native-maps')) {
    return {
      filePath: path.resolve(__dirname, 'metro-stubs/react-native-maps.js'),
      type: 'sourceFile',
    }
  }

  return context.resolveRequest(context, moduleName, platform)
}

// ❌ CSS — игнорируем (Leaflet CSS подключаем вручную)
// ✅ I2.2: Optional RNW tree-shake via slim barrel.
// Set EXPO_PUBLIC_RNW_SLIM=1 to enable cherry-picked react-native-web imports.
const RNW_SLIM_ENABLED = process.env.EXPO_PUBLIC_RNW_SLIM === '1'
const QUILL_SOURCE_DIR_RE = /[\\/]node_modules[\\/]quill[\\/]/
const SANITIZE_HTML_SOURCE_DIR_RE = /[\\/]node_modules[\\/]sanitize-html[\\/]/
// #4442: sanitize-html's dom-serializer imports only encodeXML/escapeAttribute/escapeText
// from the `entities` index, which also drags encodeHTML and its ~6 KB gzip trie.
const { resolveSanitizeSerializer, isSanitizeSerializerOrigin } = require('./scripts/lib/sanitize-serializer-resolution')
const SANITIZE_DOM_SERIALIZER = resolveSanitizeSerializer(__filename)
const PDF_LIB_SOURCE_DIR_RE = /[\\/]node_modules[\\/]@cantoo[\\/]pdf-lib[\\/]/
// #5275: the pinned package ships a complete, pre-rolled ESM browser build.
// Keep its public API but avoid hundreds of separate Metro module wrappers.
const PDF_COVER_VENDOR = path.resolve(__dirname, 'services/book/readyBooks/pdfCoverVendor.ts')
const PDF_LIB_STANDALONE_ESM = path.resolve(path.dirname(require.resolve('@cantoo/pdf-lib')), '../dist/pdf-lib.esm.min.js')
const PDF_LIB_CULORI_STUB = path.resolve(__dirname, 'metro-stubs/pdf-lib-culori.js')
const CULORI_DIR = path.dirname(require.resolve('culori/package.json'))
// The production client already has entities/decode through sanitize-html's
// htmlparser2. Keep the legacy html-entities matching/encoding behavior for
// only its three audited browser consumers, without a second HTML5 table.
const HTML_ENTITIES_WEB_STUB = path.resolve(__dirname, 'metro-stubs/html-entities-web.js')
const HTML_ENTITIES_WEB_IMPORTERS = new Set([
  path.resolve(__dirname, 'utils/editorVisibleText.ts'),
  path.resolve(__dirname, 'services/offline/offlineAssetHelpers.ts'),
  require.resolve('node-html-better-parser'),
])
const isHtmlEntitiesWebImporter = (origin) => {
  if (HTML_ENTITIES_WEB_IMPORTERS.has(origin)) return true
  try { return HTML_ENTITIES_WEB_IMPORTERS.has(fs.realpathSync(origin)) } catch { return false }
}
// Keep the full original fallback for native, dev and SSR; only the audited
// browser loadCampaign consumer receives the deterministic packed replica.
const ADVENT_CAMPAIGN_IMPORTER = path.resolve(__dirname, 'services/advent/loadCampaign.ts')
// babel-plugin-module-resolver rewrites the @ alias before Metro collects
// dependencies; accept that exact, tested relative spelling as well.
const ADVENT_CAMPAIGN_REQUESTS = new Set(['@/data/advent/2026.json', '../../data/advent/2026.json'])
const ADVENT_CAMPAIGN_WEB = path.resolve(__dirname, 'metro-stubs/advent-campaign-web.js')
let adventBrowserPackingVerified = false
const isAdventCampaignImporter = origin => {
  if (origin === ADVENT_CAMPAIGN_IMPORTER) return true
  try { return fs.realpathSync(origin) === fs.realpathSync(ADVENT_CAMPAIGN_IMPORTER) } catch { return false }
}
const WEB_SINGLE_COPY_PACKAGES = new Map([
  ['@react-native/normalize-colors', require.resolve('@react-native/normalize-colors')],
  // #4403: quill-delta requires lodash 4's standalone per-method packages, while
  // quill itself already ships the same functions from lodash-es (#2360). The
  // CommonJS shims hand quill-delta the lodash-es implementations, so the editor
  // chunk carries one copy of cloneDeep/isEqual and their shared internals.
  ['lodash.clonedeep', path.resolve(__dirname, 'metro-stubs/lodash.clonedeep.js')],
  ['lodash.isequal', path.resolve(__dirname, 'metro-stubs/lodash.isequal.js')],
  // #4442: html-entities публикует CommonJS- и ESM-сборки за условиями `exports`.
  // @cantoo/pdf-lib/es импортирует ESM, node-html-better-parser — require() CommonJS,
  // и в pdfCoverVendor ехали обе копии таблицы сущностей (~26 KB raw). Обе стороны
  // получают одну CommonJS-сборку: именованные экспорты те же (decode/encode/…).
  ['html-entities', require.resolve('html-entities')],
])
// Runtime mock flags reject production use, but Metro still follows fixture
// imports (including import()) and emits their catalogs. Keep that dev data out
// of production web artifacts, with a throwing boundary if a caller regresses.
const DEV_FIXTURE_PATHS = new Set([
  'api/publicTripsMock.ts',
  'api/plannedTripsMock.ts',
  'api/achievementsMock.ts',
  'api/gamificationMock.ts',
].map((file) => path.resolve(__dirname, file)))
config.resolver.resolveRequest = ((orig) => {
  return (context, moduleName, platform) => {
    const resolverEnvironment = context.customResolverOptions?.environment
    const isWebServerEnvironment =
      resolverEnvironment === 'node' || resolverEnvironment === 'react-server'
    if (platform === 'web' && !isWebServerEnvironment && context.dev === false
        && moduleName === '@cantoo/pdf-lib' && context.originModulePath === PDF_COVER_VENDOR) {
      return { filePath: PDF_LIB_STANDALONE_ESM, type: 'sourceFile' }
    }
    if (platform === 'web' && !isWebServerEnvironment && context.dev === false
        && ADVENT_CAMPAIGN_REQUESTS.has(moduleName) && isAdventCampaignImporter(context.originModulePath)) {
      if (!adventBrowserPackingVerified) {
        require('./scripts/lib/advent-campaign-packing').assertPackedCampaign(__dirname)
        adventBrowserPackingVerified = true
      }
      return { filePath: ADVENT_CAMPAIGN_WEB, type: 'sourceFile' }
    }
    // Decode compact export metadata at async use, while Expo keeps loading/readiness semantics.
    const asyncRequireAdapter = path.resolve(__dirname, 'metro-stubs/expoAsyncRequire.web.js')
    if (platform === 'web' && !isWebServerEnvironment
        && moduleName === 'expo/internal/async-require-module'
        && context.originModulePath !== asyncRequireAdapter) {
      return { filePath: asyncRequireAdapter, type: 'sourceFile' }
    }
    if (platform === 'web' && !isWebServerEnvironment && moduleName === 'expo-router/_ctx') {
      return {
        filePath: path.resolve(__dirname, 'metro-stubs/expo-router-context.web.js'),
        type: 'sourceFile',
      }
    }
    // Expo's icon wrapper reads a process-global font cache in its constructor:
    // on the server it is always empty, so the static HTML carried no icons at
    // all, and a lazy route boundary that hydrated after the font had loaded
    // rendered glyphs against empty server placeholders (#418). The web icon is
    // therefore a pure function of its props — the glyph is in the markup on the
    // server and on the client alike, and the document shell owns the font
    // (#2170, utils/iconFontShell.ts). Native keeps the package entry.
    if (platform === 'web' && moduleName === '@expo/vector-icons/Feather') {
      return {
        filePath: path.resolve(__dirname, 'metro-stubs/FeatherHydrationSafe.web.tsx'),
        type: 'sourceFile',
      }
    }
    // I2.2: RNW slim aliasing (opt-in)
    if (RNW_SLIM_ENABLED && platform === 'web' && moduleName === 'react-native') {
      return {
        filePath: path.resolve(__dirname, 'metro-stubs/react-native-web-slim.js'),
        type: 'sourceFile',
      }
    }
    // PERF-014: on web the bare `react-native-gesture-handler` import is pulled into
    // the eager (entry + __common) bundle ONLY by entry.js's native-guarded require,
    // which in turn drags in react-native-reanimated. Together that is ~910KB
    // transformed (~47% of the eager bundle) loaded on EVERY page before any
    // interaction, even though the entry require never executes on web.
    // Resolving the bare specifier to the existing web stub removes that dead weight.
    // First-party web gestures degrade gracefully (the stub is a no-op passthrough;
    // web-facing components ship DOM-event `.web` variants). Reanimated-using web
    // components import it directly and keep their own lazy chunk, so they are
    // unaffected. Opt out with DISABLE_GH_STUB=1 if real web gestures are needed.
    if (
      process.env.DISABLE_GH_STUB !== '1' &&
      platform === 'web' &&
      moduleName === 'react-native-gesture-handler'
    ) {
      return {
        filePath: path.resolve(__dirname, 'metro-stubs/react-native-gesture-handler.js'),
        type: 'sourceFile',
      }
    }
    // #764: reanimated вернулся в eager __common после PERF-014 через прямые импорты
    // первопартийных home-eager компонентов (UnifiedTravelCard, SyncIndicator,
    // NetworkStatus, usePanelController) — ~670KB raw / ~250KB gzip на КАЖДОЙ странице.
    // На web микроанимации press/collapse деградируют до мгновенных статичных стилей
    // (стаб возвращает конечные значения), native-бандл использует настоящий reanimated.
    // Opt-out: DISABLE_REANIMATED_STUB=1.
    if (
      process.env.DISABLE_REANIMATED_STUB !== '1' &&
      platform === 'web' &&
      moduleName === 'react-native-reanimated'
    ) {
      return {
        filePath: path.resolve(__dirname, 'metro-stubs/react-native-reanimated.js'),
        type: 'sourceFile',
      }
    }
    // #2360: quill's `lodash-es` barrel import pulled all of lodash-es into the
    // editor chunk; only quill's own imports go to the three-method module.
    if (
      platform === 'web' &&
      moduleName === 'lodash-es' &&
      QUILL_SOURCE_DIR_RE.test(context.originModulePath || '')
    ) {
      return {
        filePath: path.resolve(__dirname, 'metro-stubs/quill-lodash-es.js'),
        type: 'sourceFile',
      }
    }
    // #4403: @cantoo/pdf-lib imports only `converter` from the culori barrel;
    // the barrel's ~40 KB raw of unused utilities stays out of the PDF chunk.
    // The stub registers every colour mode exactly as the barrel does.
    if (
      platform === 'web' &&
      moduleName === 'culori' &&
      PDF_LIB_SOURCE_DIR_RE.test(context.originModulePath || '')
    ) {
      return { filePath: PDF_LIB_CULORI_STUB, type: 'sourceFile' }
    }
    // The stub's own culori/src/* modules are not in culori's `exports` map.
    if (
      platform === 'web' &&
      moduleName.startsWith('culori/src/') &&
      context.originModulePath === PDF_LIB_CULORI_STUB
    ) {
      return {
        filePath: path.join(CULORI_DIR, moduleName.slice('culori/'.length)),
        type: 'sourceFile',
      }
    }
    if (
      platform === 'web' &&
      moduleName === 'entities' &&
      isSanitizeSerializerOrigin(context.originModulePath, SANITIZE_DOM_SERIALIZER.serializer)
    ) {
      return { filePath: SANITIZE_DOM_SERIALIZER.escape, type: 'sourceFile' }
    }
    // #2389: sanitize-html loads postcss only to parse style attributes; the
    // app filters style itself, so sanitize-html's own import gets a stub.
    if (
      platform === 'web' &&
      moduleName === 'postcss' &&
      SANITIZE_HTML_SOURCE_DIR_RE.test(context.originModulePath || '')
    ) {
      return {
        filePath: path.resolve(__dirname, 'metro-stubs/sanitize-html-postcss.js'),
        type: 'sourceFile',
      }
    }
    // #2738: react-native-web держит свою копию normalize-colors 0.74, а expo-router —
    // корневую 0.88, и обе ехали в eager entry (7.3 + 7.7 KB raw). У пакета один
    // CommonJS-экспорт `normalizeColor`, 0.88 — надмножество 0.74 (добавлен разбор
    // современного синтаксиса), поэтому web берёт одну корневую копию.
    if (platform === 'web' && !isWebServerEnvironment && context.dev === false) {
      if (moduleName === 'html-entities' && isHtmlEntitiesWebImporter(context.originModulePath)) {
        return { filePath: HTML_ENTITIES_WEB_STUB, type: 'sourceFile' }
      }
      if (moduleName === 'entities/decode' && context.originModulePath === HTML_ENTITIES_WEB_STUB) {
        return { filePath: require.resolve('entities/decode'), type: 'sourceFile' }
      }
    }
    if (platform === 'web' && WEB_SINGLE_COPY_PACKAGES.has(moduleName)) {
      return { filePath: WEB_SINGLE_COPY_PACKAGES.get(moduleName), type: 'sourceFile' }
    }
    if (platform === 'web' && moduleName === 'quill/dist/quill.snow.css') {
      return orig(context, moduleName, platform)
    }
    if (platform === 'web' && (moduleName === './global.css' || moduleName.endsWith('/global.css'))) {
      return orig(context, moduleName, platform)
    }
    if (platform === 'web' && moduleName.endsWith('.css')) {
      return {
        filePath: path.resolve(__dirname, 'metro-stubs/empty.js'),
        type: 'sourceFile',
      }
    }
    const resolved = orig(context, moduleName, platform)
    if (
      platform === 'web' &&
      context.dev === false &&
      process.env.NODE_ENV !== 'test' &&
      resolved.type === 'sourceFile' &&
      DEV_FIXTURE_PATHS.has(resolved.filePath)
    ) {
      return {
        filePath: path.resolve(__dirname, 'metro-stubs/dev-fixtures.production.js'),
        type: 'sourceFile',
      }
    }
    return resolved
  }
})(config.resolver.resolveRequest)

	config.server = {
	  ...config.server,
    // QA browser audits navigate many routes quickly. Forwarding every browser
    // console event through Metro can crash Expo's V8 console task on Node 20.
    forwardClientLogs: false,
	  enhanceMiddleware: (middleware) => {
	    const baseMiddleware =
	      typeof previousEnhanceMiddleware === 'function'
	        ? previousEnhanceMiddleware(middleware)
	        : middleware

	    const isPrematureCloseError = (err) => {
	      const code = err && err.code
	      const message = String(err && err.message ? err.message : '')
	      return (
	        code === 'ERR_STREAM_PREMATURE_CLOSE' ||
	        code === 'ERR_STREAM_UNABLE_TO_PIPE' ||
	        code === 'ECONNRESET' ||
	        /premature close/i.test(message) ||
	        /closed or destroyed stream/i.test(message)
	      )
	    }

	    const publicRoot = path.resolve(__dirname, 'public')
      const projectAssetsRoot = path.resolve(__dirname, 'assets')
	    const mimeByExt = {
	      '.ico': 'image/x-icon',
	      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.json': 'application/json; charset=utf-8',
      '.txt': 'text/plain; charset=utf-8',
    }

	    return (req, res, next) => {
	      try {
	        // Avoid noisy "Premature close" crashes/logs when the browser aborts requests
	        // (common during reloads, HMR, and when static rendering spins up/shuts down).
	        const swallowPrematureClose = (err) => {
	          if (err && isPrematureCloseError(err)) return
	          if (!err) return
	          console.error('[Metro middleware] Stream error:', err)
	        }

	        // Ensure no unhandled 'error' events surface from req/res streams.
	        req.on('error', swallowPrematureClose)
	        res.on('error', swallowPrematureClose)

	        let url = typeof req.url === 'string' ? req.url : ''
	        let pathname = url.split('?')[0] || ''
	        const search = url.includes('?') ? url.slice(url.indexOf('?')) : ''

        // Metro/Expo asset URLs may include a content hash in the filename, e.g.
        //   /assets/.../Feather.<hash>.ttf
        // but the dev server can expose the on-disk asset as:
        //   /assets/.../Feather.ttf
        // Rewrite the request to keep dev stable and avoid 404s for icon fonts.
        const hashedAssetMatch = pathname.match(
          /^\/assets\/(.+)\.([0-9a-f]{32})\.(ttf|otf|woff2?|eot)$/i
        )
        if (hashedAssetMatch) {
          const unhashedPath = `/assets/${hashedAssetMatch[1]}.${hashedAssetMatch[3]}`
          pathname = unhashedPath
          url = unhashedPath + search
          req.url = url
        }

        // Backward compatibility for legacy static URLs used outside Metro:
        // /icons/* should resolve to /assets/icons/* in local dev as well.
        if (pathname.startsWith('/icons/')) {
          pathname = `/assets${pathname}`
          url = pathname + search
          req.url = url
        }

	        // CORS proxy for API requests.
	        // Important: do not proxy Metro async chunks like /api/*.bundle,
	        // otherwise dynamic imports from "@/api/*" break with 404.
	        const isMetroModuleAsset = /\.bundle$|\.map$/i.test(pathname)
	        // `/ai/*` — служба metravel-assist (#2459): same-origin, как на проде за nginx.
	        const isAiAssistRequest = pathname.startsWith('/ai/')
	        if ((pathname.startsWith('/api/') || isAiAssistRequest) && !isMetroModuleAsset) {
          const configuredApiHost = isAiAssistRequest
            ? String(process.env.AI_PICKS_DEV_PROXY_TARGET || DEFAULT_DEV_AI_ASSIST_HOST).trim()
            : String(process.env.EXPO_PUBLIC_API_URL || '').trim()
          const apiHost = isAiAssistRequest
            ? configuredApiHost
            : isSameLocalOrigin(configuredApiHost, req.headers.host)
              ? DEFAULT_DEV_API_HOST
              : configuredApiHost || DEFAULT_DEV_API_HOST
          if (configuredApiHost && apiHost !== configuredApiHost) {
            console.warn(
              `[Metro CORS Proxy] Ignoring self-proxy EXPO_PUBLIC_API_URL=${configuredApiHost}; using ${apiHost} instead.`
            )
          }
          const targetUrl = `${apiHost}${url}`;

          // Use node's http/https module for proxying
          const http = require('http');
          const https = require('https');
          const urlModule = require('url');
          const parsedUrl = urlModule.parse(targetUrl);
          const protocol = parsedUrl.protocol === 'https:' ? https : http;

	          const proxyReq = protocol.request(
	            {
              hostname: parsedUrl.hostname,
              port: parsedUrl.port,
              path: parsedUrl.path,
              method: req.method,
              headers: {
                ...req.headers,
                host: parsedUrl.hostname,
              },
	            },
	            (proxyRes) => {
              if (res.writableEnded || res.destroyed) {
                if (!proxyReq.destroyed) proxyReq.destroy()
                if (!proxyRes.destroyed) proxyRes.destroy()
                return
              }

              // Add CORS headers
              res.setHeader('Access-Control-Allow-Origin', '*');
              res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
              res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

	              // Copy status and headers from proxy response
	              res.statusCode = proxyRes.statusCode || 200;
	              Object.keys(proxyRes.headers).forEach((key) => {
	                const value = proxyRes.headers[key];
	                if (value && key.toLowerCase() !== 'transfer-encoding') {
	                  res.setHeader(key, value);
	                }
	              });

	              // If the client disconnects before the response is fully written,
                // stop upstream streams. Do not destroy completed responses.
	              res.on('close', () => {
                  if (res.writableEnded) return
                  if (!proxyReq.destroyed) proxyReq.destroy()
                  if (!proxyRes.destroyed) proxyRes.destroy()
	              })

	              proxyRes.on('aborted', () => {
	                proxyReq.destroy()
	              })

	              // Pipe response (handle premature close gracefully)
                if (res.writableEnded || res.destroyed) {
                  if (!proxyReq.destroyed) proxyReq.destroy()
                  if (!proxyRes.destroyed) proxyRes.destroy()
                  return
                }

	              pipeline(proxyRes, res, (err) => {
	                if (err && !isPrematureCloseError(err)) {
	                  console.error('[Metro CORS Proxy] Response pipeline error:', err)
	                }
	              })
	            }
		          );

		          proxyReq.on('error', (err) => {
		            if (isPrematureCloseError(err) || res.writableEnded || res.destroyed) return
		            console.error('[Metro CORS Proxy] Error:', err)
		            if (!res.headersSent) res.statusCode = 502
		            res.end('Bad Gateway')
		          })

          // Handle OPTIONS preflight
          if (req.method === 'OPTIONS') {
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
            res.statusCode = 204;
            res.end();
            return;
          }

	          // Pipe request body
	          pipeline(req, proxyReq, (err) => {
	            if (err && !isPrematureCloseError(err)) {
	              console.error('[Metro CORS Proxy] Request pipeline error:', err)
	            }
	          })
	          return;
	        }

        // Serve static files from public/
        const shouldServe =
          pathname === '/manifest.json' ||
          pathname === '/icon.svg' ||
          pathname === '/robots.txt' ||
          pathname.startsWith('/assets/') ||
          pathname === '/favicon.ico' ||
          pathname.startsWith('/favicon-') ||
          pathname.startsWith('/apple-touch-icon')

	        if (shouldServe) {
	          const relative = pathname.replace(/^\/+/, '')
	          const filePath = path.resolve(publicRoot, relative)
	          const safeRoot = publicRoot.endsWith(path.sep) ? publicRoot : publicRoot + path.sep
            const fallbackAssetRelative = relative.startsWith('assets/')
              ? relative.slice('assets/'.length)
              : relative
            const fallbackAssetPath = path.resolve(projectAssetsRoot, fallbackAssetRelative)
            const safeAssetsRoot = projectAssetsRoot.endsWith(path.sep)
              ? projectAssetsRoot
              : projectAssetsRoot + path.sep

            const chosenPath =
              filePath.startsWith(safeRoot) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()
                ? filePath
                : fallbackAssetPath.startsWith(safeAssetsRoot) &&
                    fs.existsSync(fallbackAssetPath) &&
                    fs.statSync(fallbackAssetPath).isFile()
                  ? fallbackAssetPath
                  : null

	          if (chosenPath) {
	            const ext = path.extname(chosenPath).toLowerCase()
	            res.setHeader('Content-Type', mimeByExt[ext] || 'application/octet-stream')
	            const stream = fs.createReadStream(chosenPath)
	            res.on('close', () => stream.destroy())
	            pipeline(stream, res, (err) => {
	              if (err && !isPrematureCloseError(err)) {
	                console.error('[Metro middleware] Static pipeline error:', err)
	              }
	            })
	            return
	          }
	        }
	      } catch (err) {
	        console.error('[Metro middleware] Error:', err);
	      }

      return baseMiddleware(req, res, next)
    }
  },
}

// PERF-014: non-invasive bundle composition probe. Gated by ANALYZE_BUNDLE=1.
// experimentalSerializerHook does NOT change emitted output; it only reads the
// module graph and dumps per-module transformed sizes for offline aggregation by
// package. Zero-cost unless the env var is set.
//
// #1178: раньше дампы писались в `os.tmpdir()`, и в прод-сборке они не доживали до
// гейта. `build-web-prod.js` вызывает `build-web-safe.js` с `-c`, а тот на clear-флаг
// подменяет дочернему процессу `TMPDIR`/`TMP`/`TEMP` на
// `<repo>/.tmp/expo-export/run-*` и удаляет этот каталог по завершении сборки. То
// есть `os.tmpdir()` внутри Metro указывал в изолированный каталог, дампы туда
// исправно писались — и стирались вместе с ним. Снаружи
// `guard-eager-web-bundle.js` смотрел в обычный tmpdir и не находил ничего.
//
// Поэтому каталог теперь задаётся явно и не зависит от изоляции TMPDIR. Тот же
// дефолт продублирован в гейте; переопределяется `METRO_DUMP_DIR`.
if (process.env.ANALYZE_BUNDLE === '1') {
  const dumpDir = process.env.METRO_DUMP_DIR || path.join(__dirname, '.codex-temp', 'metro-analyze')
  config.serializer = {
    ...config.serializer,
    experimentalSerializerHook: (graph) => {
      try {
        if (!graph || !graph.dependencies || typeof graph.dependencies.forEach !== 'function') return
        const mods = []
        graph.dependencies.forEach((m, p) => {
          let size = 0
          if (m && Array.isArray(m.output)) {
            for (const o of m.output) {
              const code = o && o.data && o.data.code
              if (typeof code === 'string') size += code.length
            }
          }
          // Sync (non-dynamic-import) dependency edges, to reconstruct the eager
          // (entry + __common) set via BFS offline.
          const syncDeps = []
          // #1148: и async-рёбра — точки, с которых Metro начинает отдельный чанк.
          // Без них по дампу нельзя посчитать, что попало в `__common`: туда уходит
          // код, достижимый из ДВУХ и более async-корней, а eager-набор (только
          // синхронные рёбра от entry) — это лишь ~1 МБ из 5 МБ чанка. Четвёртым
          // элементом кортежа, чтобы старые читатели дампа (`[p, s, sd]`) не сломались.
          const asyncDeps = []
          if (m && m.dependencies && typeof m.dependencies.forEach === 'function') {
            m.dependencies.forEach((dep) => {
              const asyncType =
                dep && dep.data && dep.data.data ? dep.data.data.asyncType : undefined
              const abs = dep && dep.absolutePath
              if (!abs) return
              if (asyncType) asyncDeps.push(abs)
              else syncDeps.push(abs)
            })
          }
          mods.push([p, size, syncDeps, asyncDeps])
        })
        const entry = graph.entryPoints ? Array.from(graph.entryPoints).join(',') : 'unknown'
        fs.mkdirSync(dumpDir, { recursive: true })
        const fname = path.join(dumpDir, `metro-analyze-${process.pid}-${mods.length}.json`)
        fs.writeFileSync(fname, JSON.stringify({ entry, count: mods.length, mods }))
      } catch (e) {
        console.error('[ANALYZE_BUNDLE] hook error:', e && e.message)
      }
    },
  }
}

// #2741: the web export uses Expo's granular chunk planner, and our pass merges
// its shared groups by delivery routes (ROUTE-BUNDLE-001). Both keys are read by
// the project extension patch in patches/@expo+metro-config; native and dev bundles are
// never granular (withExpoSerializers gates it on a non-lazy web client export).
const { mergeGranularChunkPlan } = require('./scripts/lib/granularChunkMerge')
const { prepareWebChunkMetadata } = require('./scripts/lib/webChunkMetadataCodec')
// #2982: each platform's client gets its own id counter instead of sharing one
// with the concurrently serialized server bundles — otherwise ids follow
// serializer timing and a warm or cold transform cache yields different chunks
// for one sha. Server bundles keep one shared counter.
// EXPO_USE_METRO_REQUIRE keeps Expo's path-based factory.
const { createScopedNumericModuleIdFactory } = require('./scripts/lib/scopedModuleIdFactory')
const { getGranularModuleIdPriorities } = require('./scripts/lib/granularModuleIdPriority')
const { env: expoMetroEnv } = require('@expo/metro-config/build/env')
config.serializer = {
  ...config.serializer,
  ...(expoMetroEnv.EXPO_USE_METRO_REQUIRE ? {} : {
    createModuleIdFactory: createScopedNumericModuleIdFactory,
    unstable_getGranularModuleIdPriorities: getGranularModuleIdPriorities,
  }),
  unstable_granularWebExport: true,
  unstable_mergeGranularChunkPlan: mergeGranularChunkPlan,
  unstable_prepareWebChunkMetadata: prepareWebChunkMetadata,
}

const { applyWebBuildMinifier } = require('./scripts/lib/webMinifierConfig')
config.transformer = applyWebBuildMinifier(config.transformer)

module.exports = config

/**
 * scripts/lib/prodLoadBudget.js
 * Общий бюджет нагрузки операторских проверок на прод (#3160).
 *
 * Прод — один vCPU: SSR-рендер страниц, gunicorn API и nginx делят одно ядро.
 * Проверка, которая открывает больше параллельных запросов, чем ядро способно
 * обслужить, не ускоряется — она удлиняет очередь. Живые посетители и
 * Googlebot стоят в той же очереди, а сама проверка ловит 503 собственной
 * нагрузки.
 *
 * Потолок задаётся здесь, по классу запроса, а не числом в каждом скрипте:
 * так пост-деплойные проверки (`post-deploy-seo-check`, `post-deploy-media-check`,
 * `audit-article-body-media`) не могут разойтись, а флаг `--concurrency` не
 * поднимает нагрузку на прод выше бюджета. Для dev/локальных origin флаг
 * действует как есть.
 */

const PRODUCTION_HOSTS = new Set(['metravel.by', 'www.metravel.by'])

const PROD_LOAD_CEILINGS = Object.freeze({
  // Страница с SSR-рендером. Замер 09.11.2026 на 30 холодных статьях:
  // 3 потока — 4,7 с, p90 1,1 с; 12 потоков — 4,8 с, p90 4,1 с. Пропускная
  // способность та же, растёт только очередь; сразу после выката холодный
  // рендерер упирал очередь из 12 в `proxy_read_timeout 15s` nginx, и статьи
  // отдавались 503 (49 таймаутов 03–08.11.2026, UA пост-деплойной проверки).
  page: 3,
  // API и медиа-трансформации. На 8 прод отвечал 503 `capacity-rejected`
  // (замер 2026-08-05); 4 — проверенный потолок медиа-проверок.
  api: 4,
})

// --- Общий бюджет на машину (#5229) -----------------------------------------
// Числа читает журнал `prodLoadLedger.js`: он один на все worktree, поэтому
// предел общий для всех одновременно идущих скриптов, а не для каждого.

/**
 * Скользящий час, запросов. Один выкат — около 1 050 (аудит тел статей 466
 * деталей + 392 HEAD, медиа-проверка ~95, SEO ~35, сторож ~42, живые проверки).
 * Фону отдано 6 000, поэтому выкату всегда остаётся не меньше 4 000 — три
 * полных комплекта проверок в час даже при выбранной доле фона.
 */
const PROD_LOAD_HOURLY = Object.freeze({ total: 10000, background: 6000 })

/**
 * Минимальный шаг между стартами, мс: `deploy` — проверки выката, `background` —
 * всё остальное. API и страницы выката держат прежние 8 запросов/с (#1966).
 * Готовая производная картинки отдаётся nginx из кэша, поэтому её шаг короче;
 * холодную сдерживает PROD_COLD_MEDIA.
 */
const PROD_LOAD_INTERVAL_MS = Object.freeze({
  deploy: Object.freeze({ page: 125, media: 50 }),
  background: Object.freeze({ page: 250, media: 250 }),
})

/**
 * Картинки: не больше двух запросов в полёте на всю машину. Холодную генерацию
 * заранее не отличить, её видно по времени: ответ дольше `slowMs` останавливает
 * следующие запросы картинок на `pauseMs`. Замер 22.12.2026: медиана холодной
 * генерации под обходом 3,7 с, p95 9,8 с.
 */
const PROD_COLD_MEDIA = Object.freeze({ maxInFlight: 2, slowMs: 1000, pauseMs: 1000, leaseMs: 90000 })

/**
 * Тяжёлый обход — процесс, сделавший больше `heavyAfter` запросов. Он обязан
 * держать единственное место обходчика. Держатель без запросов дольше `idleMs`
 * место теряет. Проверка выката ждёт место или бюджет не дольше `deployWaitMs`.
 */
const PROD_CRAWL = Object.freeze({ heavyAfter: 100, idleMs: 120000, deployWaitMs: 60000 })

/** Прод ли это: потолок применяется только к нему. */
function isProductionOrigin(origin) {
  try {
    return PRODUCTION_HOSTS.has(new URL(String(origin)).hostname.toLowerCase())
  } catch {
    return false
  }
}

/**
 * Параллельность запросов класса `kind` к `origin`: запрошенное число, но для
 * прода не выше потолка класса.
 *
 * @param {string} origin
 * @param {number} requested
 * @param {'page' | 'api'} kind
 */
function prodSafeConcurrency(origin, requested, kind) {
  const ceiling = PROD_LOAD_CEILINGS[kind]
  if (!ceiling) throw new Error(`prodLoadBudget: unknown request kind "${kind}"`)
  const parsed = Math.floor(Number(requested))
  const value = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1
  return isProductionOrigin(origin) ? Math.min(value, ceiling) : value
}

module.exports = {
  PROD_COLD_MEDIA,
  PROD_CRAWL,
  PROD_LOAD_CEILINGS,
  PROD_LOAD_HOURLY,
  PROD_LOAD_INTERVAL_MS,
  isProductionOrigin,
  prodSafeConcurrency,
}

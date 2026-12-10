/**
 * Generates the inline analytics script for Yandex Metrika and Google Analytics.
 * Extracted from app/+html.tsx so that Jest tests can import it without
 * pulling in the full +html.tsx file (which contains String.raw templates
 * that confuse babel's TypeScript parser).
 */
import { SECRET_LINK_QUERY_PARAMS } from '@/utils/secretLinkRoutes';
import { ANALYTICS_ORIGINS } from '@/utils/webResourceHints';
import { serializeForInlineScript } from '@/utils/webViewBridge';

/**
 * Служебные входы, которые не staff на бэкенде, но и не читатели (#3506).
 * Совпадает с `EXCLUDED_USER_IDS` серверной воронки `scripts/quest-funnel.js` —
 * равенство держит analyticsInlineScript.test.ts.
 */
export const SERVICE_ACCOUNT_USER_IDS: readonly number[] = [120];

/**
 * Пометка вкладки в sessionStorage; `clearAnalyticsIdentity`
 * (`utils/analyticsContext.ts`) стирает её при отзыве согласия.
 */
export const INTERNAL_TRAFFIC_SESSION_KEY = 'metravel_traffic_internal_v1';

export const getAnalyticsInlineScript = (metrikaId: number, gaId: string) => {
  const metrikaWebvisorEnabled =
    String(process.env.EXPO_PUBLIC_YANDEX_WEBVISOR || '').toLowerCase() ===
    'true';
  if (!metrikaId && !gaId) {
    return String.raw`(function(){
  // Analytics disabled: missing both EXPO_PUBLIC_METRIKA_ID and EXPO_PUBLIC_GOOGLE_GA4
})();`;
  }
  return String.raw`
(function(){
  var host = window.location.hostname;
  var isProdHost = host === 'metravel.by' || host === 'www.metravel.by';
  if (!isProdHost) return;

  // #2192: под web-автоматизацией (наши приёмочные пробы) счётчики не стартуют
  // никаким путём. То же выражение, что isWebAutomationNavigator в
  // utils/isWebAutomation.ts — пару держит analyticsInlineScript.test.ts.
  var IS_WEB_AUTOMATION = !!(window.navigator && window.navigator.webdriver);

  var CONSENT_KEY = 'metravel_consent_v1';
  var HAS_METRIKA = ${metrikaId ? 'true' : 'false'};
  var HAS_GA = ${gaId ? 'true' : 'false'};
  var GA_ID = '${gaId || ''}';
  var METRIKA_WEBVISOR_ENABLED = ${metrikaWebvisorEnabled ? 'true' : 'false'};
  
  if (HAS_METRIKA) window.__metravelMetrikaId = ${metrikaId || 0};
  if (HAS_GA) window.__metravelGaId = GA_ID;

  function readConsent(){
    try {
      var raw = window.localStorage.getItem(CONSENT_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;
      if (!data.necessary) return null;
      // Opt-in model: missing analytics flag means "not granted".
      var analytics = (typeof data.analytics === 'boolean') ? data.analytics : false;
      return { necessary: !!data.necessary, analytics: !!analytics };
    } catch (e) {
      return null;
    }
  }

  function isAnalyticsAllowed(){
    // Opt-in model:
    // - no saved consent -> do not load analytics
    // - analytics=true -> allow tracking
    var c = readConsent();
    if (!c) return false;
    return !!c.analytics;
  }

  // #3506: внутренний визит — наша приёмка (utm_campaign=test на входе) или
  // staff: суперпользователь либо служебный вход (ключи профиля isSuperuser и
  // userId, которые stores/authStore.ts держит в localStorage только вошедшему).
  // Правила живут только здесь: бандл (utils/analytics.ts) спрашивает
  // window.metravelTrafficType() при доставке события и в стартовый граф их не
  // тянет. Только при согласии; признак держится до конца вкладки. Пометка
  // уходит в gtag('set') до config и в параметр визита Метрики, поэтому её
  // получают и page_view, и автоматические события GA4.
  var INTERNAL_KEY = ${serializeForInlineScript(INTERNAL_TRAFFIC_SESSION_KEY)};
  var SERVICE_USER_IDS = ${serializeForInlineScript(SERVICE_ACCOUNT_USER_IDS.map(String))};

  function readStorage(kind, key){
    try { return String(window[kind].getItem(key) || ''); } catch(_e) { return ''; }
  }

  // #3562: в Метрике параметр есть у каждого визита — internal или external.
  // Конструктор сегментов Метрики не умеет «ни один параметр визита не равен
  // internal»: отрицание в дереве параметров срабатывает, если у визита есть
  // любой другой параметр, а визиты без параметров выпадают. Явное external
  // делает сегмент «traffic_type = external» точным. В GA4 external не уходит:
  // фильтр данных исключает только internal, бандл получает ''.
  function markMetrikaExternal(){
    if (HAS_METRIKA && window.__metravelMetrikaReady && window.ym && !window.__metravelYmExternal) {
      window.ym(${metrikaId || 0}, 'params', { traffic_type: 'external' });
      window.__metravelYmExternal = true;
    }
  }

  function trafficType(){
    try {
      if (!isAnalyticsAllowed()) return '';
      if (!window.__metravelInternal) {
        var campaign = '';
        try { campaign = new URL(entryUrl).searchParams.get('utm_campaign') || ''; } catch(_e) {}
        var userId = readStorage('localStorage', 'userId').trim();
        if (readStorage('sessionStorage', INTERNAL_KEY) !== '1' &&
          campaign.trim().toLowerCase() !== 'test' &&
          !(userId && (readStorage('localStorage', 'isSuperuser') === 'true' || SERVICE_USER_IDS.indexOf(userId) !== -1))) {
          markMetrikaExternal();
          return '';
        }
        window.__metravelInternal = true;
        try { window.sessionStorage.setItem(INTERNAL_KEY, '1'); } catch(_e) {}
      }
      var marker = { traffic_type: 'internal' };
      if (window.gtag && !window.__metravelGaInternal) {
        window.gtag('set', marker);
        window.__metravelGaInternal = true;
      }
      if (HAS_METRIKA && window.__metravelMetrikaReady && window.ym && !window.__metravelYmInternal) {
        window.ym(${metrikaId || 0}, 'params', marker);
        window.__metravelYmInternal = true;
      }
      return 'internal';
    } catch(_e) { return ''; }
  }

  window.metravelTrafficType = trafficType;

  function bootstrapGa(){
    if (!HAS_GA || !GA_ID) return;
    // Respect explicit user opt-out.
    if (!isAnalyticsAllowed()) {
      try { window['ga-disable-' + GA_ID] = true; } catch(_e) {}
      return;
    }

    if (window.__metravelGaBootstrapped) return;
    window.__metravelGaBootstrapped = true;

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function(){
      window.dataLayer.push(arguments);
    };
    window.gtag('js', new Date());
    // Seed acquisition before config, without pinning per-stream page fields
    // above later SPA set updates used by automatic engagement events.
    window.gtag('set', { page_location: entryUrl, page_referrer: entryReferrer });
    // Пометка внутреннего визита — до config и первого page_view (#3506).
    trafficType();
    // We send page_view manually in trackPage() for SPA navigation,
    // so disable GA automatic page_view to avoid duplicates.
    // (transport_type:'beacon' is the GA4 default; do not pass it explicitly.)
    // #2135: analytics only, no advertising — no Google Signals (cross-device
    // ad data) and no ad personalization, regardless of the property settings.
    window.gtag('config', GA_ID, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false
    });
    window['ga-disable-' + GA_ID] = false;
    // Establish acquisition from the landing page before queued product events
    // can flush. SPA history may already have changed while consent was pending.
    trackGaPage(entryUrl);
    trackPage();
    try { window.dispatchEvent(new CustomEvent('metravel:analytics-ready')); } catch(_e) {}

    var ga = document.createElement('script');
    ga.async = true;
    ga.defer = true;
    ga.src = '${ANALYTICS_ORIGINS.gtag}/gtag/js?id=' + encodeURIComponent(GA_ID);
    document.head.appendChild(ga);
  }

  function ensureYmStub(){
    if (typeof window.ym === 'function' && window.ym.a) return;
    var existingYm = window.ym;
    window.ym = function(){
      (window.ym.a = window.ym.a || []).push(arguments);
      if (typeof existingYm === 'function' && !existingYm.a) {
        try { existingYm.apply(window, arguments); } catch(_e) {}
      }
    };
    window.ym.a = window.ym.a || [];
    window.ym.l = 1 * new Date();
  }

  function initMetrika(){
    if (!HAS_METRIKA || !window.ym || window.__metravelMetrikaInited) return;
    window.__metravelMetrikaInited = true;
    window.__metravelMetrikaReady = true;
    window.__metravelMetrikaFailed = false;
    window.ym(${metrikaId || 0}, "init", {
      clickmap: true,
      trackLinks: true,
      accurateTrackBounce: true,
      webvisor: METRIKA_WEBVISOR_ENABLED,
      defer: true,
      triggerEvent: true,
    });
    trafficType();
    try { window.dispatchEvent(new CustomEvent('metravel:analytics-ready')); } catch(_e) {}
  }

  function bootstrapMetrika(){
    if (!HAS_METRIKA) return;
    if (window.__metravelMetrikaInited) return;
    if (window.__metravelMetrikaLoading) return;
    if (window.__metravelMetrikaFailed) return;

    window.__metravelMetrikaLoading = true;
    ensureYmStub();

    var existingScript = document.querySelector && document.querySelector('script[data-metravel-metrika]');
    if (existingScript) {
      return;
    }

    var metrikaScript = document.createElement('script');
    metrikaScript.async = true;
    metrikaScript.defer = true;
    metrikaScript.src = '${ANALYTICS_ORIGINS.metrika}/metrika/tag.js';
    try { metrikaScript.setAttribute('data-metravel-metrika', '1'); } catch(_e) {}

    metrikaScript.onload = function(){
      window.__metravelMetrikaLoading = false;
      initMetrika();
      // Each provider has its own delivery state: a late Metrika load must not
      // duplicate the initial GA page_view.
      trackPage();
    };

    metrikaScript.onerror = function(){
      window.__metravelMetrikaLoading = false;
      window.__metravelMetrikaFailed = true;
      try { window.dispatchEvent(new CustomEvent('metravel:analytics-ready')); } catch(_e) {}
    };

    if (document.head) {
      document.head.appendChild(metrikaScript);
    } else if (document.documentElement) {
      document.documentElement.appendChild(metrikaScript);
    } else {
      window.__metravelMetrikaLoading = false;
      window.__metravelMetrikaFailed = true;
      try { window.dispatchEvent(new CustomEvent('metravel:analytics-ready')); } catch(_e) {}
    }
  }

  // Secrets from e-mail links (?token=, ?hash=, ?password_reset_token=) must never
  // reach Metrika/GA4: the list comes from utils/secretLinkRoutes.js (#2121).
  var SECRET_QUERY_PARAMS = ${serializeForInlineScript(SECRET_LINK_QUERY_PARAMS)};
  function stripSecretParams(value){
    var s = String(value || '');
    var hashIndex = s.indexOf('#');
    var fragment = hashIndex >= 0 ? s.slice(hashIndex) : '';
    if (hashIndex >= 0) s = s.slice(0, hashIndex);
    var queryIndex = s.indexOf('?');
    if (queryIndex < 0) return s + fragment;
    var parts = s.slice(queryIndex + 1).split('&');
    var kept = [];
    for (var i = 0; i < parts.length; i++) {
      var name = parts[i].split('=')[0];
      try { name = decodeURIComponent(name.replace(/\+/g, ' ')); } catch(_e) {}
      if (SECRET_QUERY_PARAMS.indexOf(name) === -1) kept.push(parts[i]);
    }
    return s.slice(0, queryIndex) + (kept.length ? '?' + kept.join('&') : '') + fragment;
  }

  // In-memory and sanitized only; no analytics storage or request before opt-in.
  var entryUrl = stripSecretParams(window.location.href);
  var entryReferrer = stripSecretParams(document.referrer);

  function trackGaPage(url){
    if (!HAS_GA || !GA_ID || !window.gtag || !isAnalyticsAllowed() || window['ga-disable-' + GA_ID]) return;
    if (window.__metravelGaLastTrackedUrl === url) return;
    var prev = window.__metravelGaLastTrackedUrl || entryReferrer;
    var parsed = new URL(url);
    window.gtag('set', { page_location: url, page_referrer: prev });
    window.gtag('event', 'page_view', {
      page_title: document.title,
      page_location: url,
      page_path: parsed.pathname + parsed.search,
      page_referrer: prev
    });
    window.__metravelGaLastTrackedUrl = url;
  }

  // Third-party tags read document.location on their own (Metrika watch and
  // clickmap, GA4 enhanced measurement such as scroll), so stripping our own hits
  // is not enough (#2121 prod acceptance). While the address bar carries an
  // e-mail-link secret the tags are not loaded at all; they start on the first
  // clean URL of the session. Once loaded they cannot be paused (tag.js reads
  // disableYaCounter only at init), so the secret must never come back to the
  // address bar: screens consume it via hooks/useSecretLinkParam, which removes
  // it from the URL with a replace right after landing (#2145).
  function hasSecretParams(value){
    var s = String(value || '');
    return stripSecretParams(s) !== s;
  }

  function trackPage(){
    try {
      if (!isAnalyticsAllowed() || IS_WEB_AUTOMATION) return;
      if (window.__metravelAnalyticsHeldBySecret) {
        if (!hasSecretParams(window.location.href)) loadAnalytics();
        return;
      }
      // Staff мог войти посреди сессии: пометка до следующего хита (#3506).
      trafficType();
      var url = stripSecretParams(window.location.href);
      // For SPA navigations report the previous in-app URL as referer,
      // so Metrika/GA4 reports show the real funnel between pages.
      // For the very first hit fall back to document.referrer (external entry).
      var prev = window.__metravelMetrikaLastTrackedUrl || entryReferrer;
      if (HAS_METRIKA && window.__metravelMetrikaReady && window.ym && window.__metravelMetrikaLastTrackedUrl !== url) {
        // #3562: признак едет с каждым хитом, а не только разово на страницу:
        // хит после 30 минут простоя вкладки открывает в Метрике новый визит,
        // и без параметра он выпал бы из сегмента «traffic_type › external».
        window.ym(${metrikaId || 0}, 'hit', url, {
          title: document.title,
          referer: prev,
          params: { traffic_type: window.__metravelInternal ? 'internal' : 'external' }
        });
        window.__metravelMetrikaLastTrackedUrl = url;
      }
      trackGaPage(url);
    } catch(_){}
  }

  // Патчим history (SPA pageviews)
  (function patchHistory(){
    try {
      var _ps = window.history && window.history.pushState;
      var _rs = window.history && window.history.replaceState;
      if (_ps && _rs) {
        window.history.pushState = function(){ var r=_ps.apply(this, arguments); trackPage(); return r; };
        window.history.replaceState = function(){ var r=_rs.apply(this, arguments); trackPage(); return r; };
      }
      window.addEventListener('popstate', trackPage);
    } catch(_e) {}
  })();

  // Отложенная загрузка аналитики после idle (Metрика + гарантированный первичный page_view)
  function loadAnalytics() {
    if (!isAnalyticsAllowed()) return;
    if (window.__metravelAnalyticsLoaded) return;
    // Единственное узкое место для всех входов: таймер, взаимодействие, уход со
    // страницы, баннер согласия, настройки cookie и события utils/analytics.ts.
    if (IS_WEB_AUTOMATION) {
      window.__metravelAnalyticsHeldByAutomation = true;
      return;
    }
    if (hasSecretParams(window.location.href)) {
      window.__metravelAnalyticsHeldBySecret = true;
      return;
    }
    window.__metravelAnalyticsHeldBySecret = false;
    window.__metravelAnalyticsLoaded = true;

    // GA bootstrap (may be skipped if explicitly disabled)
    bootstrapGa();

    if (HAS_METRIKA) bootstrapMetrika();

    // Первичный хит после загрузки / после принятия баннера
    try {
      if (document.readyState === 'complete') setTimeout(trackPage, 0);
      else window.addEventListener('load', function(){ setTimeout(trackPage, 0); }, { once:true });
    } catch(_e) {}
  }

  // Делаем функцию доступной глобально для React-баннера
  window.metravelLoadAnalytics = loadAnalytics;

  // Synchronously set GA opt-out flag if user explicitly disabled analytics.
  // This must happen before any GA script loads to prevent tracking.
  if (HAS_GA && GA_ID && !isAnalyticsAllowed()) {
    try { window['ga-disable-' + GA_ID] = true; } catch(_e) {}
  }

  function scheduleAnalyticsBootstrap() {
    var started = false;
    var fallbackTimer = null;
    var loadTimer = null;
    var events = ['pointerdown', 'keydown', 'touchstart', 'click'];
    var visibilityEvents = ['visibilitychange', 'pagehide'];

    function cleanup() {
      for (var i = 0; i < events.length; i++) {
        try { window.removeEventListener(events[i], trigger, { capture: true }); } catch (_e) {}
      }
      for (var j = 0; j < visibilityEvents.length; j++) {
        try { window.removeEventListener(visibilityEvents[j], triggerOnLeave, { capture: true }); } catch (_e2) {}
      }
      if (fallbackTimer) {
        try { clearTimeout(fallbackTimer); } catch (_e3) {}
      }
      if (loadTimer) {
        try { clearTimeout(loadTimer); } catch (_e4) {}
      }
    }

    function runDeferred() {
      if (window.requestIdleCallback) {
        window.requestIdleCallback(loadAnalytics, { timeout: 1000 });
      } else {
        setTimeout(loadAnalytics, 0);
      }
    }

    function trigger() {
      if (started) return;
      started = true;
      cleanup();
      runDeferred();
    }

    function triggerOnLeave(ev) {
      if (ev && ev.type === 'visibilitychange' && document.visibilityState && document.visibilityState !== 'hidden') {
        return;
      }
      trigger();
    }

    for (var i = 0; i < events.length; i++) {
      try { window.addEventListener(events[i], trigger, { passive: true, capture: true }); } catch (_e4) {}
    }
    for (var j = 0; j < visibilityEvents.length; j++) {
      try { window.addEventListener(visibilityEvents[j], triggerOnLeave, { capture: true }); } catch (_e5) {}
    }

    function scheduleAfterLoad() {
      // Past the Lighthouse TBT window. Interaction and page-hide still load immediately.
      loadTimer = setTimeout(trigger, 4500);
    }

    if (document.readyState === 'complete') {
      scheduleAfterLoad();
    } else {
      window.addEventListener('load', scheduleAfterLoad, { once: true });
    }

  }

  // Автозагрузка:
  // - После первого взаимодействия пользователя.
  // - Вскоре после полной загрузки страницы.
  // - Либо при уходе со страницы (visibilitychange/pagehide) для коротких сессий без кликов.
  // Это снижает влияние аналитики на LCP/TBT в initial render.
  // Под автоматизацией слушатели не навешиваются вовсе (#2192).
  if (isAnalyticsAllowed() && !IS_WEB_AUTOMATION) {
    scheduleAnalyticsBootstrap();
  }
})();
`;
};

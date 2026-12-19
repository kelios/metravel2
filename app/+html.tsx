import adventSlotCalendar from '@/data/advent/2026.json';
import { buildAdventTodaySlotScript } from '@/utils/advent/adventTodaySlot';
// app/_document.tsx
import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import React from 'react';
import { DESIGN_COLORS } from '@/constants/designSystem';
import { getSeasonalThemeBootScript } from '@/utils/seasonalThemeBootScript';
import { getAnalyticsInlineScript } from '@/utils/analyticsInlineScript';
import { ANALYTICS_ORIGINS, WEB_RESOURCE_HINTS } from '@/utils/webResourceHints';
import { stringifyJsonLd } from '@/utils/jsonLd';
import { buildCriticalCSS } from '@/utils/criticalCSSBuilder';
import { getRootVisibilityGateCss, getTravelRouteClassScript } from '@/utils/htmlShell';
import {
  getQuestCatalogRestoredSelectionCss,
  getQuestCatalogRestoredSelectionScript,
} from '@/utils/questCatalogSelection';
import { buildMapHeadBootstrapScript } from '@/utils/mapHeadBootstrap';
import { CHUNK_RELOAD_SCRIPT_ID, getChunkReloadBootstrapScript } from '@/utils/chunkReloadGuard';
import { buildUnknownCityNotFoundHydrationScript } from '@/utils/unknownCityNotFoundHydration';
import { getMapSeoDescription, getMapSeoTitle } from '@/constants/mapSeo';
import { isLikelySelfProxyApiUrl, resolveApiBaseUrl } from '@/utils/resolveApiBaseUrl';
import {
  buildTravelListPreloadUrl,
  TRAVEL_LIST_FILTER_PARAM_KEYS,
  TRAVEL_LIST_PRELOAD_GLOBAL,
  TRAVEL_LIST_PRELOAD_TIMEOUT_MS,
} from '@/utils/travelListPreload';
import { METRAVEL_SOCIAL_LINKS } from '@/constants/socialLinks';
import { PER_PAGE } from '@/components/listTravel/utils/listTravelConstants';
import { SEARCH_CATALOG_PAGE_SIZE, SEARCH_CATALOG_PAGE_PATTERN } from '@/components/listTravel/searchCatalogPage'
import { translate as i18nT } from '@/i18n'
import { getActiveLocaleDefinition } from '@/i18n/format'
import { SECRET_LINK_ROUTE_PATHS } from '@/utils/secretLinkRoutes'
import { resolveSsrCriticalCssHref } from '@/utils/ssr/criticalCss'
import { readRequestPathname } from '@/utils/ssr/requestLocale'
import { Asset } from 'expo-asset'
import Feather from '@expo/vector-icons/Feather'
import { ICON_FONT_FAMILY, buildFontDisplayPolicyScript, buildIconFontLoaderScript } from '@/utils/iconFontShell'
import { buildDeferredRichTextImagesScript } from '@/utils/richTextDeferredImagesShell'
import { HEADER_LOGO_WEB_SRC } from '@/components/layout/headerLayoutContract'
import { getLocaleBootCss, getLocaleBootScript } from '@/i18n/localeBootShell'
import { getSmartAppBannerContent } from '@/utils/mobileAppHandoff';
import { siteDefaultRobots } from '@/utils/seo';
import { serializeForInlineScript } from '@/utils/webViewBridge';

export { getAnalyticsInlineScript };

const METRIKA_ID = process.env.EXPO_PUBLIC_METRIKA_ID ? parseInt(process.env.EXPO_PUBLIC_METRIKA_ID, 10) : 0;
const GA_ID = process.env.EXPO_PUBLIC_GOOGLE_GA4 || '';
const SITE_BRAND = 'MeTravel';
const TRAVEL_HERO_PRELOAD_SCRIPT_SRC = '/travel-hero-preload-v2.js';

if (!METRIKA_ID && typeof process !== 'undefined' && process.env.NODE_ENV === 'development') {
  console.error('[Analytics] EXPO_PUBLIC_METRIKA_ID is not set. Analytics will be disabled.');
}
if (!GA_ID && typeof process !== 'undefined' && process.env.NODE_ENV === 'development') {
  console.error('[Analytics] EXPO_PUBLIC_GOOGLE_GA4 is not set. Analytics will be disabled.');
}

const getEntryPreloadScript = () => String.raw`
(function(){
  try {
    if (typeof document === 'undefined') return;
    var scripts = document.getElementsByTagName('script');
    for (var i = 0; i < scripts.length; i++) {
      var s = scripts[i];
      var src = s && s.getAttribute ? s.getAttribute('src') : '';
      if (!src) continue;
      if (src.indexOf('/_expo/static/js/web/entry-') !== -1 && src.indexOf('.js') !== -1) {
        try {
          if (!s.getAttribute('fetchPriority')) {
            s.setAttribute('fetchPriority', 'high');
          }
          if (typeof s.fetchPriority !== 'undefined') {
            s.fetchPriority = 'high';
          }
        } catch (_e) {}
        break;
      }
    }
  } catch (_e) {}
})();
`;

/**
 * #1372: прогрев первой страницы каталога `/search` до гидратации.
 *
 * Запрос строится на сборке из тех же env, что и `api/travelQueryShared`,
 * поэтому URL совпадает побайтово с тем, что потом соберёт React Query, и
 * `fetchTravels` забирает готовый `Response` вместо второго запроса.
 *
 * Скрипт не выпускается, когда база API на рантайме может разойтись со
 * сборочной — это ровно те ветки `resolveApiBaseUrl`, что смотрят на
 * `window.location` (E2E, локальный API, self-proxy dev-хост). Тогда прогрев
 * был бы лишним запросом мимо кэша, а не прогревом.
 */
const TRAVEL_LIST_PRELOAD_ENDPOINT = (() => {
  const envApiUrl = process.env.EXPO_PUBLIC_API_URL;
  const isE2E = String(process.env.EXPO_PUBLIC_E2E || '').toLowerCase() === 'true';
  const isLocalApi = String(process.env.EXPO_PUBLIC_IS_LOCAL_API || '').toLowerCase() === 'true';
  if (isE2E || isLocalApi || isLikelySelfProxyApiUrl(envApiUrl)) return '';

  return buildTravelListPreloadUrl(
    resolveApiBaseUrl({
      platformOS: 'web',
      envApiUrl,
      prodApiUrl: process.env.PROD_API_URL,
      nodeEnv: process.env.NODE_ENV,
      isE2E,
      isLocalApi,
      windowOrigin: null,
      windowHostname: null,
    }),
    PER_PAGE,
  );
})();

const TRAVEL_LIST_NUMBERED_PRELOAD = process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR === 'true';

const getTravelListPreloadScript = () => String.raw`
(function(){
  try {
    var endpoint = ${serializeForInlineScript(TRAVEL_LIST_PRELOAD_ENDPOINT)};
    if (!endpoint) return;
    var loc = window.location;
    var path = String((loc && loc.pathname) || '');
    if (path.length > 1) path = path.replace(/\/+$/, '');
    if (path !== '/search') return;
    // Фильтр, сортировка или поисковая строка в URL делают запрос другим —
    // греть дефолтный нельзя. Трекинговые параметры (utm_*, fbclid, …) на
    // запрос не влияют и прогрев не гасят.
    var params = new URLSearchParams((loc && loc.search) || '');
    var filterKeys = ${serializeForInlineScript(TRAVEL_LIST_FILTER_PARAM_KEYS)};
    for (var i = 0; i < filterKeys.length; i++) {
      if (params.has(filterKeys[i])) return;
    }
    var explicit = params.getAll('page');
    var clean = true;
    params.forEach(function(_v, key){ if (key !== 'page') clean = false; });
    if (explicit.length && (!clean || explicit.length !== 1 ||
      !new RegExp(${serializeForInlineScript(SEARCH_CATALOG_PAGE_PATTERN.source)}).test(explicit[0]))) return;

    function start(url) {
      if (window[${serializeForInlineScript(TRAVEL_LIST_PRELOAD_GLOBAL)}]) return;
      // Свой таймаут обязателен: потребитель ждёт именно этот промис, а
      // fetchWithTimeout с его LONG_TIMEOUT здесь уже не участвует. Окно то же
      // самое, поэтому обрыв не может добавить второй полный запрос поверх
      // уже потраченного времени.
      var controller = window.AbortController ? new AbortController() : null;
      var timer = setTimeout(function(){
        try { if (controller) controller.abort(); } catch (_e) {}
      }, ${TRAVEL_LIST_PRELOAD_TIMEOUT_MS});
      // credentials:'omit' повторяет getApiRequestCredentials(skipAuth) для
      // публичного каталога: с 'include' это был бы другой запрос.
      var response = fetch(url, {
        method: 'GET',
        credentials: 'omit',
        signal: controller ? controller.signal : undefined
      });
      // Отказ обрабатывает потребитель (он уйдёт на обычный запрос); здесь гасим
      // только unhandled rejection, не подменяя сам промис.
      try {
        response.then(function(){ clearTimeout(timer); }, function(){ clearTimeout(timer); });
      } catch (_e) {}
      window[${serializeForInlineScript(TRAVEL_LIST_PRELOAD_GLOBAL)}] = {
        url: url,
        startedAt: Date.now(),
        response: response
      };
    }
    if (!${TRAVEL_LIST_NUMBERED_PRELOAD} || !clean) {
      // Static documents do not have a validated numbered catalogue.
      if (!explicit.length) start(endpoint);
      return;
    }
    var page = explicit[0] || '1';
    function startFromMarker() {
      var nav = document.querySelector('nav[data-search-catalog-links]');
      if (!nav || nav.getAttribute('data-search-catalog-links') !== page) return false;
      var split = endpoint.indexOf('?');
      var query = new URLSearchParams(endpoint.slice(split + 1));
      query.set('page', page);
      query.set('perPage', ${serializeForInlineScript(String(SEARCH_CATALOG_PAGE_SIZE))});
      start(endpoint.slice(0, split + 1) + query.toString());
      return true;
    }
    if (startFromMarker()) return;
    // The marker is in the authoritative SSR response, not in the URL alone.
    // Start while HTML parses, before hydration; a degraded page one still uses
    // the existing infinite feed, while an invalid later page gets no request.
    var observer = typeof MutationObserver === 'function'
      ? new MutationObserver(function(){ if (startFromMarker()) observer.disconnect(); })
      : null;
    if (observer) observer.observe(document.documentElement, { childList: true, subtree: true });
    function settle() {
      if (observer) observer.disconnect();
      if (!startFromMarker() && page === '1') start(endpoint);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', settle, { once: true });
    else settle();
  } catch (_e) {}
})();
`;

const getTravelHeroPreloadScript = () => String.raw`
(function(){
  try {
    if (${serializeForInlineScript(process.env.NODE_ENV)} !== 'production') return;
    var path = window.location && window.location.pathname;
    if (!path || path.indexOf('/travels/') !== 0) return;
    if (window.__metravelTravelPreload && window.__metravelTravelPreload.data) return;
    if (window.__metravelTravelPreloadScriptLoaded) return;
    window.__metravelTravelPreloadScriptLoaded = true;
    // Record the URL this preload targets so SPA navigations to a *different*
    // travel don't block on this (initial-page-only) preload promise.
    try { window.__metravelTravelPreloadTargetPath = path; } catch (_e) {}
    window.__METRAVEL_API_URL__ = '';
    var s = document.createElement('script');
    s.src = ${serializeForInlineScript(TRAVEL_HERO_PRELOAD_SCRIPT_SRC)};
    s.async = true;
    try {
      s.fetchPriority = 'high';
      s.setAttribute('fetchPriority', 'high');
    } catch (_e) {}
    s.crossOrigin = 'anonymous';
    (document.head || document.body).appendChild(s);
  } catch (_e) {}
})();
`;

// Storage hardening: iOS Safari with "Block All Cookies" / strong tracking
// prevention throws SecurityError on accessing window.localStorage, and Private
// mode throws QuotaExceededError on setItem. Many call sites across the app read
// storage synchronously during render (theme, consent, list visibility, map),
// and an unguarded throw crashes the whole React tree — travels/articles pages
// render blank and login fails. This runs BEFORE the bundle and swaps a broken
// storage object for an in-memory shim so all downstream code never throws.
const getStorageHardeningScript = () => String.raw`
(function(){
  try {
    if (typeof window === 'undefined') return;
    function makeShim(){
      var store = Object.create(null);
      return {
        getItem: function(k){ k = String(k); return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
        setItem: function(k, v){ store[String(k)] = String(v); },
        removeItem: function(k){ delete store[String(k)]; },
        clear: function(){ store = Object.create(null); },
        key: function(i){ var ks = Object.keys(store); return (i >= 0 && i < ks.length) ? ks[i] : null; },
        get length(){ return Object.keys(store).length; }
      };
    }
    ['localStorage','sessionStorage'].forEach(function(name){
      var broken = false;
      try {
        var s = window[name];
        if (!s) { broken = true; }
        else { var p = '__ms_probe__'; s.setItem(p, '1'); s.removeItem(p); }
      } catch (_e) { broken = true; }
      if (broken) {
        try { Object.defineProperty(window, name, { configurable: true, value: makeShim() }); } catch (_e2) {}
      }
    });
  } catch (_e) {}
})();
`;

const getLocaleHubRedirectScript = () => String.raw`
(function(){
  try {
    if (typeof window === 'undefined' || !window.location) return;
    var path = String(window.location.pathname || '');
    if (path.length > 1 && path.charAt(path.length - 1) === '/') path = path.slice(0, -1);
    if (path !== '/be' && path !== '/uk' && path !== '/pl' && path !== '/en') return;
    window.location.replace(path + '/quests' + String(window.location.search || '') + String(window.location.hash || ''));
  } catch (_e) {}
})();
`;

const getLegacyParamRedirectScript = () => String.raw`
(function(){
  try {
    if (typeof window === 'undefined') return;
    var path = String(window.location && window.location.pathname || '');
    if (path !== '/' && path !== '/index') return;

    var search = String(window.location && window.location.search || '');
    if (!search) return;
    var sp = new URLSearchParams(search);
    var raw = String(sp.get('param') || '').trim();
    if (!raw) return;

    var value = raw;
    try { value = decodeURIComponent(raw); } catch (_e) {}
    if (!value) return;
    // Guard against malformed values: allow only simple slug/id tokens.
    if (/[/?#\\]/.test(value)) return;
    // #1185: literal empty markers are not slugs. Redirecting them built a
    // travel URL out of the literal word and landed on a 404 instead of the
    // home page. #1438: those example URLs are deliberately not spelled out
    // here — this comment ships inside the served HTML, and URL-regex
    // scrapers crawl anything that looks like a path.
    if (/^(null|undefined|nan|none|false|0)$/i.test(value)) return;

    var target = '/travels/' + encodeURIComponent(value);
    if (target === path) return;
    window.location.replace(target);
  } catch (_e) {}
})();
`;

// Contract anchor for tests: p.indexOf('/article/')===0
const getCriticalHeadScript = () => {
  // Single source of truth for /map title + description (also used by the runtime
  // Helmet SEO via screens/tabs/MapScreen). Keeping the pre-hydration fallback in
  // sync prevents og:title / document.title divergence on /map. Read per render:
  // an SSR request selects its own locale.
  const MAP_TITLE = getMapSeoTitle();
  const MAP_DESCRIPTION = getMapSeoDescription();
  const HOME_TITLE = i18nT('seoStatic:root.home.title');
  const HOME_DESCRIPTION = i18nT('seoStatic:root.home.description');
  const DEFAULT_DESCRIPTION = i18nT('seoStatic:root.default.description');
  const SEARCH_TITLE = i18nT('seoStatic:root.search.title');
  const SEARCH_DESCRIPTION = i18nT('seoStatic:root.search.description');
  const ARTICLES_TITLE = i18nT('seoStatic:root.articles.title');
  const ARTICLES_DESCRIPTION = i18nT('seoStatic:root.articles.description');
  const ABOUT_TITLE = i18nT('seoStatic:root.about.title');
  const ABOUT_DESCRIPTION = i18nT('seoStatic:root.about.description');
  const AUTHOR_TITLE = i18nT('seoStatic:root.becomeAuthor.title');
  const AUTHOR_DESCRIPTION = i18nT('seoStatic:root.becomeAuthor.description');
  const CONTACT_TITLE = i18nT('seoStatic:root.contact.title');
  const CONTACT_DESCRIPTION = i18nT('seoStatic:root.contact.description');
  const TRAVELSBY_TITLE = i18nT('seoStatic:root.travelsBy.title');
  const TRAVELSBY_DESCRIPTION = i18nT('seoStatic:root.travelsBy.description');
  const QUESTS_TITLE = i18nT('seoStatic:root.quests.title');
  const QUESTS_DESCRIPTION = i18nT('seoStatic:root.quests.description');
  const ROULETTE_TITLE = i18nT('seoStatic:root.roulette.title');
  const ROULETTE_DESCRIPTION = i18nT('seoStatic:root.roulette.description');
  const ARTICLE_FALLBACK_TITLE = i18nT('seoStatic:root.article.title');
  const ARTICLE_FALLBACK_DESCRIPTION = i18nT('seoStatic:root.article.description');

  return String.raw`
(function(){
  try {
    function decode(v){try{return decodeURIComponent(v)}catch(_){return v}}
    function normalizePath(path){
      var raw=String(path||'/').trim();
      if(!raw)return'/';
      var cleaned=raw.split('#')[0].split('?')[0]||'/';
      if(cleaned.length>1)cleaned=cleaned.replace(/\/+$/,'');
      return cleaned||'/';
    }
    function getLastSegment(path){
      var parts=normalizePath(path).split('/').filter(Boolean);
      return parts.length?parts[parts.length-1]:'';
    }
    function humanizeSegment(value){
      var text=String(value||'').trim();
      if(!text)return'';
      text=decode(text).replace(/\.(html?|php)$/i,'').replace(/[-_+]+/g,' ').replace(/\s+/g,' ').trim();
      if(!text)return'';
      if(/^\d+$/.test(text))return${serializeForInlineScript(i18nT('seoStatic:critical.travel'))}+' '+text;
      return text.charAt(0).toUpperCase()+text.slice(1);
    }
    function isAssetLikePath(path){
      return /\.(?:avif|css|gif|ico|jpe?g|js|json|map|mp4|pdf|png|svg|webmanifest|webp|woff2?|xml)$/i.test(normalizePath(path));
    }
    var SECRET_LINK_PATHS=${serializeForInlineScript(SECRET_LINK_ROUTE_PATHS)};
    function shouldNoindexPath(path){
      var p=normalizePath(path);
      return p==='/login'||p==='/register'||p==='/registration'||SECRET_LINK_PATHS.indexOf(p)!==-1||p==='/favorites'||p==='/history'||p==='/profile'||p==='/settings'||p==='/subscriptions'||p==='/calendar'||p==='/export'||p==='/messages'||p==='/travel/new'||p==='/travels/create'||/^\/travel\/[^/]+$/.test(p)||/^\/user\/[^/]+$/.test(p)||isAssetLikePath(p);
    }
    function isGenericTitle(value){
      var t=String(value||'').trim();
      return !t||t===${serializeForInlineScript(SITE_BRAND)}||t===${serializeForInlineScript(i18nT('seoStatic:critical.generic.travelTitle'))}||t===${serializeForInlineScript(i18nT('seoStatic:critical.generic.meTravelTitle'))}||t===${serializeForInlineScript(i18nT('seoStatic:critical.generic.loadingTitle'))};
    }
    function isGenericDescription(value){
      var d=String(value||'').trim();
      return !d||d===${serializeForInlineScript(DEFAULT_DESCRIPTION)}||d===${serializeForInlineScript(i18nT('seoStatic:critical.generic.findPlaceDescription'))}||d===${serializeForInlineScript(i18nT('seoStatic:critical.generic.loadingDescription'))}||d===${serializeForInlineScript(i18nT('seoStatic:critical.generic.travelDescription'))}||d.indexOf(${serializeForInlineScript(i18nT('seoStatic:critical.generic.platformDescriptionPrefix'))})===0;
    }
    function getRouteMeta(path){
      var normalized=normalizePath(path);
      var lastSegment=humanizeSegment(getLastSegment(normalized));
      if(normalized==='/'||normalized==='/index')return{title:${serializeForInlineScript(HOME_TITLE)},description:${serializeForInlineScript(HOME_DESCRIPTION)},ogType:'website'};
      if(normalized==='/search')return{title:${serializeForInlineScript(SEARCH_TITLE)},description:${serializeForInlineScript(SEARCH_DESCRIPTION)},ogType:'website'};
      if(normalized==='/map')return{title:${serializeForInlineScript(MAP_TITLE)},description:${serializeForInlineScript(MAP_DESCRIPTION)},ogType:'website'};
      if(normalized==='/articles')return{title:${serializeForInlineScript(ARTICLES_TITLE)},description:${serializeForInlineScript(ARTICLES_DESCRIPTION)},ogType:'website'};
      if(normalized==='/about')return{title:${serializeForInlineScript(ABOUT_TITLE)},description:${serializeForInlineScript(ABOUT_DESCRIPTION)},ogType:'website'};
      if(normalized==='/become-author')return{title:${serializeForInlineScript(AUTHOR_TITLE)},description:${serializeForInlineScript(AUTHOR_DESCRIPTION)},ogType:'website'};
      if(normalized==='/contact')return{title:${serializeForInlineScript(CONTACT_TITLE)},description:${serializeForInlineScript(CONTACT_DESCRIPTION)},ogType:'website'};
      if(normalized==='/travelsby')return{title:${serializeForInlineScript(TRAVELSBY_TITLE)},description:${serializeForInlineScript(TRAVELSBY_DESCRIPTION)},ogType:'website'};
      if(normalized==='/quests')return{title:${serializeForInlineScript(QUESTS_TITLE)},description:${serializeForInlineScript(QUESTS_DESCRIPTION)},ogType:'website'};
      if(normalized==='/roulette')return{title:${serializeForInlineScript(ROULETTE_TITLE)},description:${serializeForInlineScript(ROULETTE_DESCRIPTION)},ogType:'website'};
      if(normalized.indexOf('/travels/')===0)return{title:(lastSegment?lastSegment+' | '+${serializeForInlineScript(SITE_BRAND)}:${serializeForInlineScript(i18nT('seoStatic:critical.travel.titleFallback'))}),description:lastSegment?${serializeForInlineScript(i18nT('seoStatic:critical.travel.descriptionPrefix'))}.replace('{{value1}}', function(){return lastSegment}):${serializeForInlineScript(DEFAULT_DESCRIPTION)},ogType:'article',robots:normalized==='/travels/create'?'noindex, nofollow':undefined};
      if(normalized.indexOf('/travel/')===0)return{title:(lastSegment?${serializeForInlineScript(i18nT('seoStatic:critical.edit.titlePrefix'))}.replace('{{value1}}', function(){return lastSegment}):${serializeForInlineScript(i18nT('seoStatic:critical.edit.titleFallback'))}),description:${serializeForInlineScript(i18nT('seoStatic:critical.edit.description'))},ogType:'website',robots:'noindex, nofollow'};
      if(normalized==='/travel/new')return{title:${serializeForInlineScript(i18nT('seoStatic:critical.create.title'))},description:${serializeForInlineScript(i18nT('seoStatic:critical.create.description'))},ogType:'website',robots:'noindex, nofollow'};
      if(normalized.indexOf('/article/')===0)return{title:lastSegment?(lastSegment+' | '+${serializeForInlineScript(SITE_BRAND)}):${serializeForInlineScript(ARTICLE_FALLBACK_TITLE)},description:lastSegment?${serializeForInlineScript(i18nT('seoStatic:critical.article.descriptionPrefix'))}.replace('{{value1}}', function(){return lastSegment}):${serializeForInlineScript(ARTICLE_FALLBACK_DESCRIPTION)},ogType:'article'};
      if(normalized.indexOf('/quests/')===0)return{title:${serializeForInlineScript(HOME_TITLE)},description:${serializeForInlineScript(HOME_DESCRIPTION)},ogType:'website'};
      if(normalized==='/registration'||normalized==='/register')return{title:${serializeForInlineScript(i18nT('seoStatic:critical.registration.title'))},description:${serializeForInlineScript(i18nT('seoStatic:critical.registration.description'))},ogType:'website',robots:'noindex, nofollow'};
      if(isAssetLikePath(normalized))return{title:${serializeForInlineScript(i18nT('seoStatic:critical.asset.title'))},description:${serializeForInlineScript(i18nT('seoStatic:critical.asset.description'))},ogType:'website',robots:'noindex, nofollow'};
      return{title:${serializeForInlineScript(SITE_BRAND)},description:${serializeForInlineScript(DEFAULT_DESCRIPTION)},ogType:'website',robots:shouldNoindexPath(normalized)?'noindex, nofollow':undefined};
    }
    function upsertMeta(selector,attrs,content){
      var el=document.querySelector(selector);
      if(!el){
        el=document.createElement('meta');
        for(var key in attrs){if(Object.prototype.hasOwnProperty.call(attrs,key))el.setAttribute(key,attrs[key])}
        document.head.appendChild(el);
      }
      el.setAttribute('content',content);
      return el;
    }
    function upsertDescription(selector,attrs,content){
      var el=document.querySelector(selector);
      var current=el&&el.getAttribute('content')||'';
      if(el&&el.getAttribute('data-ssg-description')==='true'&&current.trim())return el;
      if(!el||isGenericDescription(current))return upsertMeta(selector,attrs,content);
      return el;
    }
    var routePath=window.location&&window.location.pathname||'/';
    var routeMeta=getRouteMeta(routePath);
    var titleEl=document.querySelector('head title[data-rh="true"]')||document.querySelector('head title');
    var travelHeadTitle=normalizePath(routePath).indexOf('/travels/')===0&&!shouldNoindexPath(routePath)&&titleEl&&!isGenericTitle(titleEl.textContent)?titleEl.textContent:routeMeta.title;
    if(titleEl){
      var currentTitle=titleEl.textContent||'';
      if(isGenericTitle(currentTitle))titleEl.textContent=routeMeta.title;
    }else if(isGenericTitle(document.title)){
      document.title=routeMeta.title;
    }
    if(isGenericTitle(document.title))document.title=routeMeta.title;
    upsertDescription('meta[name="description"]',{name:'description'},routeMeta.description);
    if(routeMeta.robots||shouldNoindexPath(routePath))upsertMeta('meta[name="robots"]',{name:'robots'},routeMeta.robots||'noindex, nofollow');
    upsertMeta('meta[property="og:title"]',{property:'og:title'},travelHeadTitle);
    upsertDescription('meta[property="og:description"]',{property:'og:description'},routeMeta.description);
    upsertMeta('meta[name="twitter:title"]',{name:'twitter:title'},travelHeadTitle);
    upsertDescription('meta[name="twitter:description"]',{name:'twitter:description'},routeMeta.description);
    upsertMeta('meta[property="og:type"]',{property:'og:type'},routeMeta.ogType||'website');
  } catch(_){}
  try {
    var s=null;try{s=window.localStorage.getItem('theme')}catch(_){}
    var th=(s==='light'||s==='dark'||s==='auto')?s:'auto';
    var d=false;
    if(th==='dark')d=true;else if(th!=='light')d=window.matchMedia&&window.matchMedia('(prefers-color-scheme:dark)').matches;
    var r=document.documentElement;
    r.setAttribute('data-theme',d?'dark':'light');
    r.style.colorScheme=d?'dark':'light';
    var tc=document.getElementById('app-theme-color');
    if(tc)tc.setAttribute('content',d?'${DESIGN_COLORS.themeColorDark}':'${DESIGN_COLORS.themeColorLight}');
  } catch(_){}
  ${getSeasonalThemeBootScript()}
  window.__EXPO_ROUTER_INSPECTOR=false;
  try {
    var initialPath=window.location.pathname||'';
    var p2=initialPath;
    if(/^\/quests\/[^/]+\/[^/]+\/?$/.test(p2))return;
    if(p2.length>1)p2=p2.replace(/\/+$/,'');
    var o='https://metravel.by';
    var correctUrl=o+p2;
    var cl=document.querySelector('link[rel="canonical"]');
    if(cl){
      var h2=cl.getAttribute('href')||'';
      if(h2!==correctUrl){cl.setAttribute('href',correctUrl)}
    }else{
      cl=document.createElement('link');
      cl.rel='canonical';
      cl.href=correctUrl;
      document.head.appendChild(cl);
    }
    var ou=document.querySelector('meta[property="og:url"]');
    if(ou){
      var oc2=ou.getAttribute('content')||'';
      if(/\[|\%5B/.test(oc2)||oc2!==correctUrl){ou.setAttribute('content',correctUrl)}
    }else{
      ou=document.createElement('meta');
      ou.setAttribute('property','og:url');
      ou.setAttribute('content',correctUrl);
      document.head.appendChild(ou);
    }
    try {
      if(typeof MutationObserver!=='undefined'){
        var _canObs=new MutationObserver(function(){
          var all=document.querySelectorAll('link[rel="canonical"]');
          // The client route can claim the head before the router writes history.
          if((window.location.pathname||'')!==initialPath||all[0]!==cl){
            _canObs.disconnect();
            return;
          }
          for(var i=0;i<all.length;i++){
            if(all[i].getAttribute('href')!==correctUrl){_canObs.disconnect();return}
          }
          for(var i=all.length-1;i>=1;i--){all[i].parentNode.removeChild(all[i])}
        });
        _canObs.observe(document.head,{childList:true});
        _canObs.observe(cl,{attributes:true,attributeFilter:['href']});
        setTimeout(function(){try{_canObs.disconnect()}catch(e){}},1000);
      }
    } catch(_2){}
  } catch(_){}
})();
`;
}

export default function Root({ children }: { children: React.ReactNode }) {
  const locale = getActiveLocaleDefinition();
  const requestPathname = readRequestPathname()
  const requestPath = typeof requestPathname === 'string' ? requestPathname.replace(/\/+$/, '') || '/' : ''
  const localeHubTarget = requestPath === '/be' || requestPath === '/uk' || requestPath === '/pl' || requestPath === '/en'
    ? `${requestPath}/quests`
    : null
  const ssrCriticalCssHref = resolveSsrCriticalCssHref(undefined, requestPathname);
  // Expo SDK 58 (#2727): статический рендер больше не дописывает ассеты текстом в
  // конец head и body — RNW-стили, шрифты, preload и `<script defer src>` чанков
  // приходят узлами через контекст документа, и шаблон обязан их отрендерить сам.
  // Атрибуты документа из метаданных маршрута накладываются поверх локали, как
  // раньше делал helmet-слой.
  const { headNodes: documentHeadNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext();
  // SDK 58 добавляет к каждому чанку `<link rel="preload" as="script">`; React 19 поднимает
  // такие ресурсы в самое начало head, и 10–20 preload'ов стартуют раньше критического CSS и
  // LCP-картинки — ровно то, от чего #1479 прятал deferred-скрипты за hero. Сами `<script defer>`
  // остаются в body; preload css (как в SDK 57) и остальные узлы не трогаем.
  const headNodes = React.Children.toArray(documentHeadNodes).filter((node) => !(
    React.isValidElement(node)
    && node.type === 'link'
    && (node.props as { rel?: string; as?: string }).rel === 'preload'
    && (node.props as { rel?: string; as?: string }).as === 'script'
  ));
  // #2740: title/description/robots/canonical/og/twitter приходят из generateMetadata
  // маршрута теми же узлами. Они обязаны стоять ДО critical-скрипта (он читает description
  // при парсинге), а стили/шрифты/иконки остаются там, где были при #2727, чтобы каскад
  // RNW-таблицы и ScrollViewStyleReset не менялся.
  const isRouteMetadataNode = (node: React.ReactNode) => React.isValidElement(node)
    && (node.type === 'title' || node.type === 'meta'
      || (node.type === 'link' && ['canonical', 'alternate'].includes(String((node.props as { rel?: string }).rel))));
  const routeMetadataNodes = headNodes.filter(isRouteMetadataNode);
  // One node per key, as the client head manager keeps after hydration: a route
  // that declares robots (a quest's cohort verdict) owns it; the site default
  // fills only the routes that do not.
  const routeDeclaresRobots = routeMetadataNodes.some((node) => React.isValidElement(node)
    && node.type === 'meta' && (node.props as { name?: string }).name === 'robots');
  const assetHeadNodes = headNodes.filter((node) => !isRouteMetadataNode(node));
  const isProduction = typeof process !== 'undefined' && 
    (process.env.EXPO_PUBLIC_SITE_URL === 'https://metravel.by' || 
     process.env.NODE_ENV === 'production');
  // Тот же адрес, что получил бы expo-font в рантайме: реестр ассетов сборки,
  // а не строка в исходнике — у dev-сервера и экспорта он разный.
  const iconFontUrl = Asset.fromModule(Feather.font[ICON_FONT_FAMILY]).uri;
  // Без адреса скрипт оболочки не откроет ни одной иконки — лучше упавшая
  // сборка, чем сайт с пустыми кнопками.
  if (!iconFontUrl) throw new Error('[+html] icon font asset has no URL: check @expo/vector-icons Feather.font');
  
  return (
    <html lang={locale.htmlLang} dir={locale.direction} suppressHydrationWarning {...htmlAttributes}>
    <head>
      <style dangerouslySetInnerHTML={{ __html: getLocaleBootCss() }} />
      <script dangerouslySetInnerHTML={{ __html: getLocaleBootScript() }} />
	      <meta charSet="utf-8" />
      <script dangerouslySetInnerHTML={{
        __html: buildAdventTodaySlotScript(adventSlotCalendar.doors.map(({ date }) => date), process.env.NODE_ENV !== 'production'),
      }} />
	      <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
	      <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,maximum-scale=5" />
	      <meta id="app-theme-color" name="theme-color" content={DESIGN_COLORS.themeColorLight} />
      <meta name="color-scheme" content="light dark" />
      <meta name="apple-itunes-app" content={getSmartAppBannerContent()} />
      {/* #2740: per-route <title>, description, robots, canonical, og:* and twitter:* come
          from each route file's generateMetadata (Expo SDK 58) — no static <title> or
          default description here, scripts/guard-html-meta-description.js enforces exactly
          one of each per exported page. The inline critical script below only patches
          SPA-only transitions. */}
      {routeMetadataNodes}
      {localeHubTarget ? <meta httpEquiv="refresh" content={`0;url=${localeHubTarget}`} /> : null}

      {/* Recovery must run before Expo scripts and capture native sessionStorage
          before storage hardening can replace it with a per-document shim. */}
      <script
        id={CHUNK_RELOAD_SCRIPT_ID}
        dangerouslySetInnerHTML={{ __html: getChunkReloadBootstrapScript() }}
      />

      {/* Storage hardening: neutralize throwing localStorage/sessionStorage
          before application scripts or the React bundle read storage. */}
      <script
        dangerouslySetInnerHTML={{ __html: getStorageHardeningScript() }}
      />

      {/* /map early bootstrap must stay ahead of the larger shared head scripts:
          it exits immediately on every other route, while on /map it starts the
          first painted tile early enough to meet the load-delay budget. */}
      <script
        dangerouslySetInnerHTML={{ __html: buildMapHeadBootstrapScript() }}
      />

      {/* /search: стартуем запрос каталога здесь же, рядом с бутстрапом карты.
          Гидратация на мобильном профиле занимает ~4,7 с, и до неё страница
          физически не могла даже начать запрос данных (#1372). */}
      <script
        dangerouslySetInnerHTML={{ __html: getTravelListPreloadScript() }}
      />

      {/* Legacy URL guard: /?param=<id|slug> -> /travels/<id|slug> */}
      <script
        dangerouslySetInnerHTML={{ __html: getLegacyParamRedirectScript() }}
      />
      {/* /en /be /uk /pl have no page of their own; the slash form 301s here. */}
      <script
        dangerouslySetInnerHTML={{ __html: getLocaleHubRedirectScript() }}
      />

      {/* Consolidated critical head script: title fallback + theme detection + canonical fix */}
      <script
        dangerouslySetInnerHTML={{
          __html: getCriticalHeadScript(),
        }}
      />
      
      {/* Fallback SEO tags for static HTML (Googlebot sees these before React hydration).
          NOTE: description, canonical, og:* and twitter:* (incl. og:locale) are NOT duplicated
          here — the route's generateMetadata emits them per page at export (#2740); export-level
          pages without a route (+not-found, _sitemap) get them from the SSG fallback patch.
          The inline JS above fixes [param] canonical URLs. */}
      <meta name="twitter:site" content="@metravel_by" />
      {/* #3222: Pinterest domain claim for pinterest.com/metravelby.
          The value is public: Pinterest reads it from the served <head> to verify the site. */}
      <meta name="p:domain_verify" content="1b52e6d9250214d8ee579dd7d89e9d99" />

      {routeDeclaresRobots ? null : <meta name="robots" content={siteDefaultRobots()} />}

      {/* Schema.org structured data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: stringifyJsonLd({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'Organization',
                '@id': 'https://metravel.by/#organization',
                name: 'MeTravel',
                url: 'https://metravel.by',
                logo: {
                  '@type': 'ImageObject',
                  // #1612: /assets/icons/ is closed by robots.txt `Disallow`, so a
                  // crawler-inaccessible logo URL failed schema validation even
                  // though the file itself answered 200. apple-touch-icon.png is
                  // the same MeTravel mark at the public root (not under any
                  // Disallow rule) and is already deployed for the home-screen icon.
                  url: 'https://metravel.by/apple-touch-icon.png',
                },
                sameAs: [
                  METRAVEL_SOCIAL_LINKS.facebook,
                  METRAVEL_SOCIAL_LINKS.instagram,
                  METRAVEL_SOCIAL_LINKS.tiktok,
                  METRAVEL_SOCIAL_LINKS.youtube,
                ],
              },
              {
                '@type': 'WebSite',
                '@id': 'https://metravel.by/#website',
                url: 'https://metravel.by',
                name: 'MeTravel',
                description: i18nT('seo:app.html.marshruty_zametki_i_foto_puteshestviy_po_bel_d49ad49f'),
                publisher: { '@id': 'https://metravel.by/#organization' },
                inLanguage: locale.htmlLang,
                potentialAction: {
                  '@type': 'SearchAction',
                  target: {
                    '@type': 'EntryPoint',
                    urlTemplate: 'https://metravel.by/search?search={search_term_string}',
                  },
                  'query-input': 'required name=search_term_string',
                },
              },
              {
                '@type': 'Service',
                '@id': 'https://metravel.by/#service',
                name: 'MeTravel',
                serviceType: i18nT('seo:app.html.platforma_dlya_poiska_i_publikatsii_marshrut_17ed22d3'),
                url: 'https://metravel.by',
                provider: { '@id': 'https://metravel.by/#organization' },
                areaServed: 'Worldwide',
                inLanguage: locale.htmlLang,
              },
            ],
          }),
        }}
      />

      {/* Resource hints - only the origins used in the initial render.
          #1163: сторонний ресайзер `images.weserv.nl` убран из рендер-пути статьи и из
          PDF-экспорта, поэтому упоминания в hints больше нет. Из CSP
          (`nginx/nginx.conf`, `connect-src`) домен пока НЕ убран: в БД остаются
          легаси-URL, у которых внутри нет разбираемого `url=` — развернуть их
          невозможно, и они по-прежнему запрашиваются с weserv. Снимать запись из CSP
          можно только вместе с миграцией контента, задачей на стороне бэкенда. */}
      {/* #2269: подсказки строятся только из единого списка utils/webResourceHints.ts. */}
      {WEB_RESOURCE_HINTS.map((hint) => (
        <link key={`${hint.rel}:${hint.href}`} rel={hint.rel} href={hint.href} crossOrigin={hint.crossOrigin} />
      ))}

      {/* Font preloads removed: Roboto is loaded via expo-font on native only.
          On web the app uses system-ui / Inter from CSS; preloading unused .ttf files
          triggers "preloaded but not used" warnings in Chrome. */}

      {/* #2170: шрифт иконок в <head> НЕ объявляется и не идёт в preload — он
          отнимал бы канал у LCP-картинки. Его регистрирует скрипт после разметки
          приложения (utils/iconFontShell.ts), адрес берётся из реестра ассетов. */}

      {/* #2170: логотип бренд-строки есть в первом кадре каждой страницы. Без
          fetchpriority: запрос идёт позади CSS и LCP-картинки, но впереди
          скриптов приложения — на медленной сети это секунды, а не десятки. */}
      <link rel="preload" as="image" href={HEADER_LOGO_WEB_SRC} />
      
      {/* Icons.
          #1151: PWA-иконки 192/512 здесь не объявляем. Как `rel="icon"` браузер
          считал их кандидатами на вкладку и тянул `logo_yellow_192x192.png` (23 КБ)
          с приоритетом High прямо в окне LCP (замер прода 2026-07-30: старт 2 250 мс,
          вместе с favicon 83 КБ иконок). Для установки приложения те же иконки уже
          объявлены в `manifest.json`, и оттуда браузер берёт их только при установке. */}
      <link rel="icon" href="/favicon.ico" sizes="any" type="image/x-icon" />
      <link rel="shortcut icon" href="/favicon.ico" type="image/x-icon" />
      <link rel="icon" href="/favicon-32x32.png" sizes="32x32" type="image/png" />
      <link rel="icon" href="/favicon-16x16.png" sizes="16x16" type="image/png" />
      <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
      <link rel="manifest" href="/manifest.json" />

      {/* Inline on SSR home/travel details to keep the stylesheet off the first-paint path.
          Other SSR routes share the generated stylesheet (#2768). */}
      {ssrCriticalCssHref ? (
        <link rel="stylesheet" id="metravel-critical-css" href={ssrCriticalCssHref} />
      ) : (
        <style id="metravel-critical-css" dangerouslySetInnerHTML={{ __html: buildCriticalCSS() }} />
      )}
      <style dangerouslySetInnerHTML={{ __html: '[data-testid="filter-scrollview"]::-webkit-scrollbar{display:none}' }} />
      <script
        dangerouslySetInnerHTML={{ __html: getTravelRouteClassScript() }}
      />
      {/* #2320: сохранённый срез каталога квестов — до первого кадра (utils/questCatalogSelection.ts). */}
      <script
        dangerouslySetInnerHTML={{ __html: getQuestCatalogRestoredSelectionScript() }}
      />
      <style
        dangerouslySetInnerHTML={{ __html: getQuestCatalogRestoredSelectionCss() }}
      />
      <style
        dangerouslySetInnerHTML={{
          __html: getRootVisibilityGateCss(),
        }}
      />
      <noscript>
        <style dangerouslySetInnerHTML={{ __html: '#root { visibility: visible !important; }' }} />
      </noscript>

      {/* font-display для @font-face, которые expo-font дописывает в рантайме:
          текстовым гарнитурам swap, иконочным block (utils/iconFontShell.ts) */}
      <script
        dangerouslySetInnerHTML={{ __html: buildFontDisplayPolicyScript() }}
      />

      <script
        dangerouslySetInnerHTML={{ __html: getEntryPreloadScript() }}
      />
	      <script
	        dangerouslySetInnerHTML={{
	          __html: String.raw`(function(){try{if(typeof document==='undefined')return;var root=document.documentElement;var done=false;function finish(){if(done)return;done=true;root.classList.add('rnw-styles-ready')}var inlineSheet=document.getElementById('react-native-stylesheet');if(inlineSheet){if(typeof requestAnimationFrame==='function'){requestAnimationFrame(function(){requestAnimationFrame(finish)})}else{finish()}}else{setTimeout(finish,80)}}catch(_){}})();`,
	        }}
	      />

      <ScrollViewStyleReset />
      {assetHeadNodes}
    </head>

    <body {...bodyAttributes}>

    {/* Travel hero preload — moved to body to avoid blocking head parsing on non-travel pages */}
    {process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR !== 'true' ? (
      <script
        dangerouslySetInnerHTML={{ __html: getTravelHeroPreloadScript() }}
      />
    ) : null}

    {children}

    {/* #2170: шрифт иконок — после разметки приложения, чтобы LCP-картинка
        первого экрана уже была в DOM и скрипт мог её дождаться. */}
    <script
      id="metravel-icon-font"
      dangerouslySetInnerHTML={{ __html: buildIconFontLoaderScript(iconFontUrl) }}
    />

    {/* #3316: картинки серверного тела статьи — тем же правилом, после LCP-фото. */}
    <script
      id="metravel-deferred-rich-images"
      dangerouslySetInnerHTML={{ __html: buildDeferredRichTextImagesScript() }}
    />

    {/* #2107: до entry-бандла. Холодный заход не трогает адрес. В тёплой
        вкладке (флаг sessionStorage с прошлого документа) /quests/<неизвестный>
        на кадр гидратации становится путём экрана +not-found.html — иначе
        закэшированный чанк города расходится с этим HTML (#418). */}
    <script
      id="metravel-unknown-city-hydration"
      dangerouslySetInnerHTML={{ __html: buildUnknownCityNotFoundHydrationScript() }}
    />

    {/* LCP decode helper */}
    <script
      dangerouslySetInnerHTML={{
        __html: `(function(){function o(){try{var i=document.querySelector('[data-lcp]');if(!i)return;if(!i.getAttribute('fetchPriority'))i.setAttribute('fetchPriority','high');if(i.decode&&i.complete)i.decode().catch(function(){})}catch(_){}}function s(){if(window.requestIdleCallback)window.requestIdleCallback(o,{timeout:1000});else setTimeout(o,1000)}if(document.readyState==='complete')s();else window.addEventListener('load',s,{once:true})})();`,
      }}
    />

    {/* ===== Analytics (отложенная загрузка, только на metravel.by и только при согласии) ===== */}
    <script
      dangerouslySetInnerHTML={{
        __html: getAnalyticsInlineScript(METRIKA_ID, GA_ID),
      }}
    />

    {/* Yandex Metrika fallback pixel for clients without JS (improves
        counter accuracy and reduces antifraud false-positives). */}
    {METRIKA_ID > 0 && isProduction && (
      <noscript>
        <div>
          <img
            src={`${ANALYTICS_ORIGINS.metrika}/watch/${METRIKA_ID}`}
            style={{ position: 'absolute', left: '-9999px' }}
            alt=""
          />
        </div>
      </noscript>
    )}
    {bodyNodes}
    </body>
    </html>
  );
}

// criticalCSS is now built by utils/criticalCSSBuilder.ts to avoid Babel parse errors with CSS selectors in template literals.

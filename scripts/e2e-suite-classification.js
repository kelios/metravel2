const LIVE_CONTRACT_SUITE = 'live-contract'
const PRODUCTION_SMOKE_SUITE = 'production-smoke'

// These specs create, update, upload, reset, or delete real backend records.
// They are intentionally absent from the default deterministic regression suite.
const LIVE_CONTRACT_SPECS = [
  'auth-logout.spec.ts',
  'draft-recovery.spec.ts',
  'image-upload.spec.ts',
  'metravel-edit-delete.spec.ts',
  'mobile-screen-budget-trip-plan.live.spec.ts',
  'planned-trip-overnight-booking.spec.ts',
  'public-trips.spec.ts',
  'travel-content-save-delta.spec.ts',
  'travel-editor-history.live.spec.ts',
  'travel-crud.spec.ts',
  'travel-draft-owner-preview.spec.ts',
  'travel-full-flow.spec.ts',
  'travel-persistence.spec.ts',
  'travel-wizard-point-photo-isolation.live.spec.ts',
  'travel-wizard-draft-f09-verify.spec.ts',
]

const PRODUCTION_SMOKE_SPECS = [
  'home-discovery-production-smoke.spec.ts',
  'quest-intro-links-production-smoke.spec.ts',
  'travel-body-island-production-smoke.spec.ts',
  'media-resource-production-smoke.spec.ts',
  'google-signin.spec.ts',
  // #2094: thin companion over the shared e2e/helpers/mobileScreenBudget.ts —
  // only the public screens (`SCREENS[].isPublic`). The full 13-screen
  // `mobile-screen-budget.spec.ts` (public + authenticated) is intentionally
  // NOT listed here: this array is also the default suite's `testIgnore`
  // list below, so adding it here would drop it out of the default local
  // regression run entirely.
  'mobile-screen-budget-production-smoke.spec.ts',
  // #2329: thin read-only five-traversal companion; cls-audit stays local.
  'travel-cls-production-smoke.spec.ts',
  'prod-media-smoke.spec.ts',
  'public-regressions.spec.ts',
  // #864: actual deployed static HTML and real guest catalog, source-pinned on
  // production. The cold route unit fixture stays in deterministic regression.
  'trips-cold-hydration.spec.ts',
  // #2117: real-article companion of `travel-sticky-actions-viewport.spec.ts`
  // (that one stays in the default suite with a mocked long article).
  'travel-sticky-actions-production-smoke.spec.ts',
  // #2116: real SSG article companion of `travel-hero-favorite.spec.ts`
  // (that one stays in the default suite with a mocked article + injected SSG hero).
  'travel-hero-favorite-production-smoke.spec.ts',
  'travel-public-history-production-smoke.spec.ts',
  // #3066/#3068: public guest navigation and browser-local offline packages only.
  'travel-offline-production-smoke.spec.ts',
  // #2217: every desktop-branch size and language of the `/map` panel header
  // tabs on the production build; the 820 × 1180 check stays in the default
  // suite (`map-page.spec.ts`), both over `e2e/helpers/mapPanelTabs.ts`.
  'map-panel-tabs-production-smoke.spec.ts',
  // #2800: real public book metadata, guest wheel/SPA/Back only; no API writes.
  'ready-books-scroll-navigation.spec.ts',
  // #4201: guest first-frame H1 on the published /travelsby. The local spec
  // stays in the default suite; this list is also the default testIgnore.
  'belarus-catalog-first-frame-production-smoke.spec.ts',
]

const getE2ESuiteSelection = (suite) => {
  if (suite === LIVE_CONTRACT_SUITE) {
    return { testMatch: LIVE_CONTRACT_SPECS }
  }
  if (suite === PRODUCTION_SMOKE_SUITE) {
    return { testMatch: PRODUCTION_SMOKE_SPECS }
  }
  return {
    testIgnore: [...LIVE_CONTRACT_SPECS, ...PRODUCTION_SMOKE_SPECS],
  }
}

module.exports = {
  LIVE_CONTRACT_SUITE,
  LIVE_CONTRACT_SPECS,
  PRODUCTION_SMOKE_SUITE,
  PRODUCTION_SMOKE_SPECS,
  getE2ESuiteSelection,
}

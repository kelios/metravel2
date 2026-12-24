import type { BrowserContext, Page } from '@playwright/test';

const CAPABILITY_PATH = '/api/travel-point-access-reports/capability/';

/**
 * Production serves the point-report capability; a local backend keeps the
 * feature flag off and answers 404, which the browser logs as an error. The
 * reply is only for a missing route: a served capability passes through as is.
 */
export async function completePointReportCapability(target: Pick<BrowserContext | Page, 'route'>) {
  await target.route(url => url.pathname === CAPABILITY_PATH, async route => {
    const response = await route.fetch();
    if (response.status() !== 404) return route.fulfill({ response });
    const travelId = Number(new URL(route.request().url()).searchParams.get('travel_id'));
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ schema_version: 1, enabled: true, travel_id: travelId, point_ids: [] }),
    });
  });
}

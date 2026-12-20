# Game category SEO (#4273)

Web documents share /games/[slug]. The six reserved categories (kids,
couples, friends, car, walk, print) get their own head and canonical.
Their content is filtered from the public catalog plus the first-release
manifest. A category without matching activities is noindex, follow. There
are no locale-prefixed game documents yet; translate the UI, but don't emit
hreflang to routes the gateway does not serve. Print links use the stable
/games/raskraska-<id> addresses from the released sheet index. Generated
previews remain attributed in the UI and are not used in social share metadata.

## Sitemap owner and release gates

The live /sitemap.xml proxies to Django (nginx/nginx.conf → metravel/envs/common/urls.py
→ maintenance/sitemap.py), not scripts/generate-sitemap.js. The backend must
add only the non-empty categories and public coloring sheets; its data must
include both public catalog items and the first-release manifest (not admin
drafts). Do not have a sitemap request call the frontend renderer or S3 once per
URL. Preserve existing sitemap URL families, response caching, and Android/iOS
behavior. Frontend metadata tests alone do not accept this release.

Verify raw server responses for the six categories, at least one released sheet
such as /games/raskraska-nesvizh, and an unknown slug. Compare title,
description, canonical, robots, status and live sitemap entries. A 200 on an
empty category is not permission to index it. Check the print landing and sheet
PDF on web at 390 and 1440 CSS pixels. Do not send indexing requests before
checking all returned canonical URLs.

## Post-release measurement

After release, record the deployment date and compare impressions and clicks
for the exact canonical URL cohort after 28 complete days and reporting lag.
Keep absent rows separate from measured zeroes.

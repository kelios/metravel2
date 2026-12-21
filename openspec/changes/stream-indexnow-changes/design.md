## Context

The existing production job runs outside the backend checkout with Python 3 and cron. The sitemap and public verification file are read-only inputs. The local operator uses scripts/indexnow-submit.js.

## Goals / Non-Goals

Limit duplicate and burst traffic without changing the app, backend, sitemap, ranking or article text.

## Decisions

- Use scripts/indexnow_daily.py with a lock, atomic URL → lastmod state and a bounded number of paced single-URL GETs. The first snapshot is explicit. Splitting a full daily replay still sends unchanged pages.
- Preserve the strict Node CLI selectors for diagnostics and use the same single-URL protocol for the backup. Update package.json and the seo-daily role.
- Test state transitions and transport failures offline, including partial success. Verify cron, live sitemap and a repeat run after authorized installation.

## Risks / Trade-offs

Day-only lastmod misses repeated edits within a day. Missing URLs can indicate a partial sitemap, so reject abnormal losses. A crash between acceptance and checkpoint can repeat one request. Restore the saved cron line and previous script to roll back. Bing reassesses independently.

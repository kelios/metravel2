## Why

Bing Webmaster Tools rule 120 flags batch submissions. On 21 December 2026 the daily job sent all 2,758 sitemap URLs to two endpoints. The backup npm command also selected the whole site.

## What Changes

- Compare regular sitemap snapshots and notify the shared IndexNow endpoint one URL at a time.
- **BREAKING** Make the daily npm shortcut a preview. Require an explicit selection for manual submissions.
- Preserve the existing verification key and isolate state from the application checkout.

## Capabilities

### New Capabilities
- `indexnow-notifications` — change detection, delivery and manual fallback.

### Modified Capabilities

None.

## Impact

Standalone Python cron, Node CLI, SEO daily instructions and tests. No application, API, language or content changes.

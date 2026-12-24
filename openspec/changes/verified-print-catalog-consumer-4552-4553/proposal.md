## Why
#4552 and #4553 need the frontend to consume the actual public #5312/#5314 optional catalog fields without deriving geography or file properties from language, titles or filenames.

## What Changes
- Show exact selected PDF paper format, pages and bytes when provided by the verified catalog contract; display honest unknown otherwise.
- Filter by direct country code and current safe public place labels, preserving the separate unknown-country option.
- Allow published sheet preview only with the exact server-reviewed PDF/cover pair; keep manifest-only explicit sheet previews.

## Impact
Shared print catalog, card parser, print catalog unit/DOM regressions. No route/auth changes, extra network requests, or new localization keys; all five locales reuse existing text and number formatting.

## Why

#4568: an on-site hunt detail gives an observation but no verified safe exterior meeting point. A landmark coordinate or the answer target cannot substitute for an editorially checked exterior point.

## What Changes

Give the visitor an optional explicit current approach check, show verified outside coordinates and a map action only if current proof matches the exact detail. When proof is unavailable show only a known related canonical public route/article, clearly not a verified approach. No answer/location disclosure, local guessing, geolocation request, scoring or changes to existing answer flow.

## Capabilities

### Modified Capabilities

- `walk-games` — optional verified exterior approach for on-site hunt details.

## Impact

Platform impact: shared catalog hunt page on mobile/desktop web and Android/iOS. Localization impact: RU, BE, UK, PL, EN. Dependency #5319 read-only guest live no-store DTO; positive verified data absent in last production snapshot. No automatic request, no persistence, no schema/permission/SEO or analytics change. Fixture tests separate from production positive acceptance on actual independently verified point.

## Why

The command installed for #5528 stops when the sitemap root becomes an index. Switching #5506 would stop daily updates. The previous installation remains active while the replacement is measured and reviewed.

## What Changes

- Reuse the validated snapshot parser for the scheduled HTTPS reader.
- Bound reads before buffering each document and share a single 30 second deadline.
- Verify parity and install separately before the server starts serving an index.

## Capabilities

### New Capabilities
- `scheduled-sitemap-transport` — retrieve and validate one versioned sitemap in the standalone command.

### Modified Capabilities

None. The operational change follows the installation boundary in read-sitemap-parts-5528.

## Impact

Only scripts/indexnow_daily.py and its tests. The standalone installation, server rollout and first scheduled run remain separate operations. Notification policy and state format stay unchanged.

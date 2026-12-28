## Why

Authors attach GPX and KML files to a saved travel article. The editor sends the first selection immediately, so authors cannot check its geometry, see transmission progress or safely cancel.

## What Changes

- Preview a bounded batch of local files and require explicit confirmation.
- Show a result for each file, upload sequentially, support cancellation and reconcile uncertain outcomes.
- Bind each upload to the current author and article. Release only after the backend enforces the expected owner on route POSTs.

## Capabilities

### New Capabilities

- `travel-route-attachments` — article route preview, confirmation, progress and cancellation (#4605, #4606, #4607).

### Modified Capabilities

None.

## Impact

Travel wizard, route parser, scoped multipart client, five locales, web and native pickers. No changes to the article upsert payload or planned trips.

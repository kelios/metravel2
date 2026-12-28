## Context

TravelRouteFilesPanel handles browser selection, drop and a native document picker. The API accepts one multipart file per POST and returns route metadata.

## Goals / Non-Goals

Provide a local preview and cancellable sequential batch. Leave existing downloads, planned trips and article upsert unchanged.

## Decisions

- Keep bounded transient state in the keyed wizard panel. Reuse utils/routeFileParser, preserve GPX segments and count unnamed waypoints. Inspect native cache size before reading.
- Reuse api/travelRoutes and api/client scoped uploads. Send the captured expected owner on POST /travels/{id}/routes/ with an AbortSignal and disable automatic retries. Parallel uploads would make cancellation and reconciliation ambiguous.
- Use ButtonGroup for confirmation and UploadProgressBar for transmission. Cover behavior with focused Jest, then check mobile and desktop web layouts and native provider selection in testing.

## Risks / Trade-offs

The area=back owner (#5512) must first verify server-side expected-owner enforcement. A dropped response can hide a committed write. Refresh the list, show uncertainty and never infer success from name and size. Roll back panel, client admission and related resources together.

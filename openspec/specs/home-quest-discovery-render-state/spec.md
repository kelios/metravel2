# home-quest-discovery-render-state Specification

## Purpose
Keep the home document available when the quest publication is not, and expose the incomplete document to the cache boundary without leaking response state between requests.
## Requirements
### Requirement: Home document survives an unavailable quest discovery

The renderer SHALL answer the home route with HTTP 200 when the home quest discovery cannot be fetched or is unusable. The loader payload SHALL keep the home view with zero quests, so the page renders its server layout without the quest block.

#### Scenario: Publication unavailable

- **WHEN** `GET /api/quests/web/discovery/?lang=ru&view=home` answers 503, 404 or cannot be reached
- **THEN** the home loader returns a home discovery with no quests instead of refusing the document

#### Scenario: Unusable answer

- **WHEN** the discovery endpoint answers 200 with invalid JSON or a payload of another view
- **THEN** the home loader returns the same empty home discovery

### Requirement: Degraded home document is not storable

The renderer SHALL include `Cache-Control: no-store` and `X-Metravel-Quest-Discovery-State: degraded` on a home response rendered without the quest discovery. Header state SHALL remain local to one response.

#### Scenario: Degraded response

- **WHEN** the home loader falls back to the empty home discovery
- **THEN** the response carries `Cache-Control: no-store` and the degraded marker

#### Scenario: Complete response

- **WHEN** the home discovery loads successfully
- **THEN** the response carries neither the marker nor a renderer `Cache-Control`, and the payload holds the published quests

#### Scenario: Interleaved and sequential responses

- **WHEN** a degraded home render overlaps with or precedes a successful one
- **THEN** only the degraded response carries the marker and `no-store`

### Requirement: Quest pages keep their refusal

The renderer SHALL keep refusing the catalog, scenario and language-hub documents when their discovery is unavailable, and SHALL NOT emit the degraded marker for them.

#### Scenario: Catalog discovery unavailable

- **WHEN** the discovery for the `catalog` or `scenario` view fails
- **THEN** the request fails with HTTP 503 instead of rendering an empty page


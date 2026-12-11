## Context

The browser can receive an automatic location request from the document bootstrap and again from the focused map hook. The request obscures the initial area and holds first-map paints while a permission response is pending.

## Goals / Non-Goals

- Start map tiles and the radius data flow from the active area. Preserve cold-start network reuse and defer actual renderer tiles until the active results settle.
- Leave the default tab, route state, area priority, and chooser implementation in their existing owners.

## Decisions

- Remove both initial browser geolocation paths. Explicit requests only write a fix while the map is focused, and a denied request preserves the selected area. A previously active watch resumes only after a confirmed browser grant. Cached coordinates remain an area only.
- Localize the web Minsk fallback and make the web map-radius summary the entry to the shared city editor. Keep the existing named city and URL/storage priority on reload. Native maps retain their passive radius summary.
- Use the already resolved clean fallback to paint the compact document tile. A URL or stored state continues to prevent assuming the default viewport.

## Risks / Trade-offs

- The compact map may paint the fallback before React. Verify preload cardinality and ensure a saved origin or direct link cannot claim that default.

## Context

The form uses the point-specific palette and colors observed in the saved collection. The backend stores at most 16 characters. The palette values were readable UI colors but unsuitable transport values.

## Goals / Non-Goals

- Preserve the exact RGB channels, all named options and previously accepted saved values.
- Retain the current UI controls, API/model limit and filter behavior.

## Decisions

- Use compact `rgb(r,g,b)` strings at the point palette source, so a newly saved swatch has the same value wherever it is selected or filtered. Three integer channels each fit in at most three digits: the compact RGB expression therefore fits the 16-character field.
- Compact an overlong integer RGB string at the shared manual POST/PATCH boundary. Leave accepted legacy values byte-for-byte identical so editing other fields does not change filter membership. Leave rendering and arbitrary stored color reads intact.

## Risks / Trade-offs

- Compact RGB has the same meaning on web and native. Verify the default and another RGB option on a local Django/PostGIS fixture, and keep a named color as the comparison case.

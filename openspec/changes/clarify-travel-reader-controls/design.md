## Context

Public articles can arrive through the server-backed Expo loader or the client detail query. They expose route points and categories through two complementary collections. The gallery and navigators have distinct web and mobile renderers.

## Goals / Non-Goals

**Goals**

- Keep action names, selected category filters and error recovery consistent across locales.
- Keep visible details controls usable with keyboard and touch.

**Non-Goals**

- Change article prose, source-language metadata, photos, map providers or routing payloads.
- Change the HTTP status of the public missing article document or the gallery's slide state.

## Decisions

1. Read detail category IDs from point metadata. Resolve visible labels from the existing category dictionary with compatible editorial fallback. Use the stable ID in the catalogue link. A label with no verified ID remains visible as information.
2. Keep the error status from query responses and the existing router loader error cause. Render the same missing article view for the two web entry points, with an explicit search link. Localized text is unsuitable for classifying transport errors because the source message can use another language.
3. Give gallery style rules stable selectors, independent of accessible names.
4. Announce the actual added count. Recover focus only when the focused show-more action is removed.
5. Give the web dropdown its own menu keyboard scope. Preserve the existing touch sheet and external-link helper.

## Risks / Trade-offs

- Cached detail data may contain only legacy category labels. Keep those labels visible and avoid presenting a filter for an unverified ID.
- The router can wrap a failed loader with an Error cause. Classify that shape deliberately and keep the existing retry and offline behavior for other failures.
- Gallery selector changes need visual and swipe checks because the same rules provide hover and focus affordances.

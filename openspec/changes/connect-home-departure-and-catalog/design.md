## Context

The home hero hands off to the same catalog and radius map that already read the persisted departure origin. The public catalog endpoint now carries optional point-category matches. Search already owns the semantic heading, while the static metadata and shell maintain separate copies.

## Decisions

1. Keep the existing collection filters and the single shared travel card. Display the first supplied point name with a count of the remaining supplied matches. Render no explanation when the response has no usable match.
2. Put one reserved departure row next to the home collection group. Reuse the shared departure picker and defer its web search code until after the first frame. The first server frame and the hydrated layout reserve the same row. The displayed city is separate from the chip's existing analytics label.
3. Use the existing SEO translations for search title and heading on the client and during static postprocessing. Keep the server shell heading visually equivalent to the single semantic H1 owned by the catalog screen.

## Acceptance

On mobile and desktop, exercise the sequence home city selection, castles and palaces results, and radius map. Check the cold and hydrated frames, empty and multiple matches, and the general and Belarus-specific catalog headings. Measure startup JavaScript and homepage CLS on the review candidate. Keep the existing budget ceilings.

## Context

The detail API withholds the field from server renders, so it arrives with the browser's one background detail request. The map section is already a deferred chunk and owns the "focus this point" action.

## Decisions

- The block lives in the map section, inside a measured flow. A block above the article text was rejected: the field arrives after the first frame and would push text the reader is already reading.
- One strict reader turns the untrusted JSON into a typed record or null. Partial rendering was rejected: a dropped rule would read as "the rest is allowed".
- Freshness stays on the server. The client keeps no copy that could outlive it.

## Risks / Trade-offs

- A reader who never reaches the map section does not see the block.
- Any edit of the article or its point hides the record until the owner reviews it again (#4414).

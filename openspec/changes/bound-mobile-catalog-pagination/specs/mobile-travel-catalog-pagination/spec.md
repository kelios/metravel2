## ADDED Requirements

### Requirement: Bounded automatic mobile catalog continuation

The public mobile route feed SHALL append at most two automatic pages after the initial page and SHALL require an explicit action to fetch further pages.

#### Scenario: An automatic continuation is available
- **WHEN** a mobile web visitor scrolls near the end of one of the initial two loaded pages
- **THEN** the feed fetches the next page, preserves a fixed pagination slot, and keeps the contribution banner and numbered links below the still-unfinished automatic feed

#### Scenario: The automatic budget ends
- **WHEN** three pages have been loaded and more are available
- **THEN** the feed presents a localized button before the contribution banner and numbered links and fetches exactly one further page on an explicit press

#### Scenario: Next page fails
- **WHEN** an attempted continuation fails
- **THEN** the existing route cards remain visible, the pagination control offers explicit retry of the same page, the contribution and numbered links are accessible, and after a manual retry the same query stays in manual continuation mode

#### Scenario: Desktop route feed
- **WHEN** a desktop web visitor scrolls `/travelsby` or a filtered `/search` after hydration (#5531)
- **THEN** the same two-page automatic budget and deferred footer apply, while the served HTML keeps the full footer and first-page `/search` keeps its numbered pagination

### Requirement: Numbered SSR windows remain stable

The search catalog SHALL preserve twelve routes per numbered window and SHALL retain fixed direct numbered pages greater than one.

#### Scenario: Clean mobile page one
- **WHEN** a mobile visitor opens the clean first search page
- **THEN** the initial twelve-item window remains unchanged and further continuation requests use the same twelve-item window size

#### Scenario: Direct later or desktop numbered page
- **WHEN** the visitor opens page greater than one, or a desktop opens a numbered page
- **THEN** the direct numbered window keeps its existing pagination behavior

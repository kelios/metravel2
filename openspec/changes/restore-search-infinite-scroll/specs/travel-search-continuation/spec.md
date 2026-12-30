## Purpose

Let readers scroll through all matching travel routes on desktop and mobile web.

## ADDED Requirements

### Requirement: Continuous public search
Both /search and /travelsby on the web SHALL append matching routes as the reader nears the end, preserving the existing results and stopping at exhaustion.

#### Scenario: More than three pages
- **WHEN** a reader reaches the end of the third set of results with more matches available
- **THEN** the fourth set appears without a click and further scrolling continues automatically under the same conditions

#### Scenario: Direct numbered entry
- **WHEN** the reader opens a valid numbered page N
- **THEN** results start with that twelve-route window and continue with N+1, preserving the entry URL and canonical address

#### Scenario: Failed continuation
- **WHEN** loading more results fails
- **THEN** existing cards remain visible and retrying the same page successfully restores automatic continuation

#### Scenario: Interactive search
- **WHEN** JavaScript is enabled on a public search page
- **THEN** neither loading nor the interactive results show the duplicate article directory or numbered navigation, while a browser without JavaScript retains access to server links

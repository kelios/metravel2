## ADDED Requirements

### Requirement: Catalogue counts reflect its served membership

A catalogue with a matching publication SHALL use its published members and country geography from the initial document through client updates to live counters or the visitor's progress. A new publication SHALL update the catalogue membership.

#### Scenario: An older list reaches the already-rendered hub

- **GIVEN** the published Polish catalogue has rendered its country groups
- **WHEN** a background catalogue response omits a valid published member or reflects an older set
- **THEN** the country count and available country results still agree with the published Polish catalogue
- **AND** live progress and counters are reflected for matching quests

### Requirement: The multiple-condition row is stable on entry

A web catalogue opened with two or more valid URL conditions SHALL reserve the row before its controls load. Loading the controls SHALL preserve the list position at 390 and 1440 CSS pixels without growing the existing startup bundle budget.

#### Scenario: A direct city and slice link loads over a slow connection

- **WHEN** the visitor opens `/quests?city=1&slice=kids`
- **THEN** completing hydration and loading the condition controls leaves the list start at its initial position
- **AND** either condition can be removed independently

### Requirement: The city search title reflects the settled result

The tab title SHALL identify the selected place and localized result count when the visitor searches in that place, including when no quests match.

#### Scenario: A search in the selected city returns no quests

- **WHEN** the catalogue finishes a city-scoped search with no matching quests
- **THEN** the title names that city and displays the localized zero count

### Requirement: Sort mode has a visible and announced selection

The visible sort buttons SHALL retain their localized accessible names and report their pressed states. The selected mode SHALL also have a noncolor check mark.

#### Scenario: Activate and clear the popular sort

- **WHEN** a visitor presses the popular sort button by keyboard or touch and then presses it again
- **THEN** the first press adds the check mark and announces the button as pressed
- **AND** the second clears the pressed state and restores ordinary sorting without changing the accessible name

# quest-intro-links Specification

## Purpose

Keep the published quest navigation available to readers after hydration.

## Requirements

### Requirement: Published navigation on the web intro

The web intro SHALL preserve the published order, titles and destinations of city and nearby quest links in the selected locale, without additional requests.

#### Scenario: Guest reads the introduction
- **WHEN** a published quest with tagged navigation opens
- **THEN** the intro shows those groups before inline excursions with targets at least 44 px high
- **AND** at widths of at least 1600 px excursions keep their side rail

#### Scenario: No eligible links
- **WHEN** the projection or its navigation types are missing, or the guest leaves the intro
- **THEN** no intro navigation or reserved space remains

#### Scenario: Link activation
- **WHEN** a visitor follows an intro link with analytics enabled
- **THEN** a quest_next_step_click event identifies its link_kind as city-quests, city-quest or nearby-city-quest

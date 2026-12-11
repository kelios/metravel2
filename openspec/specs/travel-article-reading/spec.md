# travel-article-reading Specification

## Purpose
Помогать читателю оценить поездку по опубликованным сведениям и выбрать подходящий следующий шаг из статьи MeTravel.
## Requirements
### Requirement: Practical facts use verified article data

The public web article SHALL show the available practical facts for the selected pilot articles before the narrative. It SHALL preserve the article's authored summary when present. It SHALL omit missing practical facts and SHALL NOT interpret the content update timestamp as a factual verification date.

#### Scenario: An article with practical data
- **WHEN** a reader opens a pilot article with a known transport or verified source
- **THEN** the facts appear in a compact block before the narrative
- **AND** the title, author, save action and hero remain usable

#### Scenario: An article without new practical data
- **WHEN** a reader opens an article outside the pilot or a pilot article without any available practical facts
- **THEN** no empty practical block is rendered
- **AND** its original body and any authored summary remain readable

### Requirement: One appropriate action after the article

The selected pilot articles SHALL show at most one contextual action after the narrative, using the existing book preview, the exact published quest or existing route save behavior.

#### Scenario: A reader continues from a pilot article
- **WHEN** the configured destination is available
- **THEN** the reader can reach the book stop for article 169, the Zakrzówek quest for article 384, or save article 465
- **AND** another article has no additional pilot action

#### Scenario: The exact quest is withdrawn
- **WHEN** the selected book or quest is absent from the existing publication data
- **THEN** the corresponding pilot action is absent

### Requirement: Related route order reflects public geography

The public travel link graph SHALL prefer geographically relevant published routes, using explicit title themes to rank geographically relevant candidates. The selection SHALL be bounded and deterministic. The heading SHALL also accurately describe the general fallback.

#### Scenario: The catalog contains nearby candidates
- **WHEN** the publisher constructs the link graph with nearby qualifying articles
- **THEN** their selection precedes any general catalog entries
- **AND** the source article and duplicate links are excluded

#### Scenario: Geography has no usable match
- **WHEN** no candidate qualifies by public location
- **THEN** a general list may be shown under a neutral heading

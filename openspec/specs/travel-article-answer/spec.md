# travel-article-answer Specification

## Purpose
Помогает оценить прогулку и выбрать маршрут в подборке перед чтением полного рассказа.
## Requirements
### Requirement: Practical summary before the article narrative

The travel detail SHALL show a valid editorial walkthrough summary under the article title. The four UI labels SHALL follow the active app locale. Editorial values SHALL keep their original language.

#### Scenario: An article with a walk summary
- **WHEN** a reader opens a walk with time, distance, starting point and dog information
- **THEN** the four facts are visible in a single responsive summary
- **AND** the full story and media remain available

#### Scenario: An older or incomplete article
- **WHEN** a travel has no valid summary
- **THEN** its full original body remains readable

### Requirement: Collection choices link to article sections

A marked collection SHALL show three editorial choices linked to existing headings in the same article. Any supplied distance qualification SHALL be visible before the first destination section.

#### Scenario: Choosing a collection destination
- **WHEN** the reader selects any of the three options
- **THEN** the matching heading is brought into view within the same article

#### Scenario: Distinguishing road and straight-line distances
- **WHEN** the reader opens article 992
- **THEN** the distance qualification appears before the first destination heading
- **AND** the published trip title, route points, story and photographs remain available


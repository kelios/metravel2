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


### Requirement: Facts table under the title

A marked facts table SHALL appear under the article title as a short answer headed in the active app locale. It SHALL hold 2 to 12 rows, each with a label and a value. Links to web pages (http or https) or phone numbers (tel) SHALL stay usable. Any other link SHALL be shown as its words. A table outside this shape SHALL stay in the article body. On a 390×664 phone screen the answer SHALL begin no lower than 480 px from the top of the page.

#### Scenario: A reader from search opens a dated guide
- **WHEN** a reader opens article 816 on a phone
- **THEN** the city dates are visible under the title without scrolling past the gallery
- **AND** the table is not repeated in the article body

#### Scenario: A table that does not match the shape
- **WHEN** a marked table has fewer than two rows, a cell with an image or a row without a label
- **THEN** the table remains in its original place in the article body

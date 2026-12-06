## ADDED Requirements

### Requirement: Gallery controls follow the interface locale

On the web, the article gallery SHALL name the previous and next photo actions in the interface locale while maintaining their existing actions and visual affordances.

#### Scenario: Change the interface locale

- **WHEN** a reader changes the language while reading an article with a gallery
- **THEN** the buttons expose localized names and operate on the current photo position.

### Requirement: Category links use a stable category ID

An article category that has a verified point category ID SHALL open the catalogue with that ID, independent of the interface locale.

#### Scenario: Follow the same category in two locales

- **WHEN** a reader follows a category chip in Russian and Polish
- **THEN** the catalogue applies the same category ID and marks the corresponding filter as selected.

### Requirement: Missing travel articles have a clear recovery action

The web article page SHALL use the actual HTTP 404 from its detail path to render a localized heading and a search link. Network failure, throttling and unsaved offline content SHALL retain the existing recovery paths.

#### Scenario: Open an unknown public article slug

- **WHEN** a reader opens an unknown public slug and the detail request reports HTTP 404
- **THEN** one article-specific H1 identifies the missing article and an accessible link opens the route search.

### Requirement: Revealing remaining points preserves reading focus

The web list of article points SHALL announce how many points were revealed. When the focused show-more action disappears, focus SHALL move to an available target in the points section.

#### Scenario: Reveal the last group of points

- **WHEN** a reader activates the last show-more button with the keyboard
- **THEN** the newly shown points remain available and focus stays in the points section.

### Requirement: The desktop article navigator menu supports keyboard operation

The web dropdown SHALL put focus in the menu when opened from its trigger, move item focus with the arrow keys and close on Escape with focus restored to the trigger.

#### Scenario: Move between navigation providers

- **WHEN** a reader opens the menu with Enter, presses ArrowDown and then Escape
- **THEN** focus moves between providers and returns to the original trigger when the menu closes.

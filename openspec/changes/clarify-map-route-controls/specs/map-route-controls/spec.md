## ADDED Requirements

### Requirement: Address suggestions support keyboard selection

On the web, each route address input SHALL identify its own list of suggestions and its visible active option. The start and finish inputs SHALL continue to use the same endpoint validation as pointer selection.

#### Scenario: Confirm an address from the list

- **WHEN** a visitor presses an arrow key in an input with suggestions and then presses Enter
- **THEN** the selected suggestion is applied once and its validated coordinates determine the endpoint.

#### Scenario: Leave suggestions without confirming

- **WHEN** a visitor presses Escape or Tab
- **THEN** the suggestion list closes without confirming an endpoint, and Tab retains its ordinary focus movement.

### Requirement: Route calculations use confirmed address pairs

While a web address edit is unconfirmed, the route form SHALL show instructions and withhold the ready badge, prior metrics and calculation actions, including from the compact overlay above the open mobile web editor. The visitor SHALL be able to cancel the edit and recover the last confirmed address and available result.

#### Scenario: Edit an existing route endpoint

- **WHEN** a visitor types a different address and leaves the input without choosing a suggestion
- **THEN** the typed address remains a draft, and there is no recalculation for that edit.

#### Scenario: Cancel an address edit

- **WHEN** a visitor cancels an unconfirmed edit
- **THEN** the route restores the confirmed address and calculation controls without a new route request.

#### Scenario: An attempted address is rejected

- **WHEN** endpoint validation rejects the selected address
- **THEN** the draft remains available for correction and the confirmed route result remains available after canceling.

### Requirement: Web map selection controls use one tab stop

The map tablist and the transport radio group SHALL each offer one tab stop when enabled. Arrow navigation SHALL move focus and selection with the corresponding tab or radio semantics.

#### Scenario: Move within a group

- **WHEN** a visitor presses a supported arrow key on a focused option
- **THEN** the next option receives focus, becomes selected and activates the existing action once.

### Requirement: The map guide manages dialog focus

On the web, an open guide SHALL be named from its visible content, contain keyboard focus and close on Escape. Explicit help entry SHALL return focus to an available help control on dismissal.

#### Scenario: Open and dismiss a guide from the keyboard

- **WHEN** a visitor opens help, navigates within the guide, then presses Escape
- **THEN** focus remains in the guide while open and returns to a usable entry when dismissed.

### Requirement: Embedded map zoom controls follow the interface locale

The travel and quest web maps SHALL display the active locale in the zoom controls' title and accessible names while retaining their keyboard and pointer behavior.

#### Scenario: Change the interface locale

- **WHEN** the embedded map is shown in a different interface locale
- **THEN** both zoom names are localized and the existing zoom actions and attribution remain available.

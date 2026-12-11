## ADDED Requirements

### Requirement: Museum passport PDF actions are grouped by reader task

The web museum passport SHALL let guests open the A4 reading PDF directly or navigate to the files for at-home printing.

#### Scenario: Opening the passport to read

- **WHEN** a guest selects the primary reading action
- **THEN** it opens the current sequential A4 PDF directly
- **AND** the A4 reading PDF also remains downloadable

#### Scenario: Preparing a print copy

- **WHEN** a guest selects the print action
- **THEN** it brings focus to the printing section
- **AND** the disclosure about the trial print and print-shop approval precedes the A3 booklet, A3 cover and A4 sticker downloads
- **AND** all three files retain their existing formats, addresses and printing instructions

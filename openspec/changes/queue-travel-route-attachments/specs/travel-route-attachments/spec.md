## Purpose

Authors can check, confirm and monitor local route files before attaching them to a saved article.

## ADDED Requirements

### Requirement: Preview a mixed selection

The editor SHALL preview each file locally, report the format, point and segment counts, distance and any warnings, and wait for confirmation before uploading.

#### Scenario: Mixed files

- **WHEN** an author selects a point-only KML, a GPX track, a duplicate and broken XML
- **THEN** the editor distinguishes points from tracks, flags both invalid entries, and can send both valid entries once after confirmation

#### Scenario: Cancel preview

- **WHEN** an author dismisses the preview
- **THEN** the article and its attachments remain unchanged

### Requirement: Upload with explicit progress and cancellation

Uploads SHALL expose limits, progress, waiting and per-file outcomes in the active locale and stay within the verified session and article.

#### Scenario: Cancel during transmission

- **WHEN** the author cancels after a request has started
- **THEN** the editor interrupts transport, stops unsent uploads and refreshes the attachment list without replaying the uncertain request or deleting earlier successes

#### Scenario: Rejected file

- **WHEN** one request is definitively rejected
- **THEN** the author can explicitly retry only that file

#### Scenario: Switch article or session

- **WHEN** an article or account changes during selection or upload
- **THEN** the retired operation cannot send another file or update the new editor

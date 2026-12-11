## ADDED Requirements

### Requirement: Restore the latest Advent story ending on web
A completed story SHALL restore a locally saved ending for the current owner, campaign, door and region only when the ending exists in the current story.

#### Scenario: Reader reopens a completed story
- **WHEN** a reader reaches an ending and reopens or refreshes the same Advent story
- **THEN** the most recently read valid ending and the replay action are visible

#### Scenario: Older completion has no valid ending
- **WHEN** an earlier record only contains completion or the saved ending is invalid
- **THEN** the reader can make the story choices from the start

### Requirement: Replaying does not earn credit
Reading a completed story again SHALL leave Advent progress and rewards unchanged and SHALL NOT issue another completion event.

#### Scenario: Reader tries a different branch
- **WHEN** a guest or signed-in reader chooses a different ending after first completion
- **THEN** the new ending is displayed and remembered locally while the existing completion remains unchanged

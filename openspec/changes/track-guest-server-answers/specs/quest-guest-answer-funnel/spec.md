## Purpose

Observe the first two confirmed guest answers before the sign-in barrier without collecting an answer or identifying the player.

## ADDED Requirements

### Requirement: Count consecutive guest confirmations on web

The website SHALL send `quest_guest_answer_1_accepted` and `quest_guest_answer_2_accepted` once in order for the first two guest points of a freshly observed quest. Each requires a new server-confirmed answer in the active guest run and current analytics consent. The only event parameter supplied by the quest SHALL be `quest_id`.

#### Scenario: Guest reaches the barrier
- **WHEN** a consenting guest starts fresh and receives two successful server confirmations on different points
- **THEN** the two events appear in order before the barrier, each containing only the quest identity

#### Scenario: Ineligible confirmation
- **WHEN** progress is restored, the first answer was local, the callback is repeated or stale, the answer corrects existing progress, or consent is absent
- **THEN** the website SHALL NOT infer a missing guest milestone or report the action twice

#### Scenario: Missing storage or changed owner
- **WHEN** the milestone cannot be persisted, the user signs in or the run resets
- **THEN** no new guest milestone is reported for the old run and gameplay remains available

#### Scenario: Existing authenticated flow
- **WHEN** an authenticated player answers after migration
- **THEN** existing authenticated tracking remains separate and neither guest event is sent

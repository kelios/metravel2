## Purpose

Проверять первый пользовательский сценарий и сохранять диагностическую ценность ночного отчёта.

## ADDED Requirements

### Requirement: Bounded failure summary

The summary SHALL reserve space for failing file names and counts before test titles.

#### Scenario: Long names
- **WHEN** ten failing file headers fit but their test titles exceed the note budget
- **THEN** all ten files appear in the bounded note

### Requirement: Cold web session

The web app SHALL allow a guest to open the first quest step locally during initial verification and keep account actions gated.

#### Scenario: Guest begins before proof
- **WHEN** a new guest starts an eligible quest while the first verification is pending
- **THEN** the first step opens locally and answers and resets remain blocked until the session allows them

#### Scenario: Login during verification
- **WHEN** a visitor opens sign-in during session verification
- **THEN** submission waits for readiness and password recovery remains available

### Requirement: Stable test inputs

The nightly checks SHALL exercise the current UI contracts without relaxing assertions.

#### Scenario: Trip route retry
- **WHEN** a failed route save is retried
- **THEN** the same points must be acknowledged on the same trip without a second creation

#### Scenario: Mobile scroll
- **WHEN** a wheel input takes time to dispatch
- **THEN** the full observation interval follows the single input and the first scroll must advance

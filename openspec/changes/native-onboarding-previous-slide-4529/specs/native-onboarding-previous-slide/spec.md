## ADDED Requirements

### Requirement: Local backwards first-run onboarding navigation
The existing native onboarding SHALL let the user go to the previous slide with a localized accessible action on slides two and three and with Android hardware Back or iOS accessibility escape. Back SHALL NOT mark completion, change underlying navigation or alter consent/biometric state.

#### Scenario: Backwards and first-slide boundary
- **WHEN** a checked visible onboarding receives a previous action, hardware Back or accessibility escape
- **THEN** its slide decreases by one if not on slide one; at slide one the action is consumed without dismissing or writing storage

#### Scenario: Explicit completion and lifecycle
- **WHEN** explicit Skip or final Start is activated
- **THEN** only one completion write is performed before hiding, previous/Back during a pending completion cannot change the slide, and retired or unmounted callbacks cannot write or update state. Hardware Back listener is removed on hiding or unmount and never consumes events while inactive.

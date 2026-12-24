## Context
Current native `OnboardingScreen` advances or explicitly skips; root shell and biometric gate are independent. Previous must not complete onboarding, navigate underlying router, alter consent or unlock anything.

## Decisions
Use an accessible ghost arrow in the existing ButtonGroup (44dp shared button, five-locale Back label, preserving Skip and Next/Start). Android BackHandler is installed only for the committed visible checked overlay and removed on hide/unmount; iOS accessibility escape follows the same local action. At first slide Back is consumed without moving, writing or dismissing. Previous and Back during pending completion are ignored/consumed. Explicit Skip or final Start remain the only persisted completion path; synchronous pending/active/index guards prevent duplicate or retired completions and late state updates after unmount. No changes to root shell, biometric modal, first-run visibility, telemetry consent, replay or existing labels.

## Risks / Trade-offs
Existing first-run overlay can be below another native modal; a local Back callback cannot write, navigate or unlock, and system modal handling retains precedence. Physical Android/iOS interaction and screenreader tests remain a release acceptance gate.

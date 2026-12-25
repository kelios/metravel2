## Why
The native first-run onboarding has three slides, but only forward and skip actions. A reader cannot return to a previous slide.

## What Changes
- Add an accessible previous-arrow action on the second and third slides, and local Android Back / iOS accessibility escape behavior.
- Keep explicit Skip and Start as the sole completion writes, including pending and retired callback guards. No shell, biometric gate, consent, replay or navigation changes.

## Capabilities
### New Capabilities
- `native-onboarding-previous-slide`: local backwards navigation in the existing native first-run overlay.

## Impact
Native existing onboarding component only; web no-op, first-run storage key, slides and consent unchanged. Real device accessibility/Back acceptance separate.

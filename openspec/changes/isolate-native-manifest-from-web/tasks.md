## 1. Implementation

- [x] 1.1 Confirm the Expo manifest source and inventory its app and dependency consumers.
- [x] 1.2 Add the web transform projection and the corresponding cache and build provenance.
- [x] 1.3 Preserve the web version row using the independent web release value and existing formatter.
- [x] 1.4 Detect leaked app manifest fields in the existing bundle budget guard.

## 2. Code-level verification

- [x] 2.1 Run the web transform, cache, budget guard, native version formatting, telemetry and notification tests.
- [x] 2.2 Preserve canonical build-only artifacts for both native version inputs. Compare the full entry bytes and home Brotli total and calibrate the two exact caps from the retained reference.
- [x] 2.3 Complete independent code review and validate the OpenSpec change.

## 3. Testing

- [ ] 3.1 Confirm the browser version rows on About, Contact and signed-in Settings with console and hydration evidence on mobile and desktop web.
- [ ] 3.2 Verify production deployment and its exact delivered entry and home measurements against the calibrated guard.

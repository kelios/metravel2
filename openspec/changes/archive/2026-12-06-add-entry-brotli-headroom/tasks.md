## 1. Guard policy

- [x] 1.1 Validate and apply the opt-in `brotliHeadroomBytes` of an exact chunk pin, print it, preserve it on regeneration.
- [x] 1.2 Configure 512 bytes for `entry` and fix the value in the release contract test below the 233211 B baseline.

## 2. Evidence

- [x] 2.1 Guard tests for the boundary, malformed values and regeneration; release contract tests for the committed value.
- [x] 2.2 Canonical publication with the updated guard prints the pin and the headroom.

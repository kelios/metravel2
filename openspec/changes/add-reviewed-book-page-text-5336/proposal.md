# Optional reviewed ready-book page text (#5336)

## Why
Some reading PDF pages contain selectable text; raster preview alone cannot expose its structure. Missing extraction does not establish a visually blank page. Existing books must remain immutable and useful without new text layers.

## What Changes
- Add an optional versioned per-reading-PDF preview text descriptor, strict JSON and exact storage asset verification.
- Stage a text layer only with an explicit, independently reviewed page plan bound to the exact accepted reading PDF.
- No alteration of existing publications, OCR, automatic text discovery, book viewer changes or public rollout.

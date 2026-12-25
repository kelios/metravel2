## ADDED Requirements

### Requirement: Optional immutable verified page text
The published ready-book preview SHALL accept an optional versioned text-layer descriptor scoped to the exact current book revision, profile, body or cover, reading PDF SHA-256 and ordered page count. A sidecar SHALL be bounded strict JSON with exact identity and immutable same-origin URI, byte count and hash. An absent descriptor SHALL preserve existing manifest behavior.

#### Scenario: An existing publication has no text layer
- **WHEN** old metadata does not declare any text layer
- **THEN** the book remains valid and no text layer is inferred.

#### Scenario: Mismatched text layer identity
- **WHEN** the descriptor or document differs from the exact book, reading PDF identity or ordered pages
- **THEN** validation rejects it.

### Requirement: Explicit reviewed PDF evidence
The publisher SHALL stage an optional sidecar only from an explicitly supplied review plan matched to the accepted reading PDF. Verified ordered text MUST match text extraction from that PDF and links MUST additionally match a same-page URI annotation and the same-origin HTTPS policy. Blank pages require explicit visual review; unavailable pages SHALL carry no invented text. The publisher SHALL NOT perform OCR or infer blankness from absence of extractable text.

#### Scenario: Unproven PDF page
- **WHEN** the page has no reviewed verifiable text or visual blank evidence
- **THEN** the explicit review plan may mark it unavailable without text.

#### Scenario: New reviewed text is staged
- **WHEN** an accepted review plan is supplied for an immutable reading PDF
- **THEN** its canonical payload digest changes the publication revision, its final JSON is hashed and enumerated as a storage asset, and the reading PDF bytes remain unchanged.

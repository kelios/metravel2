# named-bundle-brotli-budget Specification

## Purpose

Keep the actual named Brotli measurement stable as evidence and account for measured module ID variance when enforcing the configured limit.

## Requirements

### Requirement: Explicit allowance for measured named Brotli variance

The web bundle guard SHALL apply a byte allowance only to a named owner with a marker and a rounded KiB Brotli limit that explicitly configures a positive integer allowance of at most 32 bytes. It SHALL add the allowance to the largest passing byte count of the existing rounded limit and compare the original named Brotli measurement against that boundary.

#### Scenario: Equal raw sizes receive the same decision within the allowance

- **WHEN** a named chunk with a 2.5 KiB limit and 32-byte allowance differs only in the assignment of Metro identifiers and measures 2,745 Brotli bytes or fewer
- **THEN** it passes that Brotli check and its measured bytes are retained in the report

#### Scenario: Growth beyond the allowance fails

- **WHEN** the affected named chunk measures 2,746 Brotli bytes
- **THEN** the guard reports the actual 2,746 bytes and the effective limit of 2,745 bytes

#### Scenario: Other budgets retain their original comparison

- **WHEN** a build is checked or the configuration is regenerated
- **THEN** the opt-in survives regeneration and the existing comparisons for other budgets still apply

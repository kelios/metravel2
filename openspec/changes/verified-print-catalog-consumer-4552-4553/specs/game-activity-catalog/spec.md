## ADDED Requirements
### Requirement: Verified print facts and geographic filtering
The printable catalog SHALL consume direct published country codes and safe public place labels only, with an explicit unknown-country choice. Verified metadata for an exact immutable selected locale PDF SHALL show bounded bytes and pages, optional A4/A5 paper, and open a published preview only for a server-reviewed current PDF/cover pair. Unknown fields SHALL remain unknown. No catalog filter or metadata rendering SHALL fetch PDF files or HEAD requests for inference.

#### Scenario: Confirmed and ambiguous pilot materials
- **WHEN** the current verified Mir coloring sheet has BY and Babia Góra has no country, both with A4, one page, exact bytes and a reviewed preview
- **THEN** the catalog shows their exact metadata, BY includes Mir, a PL filter excludes Mir and unknown-country includes Babia Góra without claiming a country.

#### Scenario: Old or replaced file
- **WHEN** a published response lacks proof, has old bytes/pages only, or has a changed selected PDF/cover/locale
- **THEN** unverified paper or preview is not inferred, old bytes/pages only remain visible when valid for the selected file, and a different PDF cannot inherit a legacy manifest's proof or sheet count.

## ADDED Requirements

### Requirement: Native photo multipart descriptor
The native article editor SHALL use a supported canonical picker MIME and sanitized matching filename without changing the original selected URI or converting bytes. When MIME metadata is absent or generic, only consistent known extensions may determine the descriptor.

#### Scenario: Metadata differs from URI suffix
- **WHEN** a selected photo has supported HEIC metadata and a URI ending in JPG or no extension
- **THEN** the multipart name uses a sanitized HEIC extension, MIME is HEIC and the URI is unchanged

#### Scenario: Unknown bytes declaration
- **WHEN** picker metadata is unsupported or the absent/generic metadata leaves an ambiguous unknown extension
- **THEN** the existing localized upload error is shown before any upload

### Requirement: Native image operation has exact provenance
The native article editor SHALL accept raw editor notifications only from its committed source and current runtime document, and SHALL bind pending picker and upload to the verified session, owning article and document activation. A changed owner or document SHALL NOT receive the retained draft or pending upload result of the previous owner.

#### Scenario: Stale notification or delayed picker
- **WHEN** an earlier renderer emits an image request after source/credential change or a pending selection returns after retirement
- **THEN** it cannot initiate or retarget an upload, insert a photo or schedule a stale draft save

#### Scenario: Current picker completion
- **WHEN** the current committed authenticated document selects a supported photo
- **THEN** one scoped nonreplaying upload is sent, and a successful response is inserted only into that originating document

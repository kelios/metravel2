## Why

Sprint 49 #4759: native ArticleEditor derives multipart MIME from the URI and defaults unknown bytes to JPEG. Existing delayed picker and raw WebView messages can cross a retired renderer/session. The backend verifies actual file bytes and extension; the client must declare a supported, consistent descriptor and never retarget a pending operation.

## What Changes

- Use known picker MIME and a sanitized, matching multipart filename, keeping the original URI and never converting bytes.
- When MIME metadata is absent or generic, require a consistent known extension; refuse unknown or unsupported metadata before upload.
- Bind the picker/transport and all raw native editor notifications to the committed, verified session, article and renderer/document activation. Use the existing scoped upload API with no transient or auth replay. Guest receives the existing authentication notice, not an upload.
- Preserve current native theme, anchor, clipboard and undo contracts. Same-owner refresh retains its local draft; the first allocated server id recreates only the native document from the current parent-owned draft, and a verified account change recreates the complete authoritative wizard form.

## Capabilities

### New Capabilities
- `native-article-image-upload`: native picker multipart and renderer provenance contract.

## Impact

Android/iOS shared implementation only; no web editor, backend format, credentials or locale changes. Physical picker/caret/decoded-byte acceptance is separate from isolated source review.

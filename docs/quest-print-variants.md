# Quest print variants (#4843–4845)

The legacy `?print=1` remains a combined A4 preview. The in-app Print control opens settings; browser preview exposes the same settings through a GET form for its canonical public quest URL (no extra answer or other private data in that form). Prepare invokes the existing print adapter only after explicit user action. The three independent options are combined/player/leader, all/Google/Yandex/Organic/no point QR, and standard/large text. The player variant is independently generated, omits the leader page and existing finale spoiler text; leader uses only already-present legacy display answers and existing online/free-text indicators, never additional answer fetching. The main online QR, map, addresses and tasks remain in the player document. Unknown selector values cannot choose arbitrary URLs or extra data.

## Required validation before Done

Use synthetic eight-step test quest only, generated A4 previews/PDF on isolated web and native where applicable. Do not fetch hidden real solutions or access personal accounts.

- Combined default: old leader/page/map/task/QR contract remains. Player file contains eight tasks/map/answer fields, no actual leader answer content even hidden in HTML. Leader file has its title and leader table only, no player tasks/map/QR; synthetic checked answers render online status, not stale `answerDisplay`.
- Browser preview selector submits `print=1` and allowlisted choices, preserves canonical locale/quest and regenerates the selected document in that tab. Native in-app chooser generates requested variant through normal print adapter. Cancelling chooser/preview must not cause actual print or new external URL.
- QR point counts all=24, each individual provider=8, none=0; cover QR unchanged. Compare actual A4 page counts and whitespace; do not claim page savings unless measured.
- Large variant: actual A4 rendered text for narrative/task/hints, location/coordinates/table/leader instructions ≥16 pt, headings larger, no clipping/overlap, long paragraphs paginate, same ≥80px QR and answer-line area; compare standard version. Use long synthetic titles and body in each locale. Map graphic unchanged, larger textual route table remains readable. Verify contrast in actual PDF, and native print rendering separately.

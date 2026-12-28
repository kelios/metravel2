## 1. Builder and page

- [x] 1.1 Remove the count limits from the builder and the catalog loader.
- [x] 1.2 Continue long landing lists in the next section.
- [x] 1.3 Keep waiting pages in a spool file and read city bundles one city at a time.
- [x] 1.4 Raise the fuses together with the worker.

## 2. Validation and delivery

- [x] 2.1 Test more than 500 quests and cities in the builder and 1,200 rows in the loader.
- [x] 2.2 Compare output bytes with the previous builder and measure 474, 2,000 and 5,000 quests.
- [ ] 2.3 Pass independent review and release before the backend change.

## Evidence

- Output for 474 synthetic quests is byte-identical to the previous builder (sha256 `bd9364a8…`).
- Node 22.23.5 on Linux, 128 MiB heap: 2,000 quests 213 MB RSS and 23 CPU seconds; 5,000 quests 288 MB and 68 CPU seconds. The container limit is 448 MiB.

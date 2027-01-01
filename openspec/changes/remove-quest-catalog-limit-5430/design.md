## Context

Removing the number alone moves the stop: 2,000 synthetic quests ran out of the builder's 128 MiB heap, and after 500 rows `validateQuestDiscovery` turned `/quests` into 503.

## Decisions

- **No count limit; bytes and pages stay as fuses**, equal to the worker's. Rejected: 700 instead of 500, the same stop a few weeks later.
- **Spool file.** A cohort is judged as a whole, so its pages must wait. They wait in an unnamed temporary file, cleared after each cohort. Off-heap buffers were tried first and still count towards the container's memory.
- **One city at a time.** A city landing reads only the bundles its city model uses, and the article graph keeps a thin row per quest.
- **Sections of 200.** The worker accepts at most 256 entries in a section, so a large country continues in the next one.

## Risks

- Build time grows linearly. The incremental builder (#5431) is separate work.
- The offline catalog on Android is one storage record; its limit is about 2 MB. This needs its own check on a device.

## Rollback

After the 501st published quest a rollback must keep the removed count checks in the builder and the page.

## Context

The wizard already checks active scope and claims server answers once per step. The web funnel already persists a consent-bound record per quest.

## Goals / Non-Goals

Measure the two points in #4337 without changing gameplay, native reporting, service configuration or the API. A GA4 user may span multiple visits.

## Decisions

Use the accepted-answer branch in components/quests/QuestWizard.tsx with the number of answered guest points before mutation. The generic point event includes local actions. In components/quests/hooks/useQuestWizardAnalytics.ts check consent and guest state. In utils/questFunnelAnalytics.ts persist ordered milestone keys on the existing run and verify the write. Send only quest_id. Reload keeps recorded milestones. Reset and consent withdrawal already remove the record.

## Risks / Trade-offs

Missing storage and unobserved starts reduce coverage. Keep the denominator limited to observed starts. Test duplicate, restored, unauthorised and out-of-order actions with Jest. Verify the sequence on an isolated web target after release. Rollback removes the two event calls and leaves inert milestone keys until reset.

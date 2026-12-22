---
name: metravel-code-reviewer
description: "Review and repair a complete metravel task diff for correctness, duplication, unnecessary complexity, poor reuse, performance, contract violations, and validation gaps. Use after code changes or for an explicit review/fix request."
---

# Metravel Code Reviewer and Fixer

Default mode is review-and-fix; read-only only when explicitly requested.
`AGENTS.md` is inherited. Load the relevant feature doc and only the canonical
`docs/RULES.md` headings implicated by the diff; do not reread all project docs.

Select the independent review route by risk under `AGENTS.md` §4.6. For a small diff, use `code-review-gate`; the implementer fixes findings and re-runs the gate. For other changes, `review-auditor` reviews and fixes the complete diff before `code-review-gate`. A reviewer that patches findings checks its own result without spawning another reviewer.

## Inputs

- Original user outcome and acceptance boundary, separately from proxy checks.
- `git status --short` and the complete task-owned diff.
- Task-owned paths plus known unrelated/user changes.
- Repository targets and canonical origins under `docs/RULES.md` →
  «Owned repositories only (mandatory)»; third-party contributions are out of scope.
- Validation already run and raw failures/evidence.
- Platform/localization impact.

Read changed functions/components in context with direct callers, tests, types,
and shared utilities. Review backend diffs in their own checkout with its independent backend reviewer and commit gate.

## Findings bar

Report and fix only evidence-backed issues:

- `P1`: correctness, security, data loss, or user-visible regression.
- `P2`: violated project contract, real performance cost, material duplication,
  or poor ownership/boundary.
- `P3`: bounded simplification with concrete maintenance benefit, never taste.

Check against `docs/AGENT_ROLE_CONTRACTS.md` → «Чек-лист ревью кода и архитектуры»: items 1–8
are the `architecture` axis (a failed item is P2, P1 when behavior breaks), and each item is
closed by its named verification, not by impression. Read the diff and form findings before
the author's evidence («Независимость рецензии»). Also check:

- project ownership of Git/GitHub targets, including delegated plans; never use
  review or a board contract to authorize upstream mutations;
- behavior, edge/failure states, original acceptance and the causal relevance
  of the diff; a rewritten Task Contract must not hide goal drift;
- unnecessary wrappers/state/effects/branches/abstractions/comments;
- duplication versus existing components/hooks/utils/adapters/tests;
- repeated requests/computation, unstable dependencies, avoidable renders or
  fan-out;
- precise types, no dead code, no speculative generalization;
- external-link, UI/media, security, i18n, platform, board, and release contracts
  only when touched;
- adequacy of the proposed testing handoff for observable behavior, without
  running browser, API runtime, simulator, physical-device, or TestFlight QA in
  the review stage.

## Review-and-fix loop

1. Rank verified findings and cite `path:line` plus the failing condition.
2. Apply «Кто чинит находку» from the same section: patch P3 and a local P1/P2 yourself (one
   file, up to 20 lines, no contract change) with the smallest clear change. Return an
   `architecture` finding, two or more P1, or four or more P1+P2 to the implementer with the
   list and a request to revise «Решение до кода»; do not patch around the mechanism.
3. Add/update regression coverage when behavior changes.
4. Run only source-level checks after fixes: relevant static guards, lint,
   type checks, and focused unit tests. Do not open a browser or device; those
   checks start only after the reviewed commit enters `testing`.
5. Re-read the complete resulting task diff and repeat until no fixable finding
   remains.

Preserve unrelated changes. Do not use review to authorize backend mutations,
protected-path changes, redesign, broad migration, allowlist expansion, skipped
tests, reload/cache-bust hacks, or silent fail-open behavior.

## Handoff

```md
## Code Review and Repair
Fixed findings:
Returned to implementer:
Open findings/blockers:
Validation:
Residual risk:
```

Include the exact browser/device/runtime scenario for the `testing` handoff.
If no fix was needed, say so without inventing findings.

## Context
Backend edge da355d82 already deployed and independently passed landscape/square MISS/HIT and malformed BYPASS. The stored variant uses `w` and `surface`, not the client delivery revision. Existing browser immutable cache may still serve poisoned prior addresses.

## Goals / Non-Goals
Apply one stable dedicated `qc_rev=4` query at the actual ImageCardMedia web transport after optimization, including preoptimized or widthless plain src, provided square manifest candidate list and generated srcset. Same shared server/client render emits one URL; server preload derives actual rendered source. No native, API catalogue DTO, OG, PDF, unrelated host or storage policy changes. No time-based cache bust or production cache purge.

## Decisions
Use an explicit canonical HTTPS metravel.by or root-relative quest-cover path and conservative allowlist of public raw query parameters (unknown parameters may carry credentials). Do not reserialize or alter other parameters, fragments, ambiguous/malformed/signed or foreign URLs. Canonical dedicated revision is unique and placed last regardless of provided prior revision. Only positive integral dimensions and positive finite densities are canonical; responsive lists must use one descriptor kind and unique normalized positive values. Valid descriptors, spacing and order unchanged; unparseable, ambiguous or opaque source lists unchanged. Revision is only in actual browser emission, not image identity/storage or the native cached source.

## Risks / Trade-offs
Only future browser requests use the stable new URL; already-open old bundles cannot be retroactively corrected. No claim of production client acceptance until the precise frontend version is deployed with known accepted edge and checked in cold/warm browsers. Actual browser local fixture uses synthetic immutable old wrong shape and revised corrected shape; production is not mutated.

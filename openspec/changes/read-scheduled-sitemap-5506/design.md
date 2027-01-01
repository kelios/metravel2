## Context

The scheduled entry point at scripts/indexnow_daily.py calls parse_sitemap after one request. The supplied-document path already checks index structure and version identity.

## Goals / Non-Goals

Support flat and indexed sitemaps without changing scheduler, user state, notification destinations or batching.

## Decisions

Pass the exact URL, remaining byte allowance and absolute deadline from read_snapshot to the transport. Keep load_snapshot(read) as a one-argument adapter for supplied data with no network fallback. Use the existing NoRedirect opener and the POSIX alarm for the full operation. A second parser would duplicate integrity checks and could admit mismatched versions.

## Risks / Trade-offs

The producer may serve a newer version mid-read. Stop the run on the first invalid response. A later invocation can read a new complete version. Roll back to the flat server before restoring a root-only reader.

## Migration Plan

Compare recorded flat XML and real producer output in isolation under one 30 second budget. Verify the approved installed file hash and read-only load on the current flat site before switching the backend. Recheck URL, date and language parity and total duration after rollout.

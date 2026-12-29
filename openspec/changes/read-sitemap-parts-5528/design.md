## Context

Six Node programs use separate transports and page selectors. The Python schedule installs one file outside the checkout. The read-only dependency is the #5506 server contract.

## Goals / Non-Goals

Preserve page selection, inspection and city alias checks on both representations. Keep the current scheduled job on one root request. No UI, content, scheduler or server changes.

## Decisions

Use one sequential reader in scripts/lib. Verify the complete ordered list of same-origin /sitemap.xml?part=N links before reading parts. Reject redirects on part reads. Parse each urlset through the caller's selector and aggregate its rows before business checks. Reuse the complete URL list for the llms-full comparison and evaluate alternate links over all pages. Preserve site-watch clean retries. Independent parsing in each CLI would repeat index checks. Mirror the contract in indexnow_daily.py using supplied documents. Activation in the scheduled path requires separate load evidence.

## Risks / Trade-offs

The extra requests take time. Sequential loading bounds concurrency and avoids retaining every XML body. A failed part cancels that attempt. Validate old and new fixtures, cross-part checks and errors with Jest and Python unittest. Verify the installed copy and compare the live page list read-only after release. To revert after #5506, restore the flat server response first.

## Whole snapshot limits

The index lists `?part=N&amp;v=SHA256`. Its version covers the raw concatenation of all part bodies including final newlines. One pass over those bytes detects missing and mixed versions. A new server response with no usable matching version must fail the current attempt. The former unversioned index was never deployed.

The Django fixture contains 50001 locations and 300000 alternates in three parts totalling 34893714 bytes with the index. Four 12 MiB file budgets cover that fixture. Eight parts allow for both row and size boundaries. The aggregate row allowance is twice the old protocol limit. The previous 30 second HTTP timeout applies to the whole traversal, including a clean retry. All six Node consumers share the bounded HTTP adapter and keep their own selectors. The Python reader mirrors these checks on supplied data. The scheduled job accepts a flat response only.

## Producer grammar and identity

The root and fields follow maintenance/sitemap.py and maintenance/services/sitemap_files.py. XML 1.0, UTF-8, sitemap namespace, optional declared XHTML namespace. A page has a location, optional calendar date, change frequency and priority in that order, then alternate links. The shared corpus in __tests__/scripts/fixtures/sitemap-wire.json exercises both implementations. HTTPS verifies the certificate by default. Page identity uses the trimmed, once-decoded URL with unreserved percent escapes normalized. Alternate references do not count as pages.

## Standalone IndexNow admission

scripts/enable-prod-indexnow.sh lines 21–45 describe the previous daily entry and the proposed ten-minute schedule. The repository alone cannot prove which job is installed. No activation is included. Check the installed script hash, effective crontab, conflicting jobs, actual server timing, cache hit rate and egress before enabling anything. Review measured cost separately with the release operator. Hold the server switch until the compatible reader and budget are verified.

The scheduled init, check and run entry points request only the root once, up to 16 MiB and 30 seconds. An index stops the job before sync. No flag enables additional network reads. The existing guard exemption remains unchanged. Its historical rationale does not establish the actual schedule.

The following estimates apply only to a future separately approved activation.

- One future scheduled run reads one index and at most eight parts sequentially, up to 48 MiB and 30 seconds in aggregate. The flat fallback reads once, up to 16 MiB. No conditional GET savings are assumed.
- At six runs an hour, 144 daily traversals cost at most 1296 sitemap requests and 6912 MiB (6.75 GiB) of XML payload. Up to 10 paced notifications per run add at most 1440 requests per day to the external endpoint. The nonblocking lock prevents overlap. The 30 second limit applies to reading the snapshot.
- Installation would read twice more for init and check (up to 18 requests, 96 MiB). Each manual check adds one traversal. Neither operation has been run here.
- Local Django fixture with 50001 URLs and 300000 alternates on 29 December 2026 took four reads, 34893714 bytes, 1.189 seconds in the standalone Python reader on the development Mac. At that size the proposed cadence would read 5024694816 bytes daily in 576 requests. This excludes network time, server work and protocol overhead. Replacing the date in part three was rejected by both clients. Production measurements and operational approval remain outstanding.

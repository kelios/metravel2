## Context

The five compiled `index:quests-country` files have 7,896 bytes after the guard strips loader metadata. The measured Brotli results span 2,688 to 2,711 bytes. Additional historical results reach 2,717 bytes. Canonicalizing 48 Metro ID positions yields the same digest and 2,657 Brotli bytes. Replacing hashed names has no effect.

## Decisions

- Report and compare the actual measured bytes. Canonicalizing source before compression would change what the guard measures and break comparability with prior builds.
- An opt-in `brotliJitterBytes` applies only to the Brotli measurement of a named owner with a marker and a rounded KiB limit. Limit the allowance to 32 bytes, which covers the observed 29-byte spread. The rounded ceiling plus the allowance permits 2,745 bytes at the restored 2.5 KiB budget, down from the temporary limit of 2,815.
- Reuse the guard's byte-limit diagnostics and retain the allowance when regenerating config. Exact delivered, eager, total, raw and gzip budgets use their existing comparisons.

## Validation and rollback

Test equal raw sizes with different Brotli sizes, one byte beyond the effective boundary, invalid configuration and regeneration. Replay the five archived builds, verify measured sizes against the original reports and check the next canonical publication. Revert the isolated task commit to restore the previous policy.

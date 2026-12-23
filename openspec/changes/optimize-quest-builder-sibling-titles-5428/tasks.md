## 1. Bounded reuse

- [x] 1.1 Cache short title copies per locale and preserve exact lookup/ordering and full detail reads.
- [x] 1.2 Add focused multi-quest read-count, fallback and output-equivalence test.

## 2. Validation

- [x] 2.1 Record paired CPU/wall/RSS and exact output parity, separately distinguishing stress and representative fixture.
- [x] 2.2 Pass focused projection, CLI, packager, score tests and strict OpenSpec validation.
- [ ] 2.3 Independent review, explicit-path commit and centralized release handoff.
- [ ] 2.4 Exact deployment acceptance, worker capacity/health and guest checks.

## Evidence

- Exact base `6b79bb30e8d9f740224743e506b65640cf6a25c6`, Node 22.24.0, regular-file stdin, `NODE_ENV=production QUEST_WEB_OUTPUT=ndjson-v1`, `--max-old-space-size=128 --max-semi-space-size=1`. Synthetic, no production data or load.
- Representative fixture SHA256 `feaa571308bba6cffc3b8fa2c0e89e838c98de79c239623ade594cf8e9a916ae`: 400 quests ×5 locales; explicit 40 distinct logical city aliases ×10; actual output 2000 detail +40 city +1 country. Every output byte matches SHA256 `e068e45decfb79cafeee11d07820a8ded48699cd933c13d75b8ee9aaff3b9dee` across all 5 baseline/candidate pairs.
- CPU user+sys seconds baseline 7.19/8.14/4.87/7.05/5.89 (median7.05); candidate 4.07/5.44/4.48/5.29/4.08 (median4.48, -36.5%, every pair improved). Wall baseline 11.53/18.00/5.03/11.54/7.96 vs candidate4.07/6.36/4.73/8.86/4.11. Max process RSS183.4→198.6 MB (+8.3%; load varied). This Mac measurement is not a production Linux CPU or cgroup proof.
- Separate dense stress fixture initially used 40 physical city IDs but legacy aliases merged them into one logical city: two baseline CPU8.80/8.42 vs candidate6.68/6.41, average -24.0%, byte parity SHA256 `01604d741cf094521e69b78dca0f63afcbdfd11709ac627d47d47841b0f2d6b2`. Do not count as representative pairs. Profile identified repeated sibling parse/get, repeated title sort and GC.
- Invalid unused bundle: both exact packaged CLIs exit 1 with identical generic refusal/partial output. Partial locale fixture output parity SHA256 `9fe22021e881f309caf761d38854875cb1c3dc3b8f9a4ed53ff2b6e491ce1e54`. UTF-16 standalone copy preserves lone surrogate code units in direct Node probe.
- Canonical quality-lock focused suite 4/4, 58/58 (projection, CLI, packager, page depth); strengthened projection exact full-read counts 32/32 under normal lock. Targeted ESLint and strict OpenSpec passed. Independent review and official release queue remain required; no production acceptance claimed.

---
name: metravel-quest-writer
description: "Author and publish MeTravel city quests with verified routes, stories, images and finale video. Use for a complete quest or a requested outline, draft or rewrite."
---

# Metravel Quest Writer

Create an evidence-based walking quest that reads as one story and can be represented by the existing metravel quest contract.

## Read first

- `AGENTS.md` is inherited; do not reread it.
- Load only the quest content/media/authority headings required by the request.
- `.claude/skills/metravel-quest/SKILL.md` — the canonical quest core: authority block, roles, hard numbers, prohibitions and pipeline. Open only the `references/*.md` file the step needs (`research-route`, `questions`, `kids`, `data-format`, `author-brief`, `upload-after`, `live-edit`). On conflict the core and its references win over this skill.
- `references/child-quest-design.md` for any child, family, fairy-tale, park, amusement, or teen quest; select one primary age band before route or story design.
- `$metravel-child-quest-visuals` when the request includes a child or teen cover, image prompt, or visual series.
- The nearest current `scripts/*-quest-data.js`, migration script, quest API types, and `utils/questAdapters.ts` before producing repository data.

## Authority gate

- Authority is defined once in `.claude/skills/metravel-quest/SKILL.md` → «Полномочия» (with the exceptions recorded in `AGENTS.md` §4); do not restate or narrow it here. In short: an owner order to make a quest is an order for the full cycle to production; a risky question becomes a free answer without asking; confirmation is needed only for own-initiative edits of published text, unpublishing, and a new city with alias risk.
- The Codex session taking a full quest order owns it through production. At pickup, reconcile the board description and its Done gate with “Карточка нового квеста” in the core skill. Use the same task for prose, translations, generated art, finale video, poster and verification. Commission an independent review under the core skill’s `references/quality-score.md`. A request limited to a draft or a specific asset ends at that deliverable.
- Keep tokens in approved env/secret files and never print them. Take an ignored rollback snapshot before changing an existing remote quest.

## Route and story contract

- Check the paginated `GET /api/quests/` and fetch the existing routes for the city. Preserve the quest and step identifiers when revising an existing story. For a second route in the same city, reuse the city record and give the distinct story its own quest ID. Check overlap and choose narrative sources using the core skill’s `references/research-route.md`.
- Build 8–12 meaningful must-see steps in a walkable sequence without backtracking. For a child quest, use the shorter age-specific limits in `references/child-quest-design.md` instead of padding the route to 8 steps. Put optional stops only where they naturally fit; do not make them blocking.
- Keep the route compact: total straight-line length of consecutive legs ≤4 km for an adult walking quest (≈4.5–5 km on streets), each leg ≤1.2 km, and the whole route inside one contiguous city zone. Do not pull a distant must-see (2+ km away) into a walking quest and do not rely on "take a tram between points" — that place belongs to another quest layer. Verify with `npm run quest:gates -- --source=<draft>` (route geometry, budgets via `--max-route-m`/`--max-leg-m`) before publishing.
- Every step marker must stand on a concrete physical object that the story/task is about — a building, monument, sign, or entrance the player actually sees on arrival. Theme-only "umbrella" points without an address (e.g. "the city's underground", "the courtyards") are a defect. If the phenomenon is hidden (underground, interiors, the past), place the step on a concrete operating visitable venue (museum, exhibition, tour entrance) with `poi_info` (hours/ticket/website) and an outside-observable task, and first verify the venue is actually open — a building closed for renovation is not a valid step object.
- Check real pedestrian feasibility, access restrictions, opening hours, unsafe crossings, seasonal closures, and whether a place can actually be observed from the public route. State accessibility or schedule limitations instead of hiding them.
- Give the player a reason to act in the intro. At every required stop a discovery changes what the player knows or can do and motivates the next move. Resolve the opening question in the finale using those discoveries. Retell the story with optional stops skipped, following rule 3 in the core skill’s `references/questions.md`.
- Read the owner-selected Bokhan example and use the story-without-the-task check in rule 3 of `references/questions.md` before handing the draft to review.
- Write as an engaged human guide: concrete, concise, on `ты`, without boilerplate, bureaucratic phrasing, emoji, or generic headings.
- For children, use words the selected age band can say, picture, and act on. Describe what an object does, resembles, or wants before naming its material, architectural category, or adult historical term. Keep unavoidable terms out of the task answer unless the story teaches them first.
- Distinguish verified history from local legend. Do not invent quotations, people, events, etymologies, architectural details, or visible features.
- Verify current facts with web research. Prefer official venue/city sources, heritage registers, museums, primary documentation, and reputable reference sources; keep source URLs in an ignored working artifact.
- Optional museums, viewpoints, cafes, or themed stops must include verified hours and an official site when available. Mark hours as time-sensitive and recheck them before publication.

## Step quality contract

Each main step must contain `title`, `location`, `story`, `task`, `hint`, `answer_pattern`, `lat`, `lng`, and `mapsUrl`.

Use a task only when all are true:

1. The answer is unambiguous and verified.
2. The player can observe it while standing at the point.
3. The story and hint do not reveal it.
4. The observed object is stable across season, viewpoint, and routine maintenance.

Prefer tasks that ask the player to:

- identify a distinctive symbol, object, person, animal, dish, or local feature;
- read a clearly visible date, name, or inscription verified from reliable imagery;
- find a stable hidden detail;
- identify what a monument or relief depicts or symbolizes.

Avoid unstable counting, obscure architectural terminology, subjective shapes or levels, facts invisible on site, and answers that a winter visit hides (fountains under covers, ground-level plaques, small inscriptions above 3 m, living trees, tenant signage). If no reliable observation question exists, use a purposeful `any_text` instead of a brittle quiz, but keep the quest threshold: at least 6 required steps with a checkable answer and at most 3 `any_text` among required steps. Each checkable answer is confirmed by two sources, at least one of them a photo of the object, plus evidence that the object is still in place. An answer that can be googled, read on Wikipedia or seen in a photo is acceptable: never reject a question, a quest or a city for that (owner rule, 2026-12-23). The connected legend matters most. Choose the audience before the route by the core skill’s «Главное в квесте» table (`first-visit`, then `for-locals`, then `city-event`); puzzles and logic belong to `hard` quests.

Owner rules on tone and memorial content (hel-fishermen case, 2026-07-31):

- Never build a task on death arithmetic: no "how many people are buried/died/were executed", "what year did he die", "how long did he live", "how old was he" at a grave or memorial. A memorial point itself is acceptable, but its task must target a symbol, meaning, or stable non-funerary detail. Dates unrelated to death are fine.
- Keep the quest tone uplifting overall: tragedy may be part of one point's story, but at most 1–2 memorial points per quest, never at the start or finale, and the through-line must be legends, local culture and peoples (language, traditions — e.g. the Kashubians), living personalities, records, and food. A memorial next to the start becomes an optional "prologue" step (`answer_pattern.type='any'`). Re-read all stories before publishing: if death dominates most steps, rewrite the tone.
- Ask for an object's name (villa, house) only when photo evidence confirms the inscription physically exists on site; otherwise the step becomes unanswerable and blocks quest completion (willa Jeannette case).
- Every city walk, however short, includes a visible optional snack stop around the midpoint. Give the player its name, address and a verified example of food available. Follow the core skill’s `references/research-route.md` for current sources, Google Maps reviews, detour limits and route selection.

Hints direct attention but never contain the answer, a synonym, a partial phrase, an exact count, or an answer range. Check answer tokens against `title`, `location`, `story`, and `hint` before handoff.

## Answer patterns

- `any`: intro, navigation-only, or optional pause.
- `exact`: one indisputable short value, usually a number or year.
- `exact_any`: a stringified JSON array of accepted words/phrases. RU/BE case forms of words with 4+ letters are accepted by `utils/questAnswerMorphology.ts`; list synonyms, local names, transliterations, word orders, stem alternations (орёл/орла), short words, and spaced vs hyphenated spellings.
- `range`: a stringified `{ "min": n, "max": n }` for one count confirmed by two sources; ±1 only when n ≥ 3 and the counting boundary is named in the task text.
- `any_text`: a stringified `{ "min_length": n }` for a genuine reflective response.
- `any_number`: any numeric observation when the exact number is intentionally irrelevant.
- `approx`: a stringified `{ "target": n, "tolerance": n }` only when an approximate measurement is the actual task.

Match the task grammar to the checker. A prompt asking for a number must not use a text minimum that rejects a one-character answer. Respect the current normalization in `buildAnswerChecker`: lowercase, collapsed whitespace, punctuation removal, and `ё` → `е`.

## Data and identity

- Follow the nearest current data shape instead of relying on memory. The expected quest-level fields include `quest_id`, `title`, `city`, `meta`, `storage_key`, `intro`, `steps`, and `finale`.
- Use stable kebab-case `quest_id` and `step_id`. Never change `quest_id`, `step_id`, or `storage_key` for an existing published quest unless a separately approved migration explicitly requires it.
- Keep `order` equal to the real walking order. Reordering an existing quest must preserve step identity and use the repository's collision-safe two-phase order update.
- Use decimal coordinates and coordinate-based Google Maps URLs when that is the current project convention.
- Confirm the country contract and the matching ISO code/Russian label in the catalog helpers before adding a country that is not already represented.

## Workflow

1. Classify the request as outline, authored draft, repository implementation, existing-quest rewrite (`references/live-edit.md`), or publication. For child/family scope, also set one primary age band and classify the route as public walk, ticketed venue, or hybrid.
2. Apply the authority block of the core skill.
3. Check for duplicate city/quest entries and inspect the current API/data contract.
4. Research candidate places and sources; select the narrative theme and public walking route. For child/family scope, audit age fit, adult accompaniment, toilets/rest points, road and water hazards, paid or booked access, seasonality, and a weather fallback.
5. Order the route, estimate realistic duration/distance, and remove backtracking or inaccessible detours.
6. Draft intro, the general 8–12 steps or the selected child-band step count, optional non-blocking stops, and finale in `.codex-temp/quests-plan/<city>/<quest_id>-quest-data.js` — never in `scripts/` until every gate is green (an unfinished data file there breaks the shared pre-commit, #2228). For a full order, generate the cover and each illustration required by the scenario with `image_gen` as soon as the setting and story are established, then inspect the images.
7. Audit every fact, transition, task, hint, and answer pattern. Record unresolved uncertainty instead of inventing content.
8. Hand coordinates to `$metravel-quest-geo-verifier`; run `scripts/quest-geocheck.js` when available and resolve every real WARN/FAIL before publication.
9. When repository implementation is requested, use the current data/migration pattern and route code/contract changes to `$metravel-quest-expert`. Keep the migration idempotent and perform its documented dry run.
10. Run `npm run quest:gates -- --source=<draft>` until it exits 0. Have an independent reviewer read this version, including the snack stop and the complete story, against the core skill’s `references/quality-score.md`. Record the review for each quest in the task when one exists. Proceed only when the rubric passes at ≥8/10. After revisions, repeat the affected checks and review before moving the file to `scripts/` and rerunning the gates.
11. Publish per the authority block (`migrate-quest-from-file.js --dry-run`, then `--apply`; `status=1` means published immediately). The create request includes the reviewed cover from `assets/quests/<camelCaseId>/cover.png`. Verify the live cover and page per §2 of `upload-after.md`. Attach the scenario illustrations to their steps, then render and upload the finale MP4 and poster with the local ffmpeg workflow in `metravel-quest-finale`. Follow the core skill’s `references/upload-after.md` for scoped uploads and production media checks. Re-fetch the quest and verify the authenticated mobile flow and printable view.
12. After publishing a new Russian quest or editing its source, include translation preparation, independent review, and authorized publication for all content locales in the same authoring pass. Follow `docs/features/quests.md` → «Перевод квеста» for exact `quest:translate` commands, before/after status, manual-translation preservation, and rollback; do not report authoring complete while required translations remain stale or missing.
13. Close the full order after the production media URLs serve the intended assets and `npm run quest:scan-media-gaps -- --quest-id=<ids>` exits 0. Repair a gap in the current quest task and rerun the check.

## Handoff

Return a compact `Quest Writer Handoff` with:

- mode completed: outline, draft, repository data, or published;
- quest id, city, theme, primary age band, venue model, step count, route direction, and estimated duration;
- fact/source coverage, answer-pattern audit and geo result. For a reviewed quest, show the owner the snack stop, the story from opening question to payoff, the independent score out of 10 and a reference to the review;
- changed files or remote objects, rollback snapshot when applicable, validation run, and blockers; for a full order, include the live quest URL and the scoped media check result.

Route small edits to existing quest content to `$metravel-quest-editor`, quest UI/code to `$metravel-quest-expert`, and coordinate-only work to `$metravel-quest-geo-verifier`.

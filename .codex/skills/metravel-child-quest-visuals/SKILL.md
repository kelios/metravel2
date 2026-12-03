---
name: metravel-child-quest-visuals
description: "Create or replace age-appropriate illustrated metravel quest covers and visual series. Use for child/family/teen watercolor, animation, fantasy, adventure, or age-band art direction."
---

# Metravel Child Quest Visuals

Create quest art that communicates a child's role, goal, and adventure before it communicates architecture or tourism.

## Read first

- `AGENTS.md` is inherited. Read `docs/ICON_ART_PROMPTS.md` and only the relevant
  quest/media headings in `docs/RULES.md`.
- `constants/modernMattePalette.ts` for brand accents.
- `../metravel-quest-writer/references/child-quest-design.md` for age, story, safety, and language fit.
- The production quest bundle and neighboring child covers before replacing an existing image.
- The built-in `imagegen` skill completely before generation.

## Select one age mode

| Primary age | Visual mode | Required feeling | Avoid |
| --- | --- | --- | --- |
| 5–7 | soft watercolor storybook | one friendly helper, one clear goal object, gentle magic, simple silhouette | busy city panorama, scary stakes, tiny clues, realistic documentary photo |
| 8–10 | animated fairy-tale adventure | active mission, expressive original characters or enchanted city objects, readable clue trail | passive postcard, schoolbook diagram, franchise imitation |
| 11–14 | cinematic animated mystery or graphic-novel fantasy | agency, layered evidence, urban discovery, sophisticated light and composition | preschool mascots, babyish proportions, generic adult travel photography |

Do not average several bands into one style. When the product has separate child and teen quests, build two related visual families rather than one compromise.

## Visual contract

- Make the quest premise visible: show who needs help, what was lost or changed, and what kind of clue the player will follow.
- Anchor fantasy in a recognizable route setting, but do not invent readable signs, monuments, murals, or historical claims.
- Prefer watercolor, gouache, painterly animation, storybook fantasy, or an age-appropriate graphic-novel look. Quest covers may be illustrated; travel/article photo rules remain unchanged.
- Use the MeTravel warm-orange accent `#f5842c`, cream `#fff8f3`, muted sage `#7a9d8f`, and blue-grey `#8a9aa8` without turning the scene neon.
- Keep the focal character or clue inside the central safe area. **Quest cover output is landscape 3:2, final `1536x1024` PNG or WEBP** — the catalog card slot is 1.4615 and crops with `contain` only, so 3:2 leaves a 2.6% flat gutter while 16:9 leaves 17.8% and a square master leaves 31.6% (prod measurement 2026-09-19, #1987). The square frame the `QuestForCityCard` tile needs comes from the manifest derivative `src_square`/`square_320` (#1558), never from the master. `scripts/lib/questCoverAspect.js` rejects anything outside 1.30…1.80 in every upload script.
- Keep space and contrast for the card's title overlay. Do not bake title copy into the image.
- Use only original characters. Never imitate protected book, film, game, toy, or cartoon identities.
- No generated text, letters, numbers, logos, watermarks, fake URLs, horror, weapons-as-play, unsafe child behaviour, or identifiable real children.
- Do not make material or architectural terminology the visual hook. A child follows a sleeping lion, runaway ball, lost song, escaped drawing, secret symbol, or magical map—not “bronze”, “facade”, or “architectural layer”.

## Workflow

1. Read the quest title, primary age, role, goal, stakes, midpoint turn, finale, and route landmarks.
2. Reduce the cover to one sentence: `<child role> helps <character/object> achieve <goal> by following <clue type>`.
3. Choose the age mode and one recurring visual grammar for the whole series.
4. Build a prompt with: use case, quest premise, original subject, real route anchor, age mode, 3:2 landscape composition, MeTravel palette, central safe area, and negative constraints. For a prompt-only request, return the prompt here.
5. Generate with the built-in `image_gen` tool. Use one call per distinct cover.
6. Inspect the full image and final crop. Reject adult postcard photography, illegible micro-detail, accidental text, extra limbs, copied characters, frightening expressions, or a scene that does not reveal the quest premise.
7. Save the selected raster in `assets/quests/<questAssetDir>/cover.png` and store the exact prompt in the neighboring `PROMPT.md`.
8. For a design-only request, return the verified local artwork. For an ordered quest or cover, upload the image in the same task under `metravel-quest` → «Полномочия». Save a rollback/catalog snapshot before replacing existing media, update only the intended quest IDs, then re-fetch every `cover_url`.
9. Verify the catalog card and representative detail pages in a real browser; check screenshots, console errors, and failed media requests.

## Prompt skeleton

```text
Use case: illustration-story
Asset type: 3:2 landscape MeTravel quest cover for ages <band>
Quest premise: <role, helper, goal, stakes, clue>
Scene: <recognizable route anchor transformed through gentle fantasy>
Subject: <one original focal character or enchanted object in action>
Style: <selected age mode>, warm hand-painted texture, polished animation background
Composition: landscape 3:2, central-safe focal action, clear depth, title-overlay contrast
Palette: warm orange #f5842c, cream #fff8f3, muted sage #7a9d8f, blue-grey #8a9aa8
Constraints: original characters, child-safe action, story readable without text
Avoid: text, letters, numbers, logo, watermark, photorealistic travel postcard, copied franchise, horror, clutter
```

## Validation

- State the selected age band and visual mode.
- Compare the series side by side for palette, character scale, line/paint treatment, lighting, and clue readability.
- Run `npm run check:image-architecture`, `npm run audit:prompts`, and the skill validator when skill or prompt files changed.
- Return `PASS`, `FIXED`, `FAIL`, or `VERIFY_PENDING` for the production browser pass.

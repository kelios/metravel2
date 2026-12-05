# Cover prompt — quest `valletta-knights-grand-harbour` («Квест по Валлетте: город, выстроенный после осады»)

Схема: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста). Кадр — ЛАНДШАФТ 3:2,
`1536x1024`, БЕЗ текста. Выход: `cover.png` в эту папку (гейт `scripts/lib/questCoverAspect.js`
пропускает только 1.30…1.80). После генерации — пробный прогон
`node scripts/upload-missing-quest-covers-prod.js --api-url=https://metravel.by --quest-id=valletta-knights-grand-harbour --dry-run`,
затем та же команда с `--apply` (`upload-after.md` §4).

В кадре нет ответов шагов: ни пушек салютной батареи, ни статуй (дети Шортино, де Валетт,
королева Виктория), ни циферблатов собора, ни колонн гауптвахты и храма в Нижних садах —
только панорама Великой гавани с городскими стенами. Верхняя треть кадра — спокойное небо
под заголовок. Людей крупным планом нет.

```text
Use case: MeTravel walking quest cover.
Asset type: landscape travel illustration, 1536x1024, 3:2.
modern matte travel iconography for MeTravel, warm and friendly, soft diffused lighting,
clean tasteful design, cohesive icon-set look, crisp edges, high detail but not busy,
warm flat illustration, soft gradients within shapes, storybook travel mood, no outline,
dominant warm orange #f5842c with muted teal and warm cream support colors,
Valletta seen from the Grand Harbour at warm late-afternoon light: honey-coloured limestone
bastion walls rising straight from deep blue water, above them a dense skyline of flat-roofed
sandstone houses with a few closed wooden balconies, the large round dome of the Carmelite
church and a slender pointed white spire standing out above the roofs, across the water on the
right the low sandy-stone fort Sant'Angelo on its point, a small colourful traditional Maltese
water taxi boat and a white sailboat on calm water in the foreground, a few palm tops on the
ramparts.
Constraints: wide landscape 3:2 composition, 1536x1024, city centered in the lower two thirds,
generous clear sky in the upper third for a title. No text, no words, no letters, no logos,
no cannons, no statues, no clocks, no columned temples, no close-up people, no neon colors,
no glossy 3d, no photorealism, no harsh shadows.
```

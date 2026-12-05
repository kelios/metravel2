# Cover prompt — quest `dublin-molly-malone` («Квест по Дублину: в поисках настоящей Молли»)

Схема: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста). Кадр — ЛАНДШАФТ 3:2,
`1536x1024`, БЕЗ текста. Выход: `cover.png` в эту папку (гейт `scripts/lib/questCoverAspect.js`
пропускает только 1.30…1.80). После генерации — пробный прогон
`node scripts/upload-missing-quest-covers-prod.js --api-url=https://metravel.by --quest-id=dublin-molly-malone --dry-run`,
затем та же команда с `--apply` (`upload-after.md` §4).

В кадре нет ответов шагов: ни табличек и надписей, ни бронзовых женщин на скамье, ни розового дома
с буквами, ни керамических фризов, ни фонарей с морскими конями, ни музыканта с гитарой — только
река, пешеходный мост и набережная, по которой идёт маршрут. Тачку торговки (ответ — спицы её колеса)
и саму статую в кадр не ставим, поэтому в промпте тачки нет.

```text
Use case: MeTravel walking quest cover.
Asset type: landscape travel illustration, 1536x1024, 3:2.
modern matte travel iconography for MeTravel, warm and friendly, soft diffused lighting,
clean tasteful design, cohesive icon-set look, crisp edges, high detail but not busy,
warm flat illustration, soft gradients within shapes, storybook travel mood, no outline,
dominant warm orange #f5842c with muted teal and warm cream support colors,
Dublin river Liffey on a mild winter afternoon at golden hour: a slender white cast-iron
pedestrian footbridge with a single shallow arch and delicate lattice railings spanning
calm teal water in the centre, a row of narrow colourful Georgian townhouses and pub
facades along the quay behind it, a distant green copper dome on the skyline, soft low sun
and a few light clouds after rain, wet reflective stone quay in the foreground along the river wall,
a walking traveler with a small backpack and an umbrella seen from behind on the quay,
seagulls over the water.
Constraints: wide landscape 3:2 composition, 1536x1024, main subject centered, generous sky.
No text, no words, no letters, no numbers, no signs, no plaques, no logos, no statues, no carts,
no wheels, no horses or donkeys, no sea creatures, no ornate lamp posts, no neon colors,
no glossy 3d, no photorealism, no harsh shadows.
```

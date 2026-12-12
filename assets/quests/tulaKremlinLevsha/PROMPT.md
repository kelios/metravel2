# Cover prompt — quest `tula-kremlin-levsha` («Квест по Туле: кремль и мастера Левши»)

Схема: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста). Кадр — ЛАНДШАФТ 3:2,
`1536x1024`, БЕЗ текста. Выход: `cover.png` в эту папку (гейт `scripts/lib/questCoverAspect.js`
пропускает только 1.30…1.80). После генерации:
`node scripts/upload-missing-quest-covers-prod.js --api-url=https://metravel.by --quest-id=tula-kremlin-levsha`.

В кадре нет ответов шагов: ни каменной азбуки с плитками, ни портика с колоннами музея, ни князя
со знаменем, ни городового, ни стелы с винтовками, ни надписей на постаменте Петра, ни фигур у
проходной — только кремлёвская стена с башнями и пешеходная улица к реке, по которым идёт маршрут.
Людей крупным планом нет. Сезон нейтральный (квест круглогодичный): ни снега, ни листопада.

```
modern matte travel iconography for MeTravel, warm and friendly, soft diffused lighting,
clean tasteful design, cohesive icon-set look, crisp edges, high detail but not busy,
warm flat illustration, soft gradients within shapes, storybook travel mood, no outline,
dominant warm orange #f5842c with muted teal and warm cream support colors,
the red brick Tula Kremlin wall with swallow-tail merlons and two round towers with green
tented roofs, seen from a pedestrian street of old two-storey merchant houses with stucco
decoration and black lanterns that leads gently down toward a calm river embankment,
the white bell tower with a golden spire of the cathedral rising behind the wall,
a hint of a large copper samovar silhouette and a gingerbread-colored decorative pattern
woven subtly into the paving and shop awnings, green trees in late summer,
a walking traveler with a small backpack seen from behind on the street, tiny and not in focus.
Wide landscape 3:2 composition, 1536x1024, main subject centered, generous sky with space for a
title at the top. No text, no words, no letters, no logos, no statues, no monuments in close-up,
no snow, no neon colors, no glossy 3d, no photorealism, no harsh shadows.
```

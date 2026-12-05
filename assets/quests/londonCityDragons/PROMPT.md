# Cover prompt — quest `london-city-dragons` («Квест по Лондону: зверь, который стережёт Сити»)

Схема: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста). Кадр — ЛАНДШАФТ 3:2,
`1536x1024`, БЕЗ текста. Выход: `cover.png` в эту папку (гейт `scripts/lib/questCoverAspect.js`
пропускает только 1.30…1.80). После генерации — пробный прогон
`node scripts/upload-missing-quest-covers-prod.js --api-url=https://metravel.by --quest-id=london-city-dragons --dry-run`,
затем та же команда с `--apply` (`upload-after.md` §4).

В кадре нет ответов шагов: ни статуй и их предметов, ни резных дверей, ни колонки с эмблемами,
ни мемориальных надписей — только панорама Сити с реки. Людей крупным планом нет; место для
заголовка — спокойное небо в верхней трети.

```text
Use case: MeTravel walking quest cover.
Asset type: landscape travel illustration, 1536x1024, 3:2.
modern matte travel iconography for MeTravel, warm and friendly, soft diffused lighting,
clean tasteful design, cohesive icon-set look, crisp edges, high detail but not busy,
warm flat illustration, soft gradients within shapes, storybook travel mood, no outline,
dominant warm orange #f5842c with muted teal and warm cream support colors,
the City of London seen across the River Thames on a crisp winter afternoon at golden hour:
the great white dome of St Paul's Cathedral on the left, a cluster of modern glass towers
with soft reflections in the centre, the tall fluted stone column of the Monument with its
gilded top among old rooftops, a long low concrete bridge with three flat spans crossing the
calm river, a red double-decker bus as a tiny distant shape on the bridge, a small river boat
on the water, bare plane trees along the embankment, warm lights in a few windows.
Constraints: wide landscape 3:2 composition, 1536x1024, main subject centered low, generous calm
sky in the upper third for a title. No people in close-up, no statues in foreground, no dragons,
no text, no words, no letters, no logos, no neon colors, no glossy 3d, no photorealism,
no harsh shadows.
```

# Cover prompt — quest `edinburgh-royal-mile-bobby` («Квест по Эдинбургу: кто сторожит Королевскую милю»)

Схема: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста). Кадр — ЛАНДШАФТ 3:2,
`1536x1024`, БЕЗ текста. Выход: `cover.png` в эту папку (гейт `scripts/lib/questCoverAspect.js`
пропускает только 1.30…1.80). После генерации — пробный прогон
`node scripts/upload-missing-quest-covers-prod.js --api-url=https://metravel.by --quest-id=edinburgh-royal-mile-bobby --dry-run`,
затем та же команда с `--apply` (`upload-after.md` §4).

В кадре нет ответов шагов: ни драконов, ни оленей, ни щитов и гербов, ни масок и
колодцев, ни книг, ни статуй (Бобби, герцог, генерал на скамейке, поэт), ни надгробий,
ни табличек и надписей, ни корон, ни шлемов и пожарных — только Старый город по гребню холма
с ажурным шпилем Сент-Джайлс и замком. Пёс — лишь как маленький силуэт без породы вдали или вовсе без него. Верхняя треть
кадра — спокойное зимнее небо под заголовок. Людей крупным планом нет.

```text
Use case: MeTravel walking quest cover.
Asset type: landscape travel illustration, 1536x1024, 3:2.
modern matte travel iconography for MeTravel, warm and friendly, soft diffused lighting,
clean tasteful design, cohesive icon-set look, crisp edges, high detail but not busy,
warm flat illustration, soft gradients within shapes, storybook travel mood, no outline,
dominant warm orange #f5842c with muted teal and warm cream support colors,
Edinburgh Old Town on a crisp winter afternoon: a long cobbled street running downhill along
a ridge, tall narrow grey-stone tenement houses with many chimneys and steep slate roofs on
both sides, warm lit windows, the open stone lantern spire of St Giles' Cathedral rising above
the roofs, the castle on its dark rock at the top of the ridge in the distance, a light dusting
of snow on the roofs and a few bare trees, soft low golden sun.
Constraints: wide landscape 3:2 composition, 1536x1024, town centered in the lower two thirds,
generous clear pale winter sky in the upper third for a title. No text, no words, no letters,
no logos, no statues, no dogs in close-up, no dragons, no deer, no shields or coats of arms,
no masks, no crowns, no helmets, no firefighters, no fountains or wells, no books,
no gravestones, no close-up people, no neon colors, no glossy 3d, no photorealism,
no harsh shadows.
```

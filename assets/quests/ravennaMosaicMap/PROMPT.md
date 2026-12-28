# Картинки для ravenna-mosaic-map

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: акварель и гуашь с тонкой линией, 3:2, без надписей, букв и цифр. Кирпич, терракота, светлый мрамор, вечернее золото. Важное не ставить в нижние 10 %, запас под кадр 16:9.

Данте: около пятидесяти пяти, худой, профиль с горбинкой, длинное красное платье и капюшон. В финале он светлая полупрозрачная тень, живой и с достоинством. Братья-францисканцы: старый худой и молодой круглолицый, серо-коричневые рясы, верёвочные пояса. Посланцы Флоренции: важный полный и худой нервный. Портретного сходства не требовать.

**Обложка.** 1519 год, ночь. Двое посланцев при фонаре приподняли край каменной плиты и растерянно смотрят вниз. Крупно лица, руки, край плиты и сухие листья лавра. Сам саркофаг целиком не виден. В тёмной стене вдали горит одно окно.

**Сцена 1, гость** (к шагу 2-murale-dante). Данте пишет у окна в доме правителя, хозяин тихо ставит рядом лампу. За окном крыши и сумерки.

**Сцена 2, ручка насоса** (к шагу 8-quadrarco). Май 1865 года, день. Двое каменщиков вынули камень из старой кирпичной стены, за ним край деревянного ящика. Студент в сюртуке подносит свечу.

## Финал: живая легенда, пять поз

Рисованные позы, камера неподвижна, реплики идут титрами при монтаже, на самих рисунках букв нет.

| Поза | Что происходит | Реплики (титры) |
| --- | --- | --- |
| 1. Ночь, дворик | Братья несут закрытый ящик на цыпочках, тень Данте идёт следом и сама придерживает угол | Старый брат: «Тише. Поэта несём». Данте: «Ад я прошёл. Пройду и дворик» |
| 2. 1519 год, посланцы | Полный посланец держит край плиты, худой достаёт лист лавра. Из-за угла выглядывают братья | Посланец: «А где поэт?» Молодой брат: «Гуляет. Он привык» |
| 3. 1780 год, стройка | Кардинал прижал палец к губам, свидетели повторили жест, ризничий за их спинами пишет в книге | Кардинал: «Мы ничего не видели». Ризничий: «Так и запишу» |
| 4. Май 1865 года | Каменщик с ручкой насоса, за вынутым камнем угол ящика, рядом студент со свечой. Данте выглядывает из-за стены | Каменщик: «Я только насос чинил!» Данте: «Наконец-то. Затекла спина» |
| 5. Сентябрьский вечер, наши дни | Гостья из Флоренции протягивает кувшин масла горожанину, между ними лампа. Данте наклоняется к зрителю | Горожанин: «Масло берём. Лопату оставьте». Данте: «Береги гостей. И запоминай, что куда кладёшь» |

Напутствие: последняя реплика Данте, титр держать дольше остальных.
Тень Данте, жесты и реплики придуманы, это сказка поверх фактов. Настоящие в позах дворик, листья, клятва 1780 года, ручка насоса и масло.

**Не показывать на обложке и в сценах** (разгадка): монахов, лаз в стене, тень Данте; на обложке также ящик; в сцене 2 подпись на досках.

**Не показывать нигде** (ответы шагов): башню Сан-Витале с её гранями; воина в шлеме; круглую колокольню; стену «дворца» с рядом арок; саркофаг целиком, в том числе на обложке; решётку, забор или ворота; шишку и любое навершие купола.
Не показывать также кости, череп, вывески, современные машины.

## Готовые файлы (28.12.2026)

- art/cover.png → обложка
- art/scene-guest.png → шаг 2-murale-dante
- art/scene-pump.png → шаг 8-quadrarco
- финал: живая сцена, `scene.json` рядом с этим файлом

## Точные промпты

### ravenna-mosaic-map-cover

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm brick, terracotta and pale marble, evening gold, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Ravenna, a dark night in 1519, close view. Two Florentine envoys of 1519 in rich dark travelling cloaks and flat caps, one stout and self-important, one thin and nervous, have just lifted the edge of a heavy pale stone slab and look down in bewilderment. The lantern in the thin man's hand lights their faces from below. Only the near edge of the slab, their hands and a drift of dry laurel leaves are visible, the picture is cropped so that the stone object itself is never seen as a whole. One leaf has settled on the stout man's cap. Behind them a plain old brick wall with a single small lit window far away. Do not show anywhere: a polygonal tower, a helmet, a round bell tower, a row of small arches on a wall, a complete sarcophagus, coffins, bones or skulls, a grille, fence or gate, a pine cone or any ornament on top of a dome, graves, crosses, cars, shop signs. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### ravenna-mosaic-map-scene-guest

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm brick, terracotta and pale marble, evening gold, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A quiet room in a noble house in Ravenna around 1320, dusk. Dante, about fifty-five, lean, with an aquiline profile, a plain long red robe and a red hood, dignified, natural proportions, not a caricature, writes at a wooden table by an open window and does not look up, a goose quill in his hand, the sheets show only faint grey strokes. His host, a kind bearded nobleman in a dark green gown, tiptoes in and sets an oil lamp beside him, holding his breath so as not to disturb. A cat sleeps on a pile of finished sheets. Terracotta roofs outside. Do not show anywhere: a polygonal tower, a helmet, a round bell tower, a row of small arches on a wall, a complete sarcophagus, coffins, bones or skulls, a grille, fence or gate, a pine cone or any ornament on top of a dome, graves, crosses, cars, shop signs. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### ravenna-mosaic-map-scene-pump

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm brick, terracotta and pale marble, evening gold, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Ravenna, a bright day in May 1865, a small brick yard. Two bricklayers in rolled-up sleeves have just pulled a stone out of an old wall; one still holds a long iron pump handle and scratches his head. In the dark hollow only the corner of an old plain wooden box is visible, closed, with blank boards. A young student in a black frock coat leans in with a candle, eyes wide, his other hand asking everybody to stop. Do not show anywhere: a polygonal tower, a helmet, a round bell tower, a row of small arches on a wall, a complete sarcophagus, coffins, bones or skulls, a grille, fence or gate, a pine cone or any ornament on top of a dome, graves, crosses, cars, shop signs. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### rav-1

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm brick, terracotta and pale marble, evening gold, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A small monastery yard in Ravenna at night, about 1519, moonlight and one lantern. In the middle, large, two Franciscan friars in grey-brown habits with rope belts, one old and thin with raised eyebrows, one young and round-faced, carry a closed plain wooden box on tiptoe, the old one with a finger at his lips. On the right, large, the ghost of Dante, whole and alive-looking, slightly transparent, softly glowing at the edges, lean, with an aquiline profile, a plain long red robe and a red hood, dignified, not a caricature, never a skeleton, walks with them and politely supports a corner of the box with one hand. A cat watches from the well. Do not show anywhere: a polygonal tower, a helmet, a round bell tower, a row of small arches on a wall, a complete sarcophagus, coffins, bones or skulls, a grille, fence or gate, a pine cone or any ornament on top of a dome, graves, crosses, cars, shop signs.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rav-2

```text
Use .codex-temp/finale-pilot/rav/1.png only as the reference for the friars and the painting technique, not for the place or the night light.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm brick, terracotta and pale marble, evening gold, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Ravenna, 1519, night, close view as on a stage. On the left, large, waist up, two Florentine envoys of 1519 in rich dark travelling cloaks and flat caps, one stout and self-important, one thin and nervous; the stout one holds up the edge of a heavy stone slab, the thin one lifts a single dry laurel leaf and stares at it. Only the edge of the slab is visible, never the whole stone object. On the right, large, two Franciscan friars in grey-brown habits with rope belts, one old and thin with raised eyebrows, one young and round-faced, peep from behind a brick corner with very innocent faces. Do not show anywhere: a polygonal tower, a helmet, a round bell tower, a row of small arches on a wall, a complete sarcophagus, coffins, bones or skulls, a grille, fence or gate, a pine cone or any ornament on top of a dome, graves, crosses, cars, shop signs.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rav-3

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm brick, terracotta and pale marble, evening gold, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Ravenna, 1780, daytime, a building site with scaffolding poles and a plain brick wall. In the middle, large, a cardinal, about fifty-five, in a plain red cassock and skullcap, without any emblem, presses a finger to his lips. On the left three witnesses in eighteenth-century coats and wigs copy the gesture, one of them with his eyes tightly shut. On the right, large, a small elderly sacristan friar in a grey-brown habit has turned away and secretly writes in a big worn book with a quill, the pages show no writing. In front only the edge of a closed stone slab with a blob of plain red wax. Do not show anywhere: a polygonal tower, a helmet, a round bell tower, a row of small arches on a wall, a complete sarcophagus, coffins, bones or skulls, a grille, fence or gate, a pine cone or any ornament on top of a dome, graves, crosses, cars, shop signs.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rav-4

```text
Use .codex-temp/finale-pilot/rav/1.png only as the reference for Dante and the painting technique, not for the place or the night light.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm brick, terracotta and pale marble, evening gold, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Ravenna, a bright day in May 1865, an old brick wall in a small yard. On the left, large, a moustached bricklayer in rolled-up sleeves holds an iron pump handle and swears with his free hand on his heart that he is innocent. In the middle a hollow in the wall with the corner of a closed plain wooden box; a young student in a black frock coat holds a candle to it, amazed. On the right, large, the ghost of Dante, whole and alive-looking, slightly transparent, softly glowing at the edges, lean, with an aquiline profile, a plain long red robe and a red hood, dignified, not a caricature, never a skeleton, leans out from behind the wall, one hand at the small of his back, relieved. Do not show anywhere: a polygonal tower, a helmet, a round bell tower, a row of small arches on a wall, a complete sarcophagus, coffins, bones or skulls, a grille, fence or gate, a pine cone or any ornament on top of a dome, graves, crosses, cars, shop signs.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rav-5

```text
Use .codex-temp/finale-pilot/rav/1.png only as the reference for Dante and the painting technique, not for the place or the night light.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm brick, terracotta and pale marble, evening gold, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Ravenna today, a warm September evening, a quiet brick street. On the left, waist up, a woman from Florence in a light summer dress hands a clay jug of oil to an elderly townsman in a linen jacket, both smile; between them on a stone ledge burns a small oil lamp. On the right, large, the ghost of Dante, whole and alive-looking, slightly transparent, softly glowing at the edges, lean, with an aquiline profile, a plain long red robe and a red hood, dignified, not a caricature, never a skeleton, bends towards the viewer with a warm half-smile and raises one finger as good advice, a laurel leaf in his other hand. A bicycle leans against the wall. No building tops are visible, the picture is cropped below the roofs. Do not show anywhere: a polygonal tower, a helmet, a round bell tower, a row of small arches on a wall, a complete sarcophagus, coffins, bones or skulls, a grille, fence or gate, a pine cone or any ornament on top of a dome, graves, crosses, cars, shop signs.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### Правка сцены «гость» 28.12.2026

Вторым проходом лампа со стеклом XIX века заменена глиняной масляной, круглое здание с куполом за окном заменено обычными домами. Остальное прежнее.

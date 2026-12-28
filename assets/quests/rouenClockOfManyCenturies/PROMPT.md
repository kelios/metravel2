# Руан: как город вернул себе голос. Задания на картинки

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Картинки нарисованы 28.12.2026, список и точные промпты в конце файла. Общий стиль: тёплая рисованная книжная иллюстрация, акварель и гуашь с живой линией, средневековый нормандский город, фахверк, один тёплый свет, крупные ясные фигуры, выразительные лица, мягкий юмор. Без надписей, букв, цифр, логотипов и водяных знаков.

Развязка: город попросил у короля разрешения поставить часы. Первые часы были без циферблата и стрелки, они только звонили. Так Руан получил голос. Лицо у часов появилось в 1410 году.

## Персонажи, одинаковые на всех кадрах
- Жан де Фелен, часовой мастер, лет сорока: худой, рыжеватая борода, кожаный фартук, молоточек за поясом. Имя из документов, внешность придумана.
- Его жена. Имени источники не сохранили, в титрах «жена мастера»: крепкая, белый чепец, синее платье, связка ключей.
- Карл VI, только на обложке: тринадцать лет, светлые волосы, золотой обруч, зелёный плащ не по росту, вид обиженный.
- Королевский бальи: полный, тёмная борода, красное платье, чёрная шапка. Внешность придумана.
- Старый суконщик, вымышленный: круглый, седые усы, руки по локоть в синей краске.
- Рыжий кот мастера. В каждой позе занят своим и боится звона.

## Не показывать на обложке и в сценах 1–2 (разгадка)
Любые часы, циферблат, часовой механизм, солнечные часы, готовую башню с колоколом.

## Не показывать нигде (ответы шагов)
- обелиск с полосой и знаком под ней;
- статую воина с указывающей рукой;
- церковное крыльцо с арками, которые можно сосчитать;
- танцовщицу или акробата вниз головой;
- каменный овал, обвитый верёвкой. Верёвки с узлами не рисовать, у колокола только гладкий канат;
- ягнёнка, овцу, барана, гербы и щиты;
- стрелки на циферблате. В последней позе арка видна сбоку, диск закрыт бликом солнца.
Казней и крови нет нигде.

## Живой финал: пять рисованных поз, титры, напутствие
Камера неподвижна, позы сменяются. Титры добавляет монтаж, на картинках текста нет.

| Поза | Титр | Реплики |
| --- | --- | --- |
| rou-1 | Руан, 1389 год | Суконщик: «Нам бы часы. Знать, когда обедать». Бальи: «Часы? И всё?» |
| rou-2 | Башня для часов | Жена мастера: «Жан, а где у них лицо?» Жан де Фелен: «Про лицо никто не просил» |
| rou-3 | Весна 1396 года | Суконщик: «Который час?» Жан де Фелен: «Громкий!» |
| rou-4 | 1410 год | Жена мастера: «Ну вот, теперь видно, с кем говоришь» |
| rou-5 | Руан сегодня | Жан де Фелен: «Просишь о большом, попроси о полезном. И предупреди кота» |

Реплики придуманы. Просьбу горожане подавали королевскому бальи, поэтому в первой позе он, а не король. Дожил ли Жан де Фелен до 1410 года, неизвестно: четвёртая поза придумана, губернатором часов тогда был Оливье Омо.

Звук: в позах 1–2 тишина и шаги, в позе 3 первый низкий удар колокола, дальше негромкая средневековая музыка со свободной лицензией. Перезвон из Кембриджа не повторять.

## Готовые файлы (28.12.2026)

- art/cover.png → обложка
- art/scene-dyers.png → шаг 3-robec
- art/scene-gift.png → шаг 7-finances
- финал: живая сцена, `scene.json` рядом с этим файлом

## Точные промпты

### rouen-clock-of-many-centuries-cover

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, half-timbered medieval Normandy, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Rouen, March 1382, a cool bright morning. A very young king of only thirteen, with fair hair, a plain gold circlet and a rich green cloak far too big for him, rides a big white horse slowly up a street of tall half-timbered houses and pointedly looks away with a pout, arms crossed, deeply offended in a very grown-up way. Behind him an ox cart creaks along with two huge bronze bells tied down on it with plain smooth straps. On both sides townspeople in half blue, half green festive clothes sing at him at the top of their voices, hats in their hands, smiles a little too wide; in front an old round clothworker with a grey moustache and arms dyed blue up to the elbows gives the bells on the cart a sad farewell look. A ginger cat sits on the cart on top of a bell, unwilling to get off. Do not show anywhere: a clock, a dial, a sundial, an obelisk, a statue of a warrior, a church porch with several arches, an upside-down dancer or acrobat, knotted ropes, a lamb, sheep or ram, coats of arms, shields, crosses, flags with emblems, weapons raised, blood, modern objects. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### rouen-clock-of-many-centuries-scene-dyers

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, half-timbered medieval Normandy, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A dyers' street in 14th century Rouen, a summer day. A narrow stream runs in stripes of yellow, red and violet between half-timbered houses with little footbridges; dyers with stained arms rinse long cloths, more cloth dries in open lofts under the roofs. A ginger cat has just stepped out of the stream and inspects its own violet paw with deep suspicion. Do not show anywhere: a clock, a dial, a sundial, an obelisk, a statue of a warrior, a church porch with several arches, an upside-down dancer or acrobat, knotted ropes, a lamb, sheep or ram, coats of arms, shields, crosses, flags with emblems, weapons raised, blood, modern objects. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### rouen-clock-of-many-centuries-scene-gift

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, half-timbered medieval Normandy, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A small house yard, December 1387. Two puzzled court bread-stewards in floury aprons over good clothes stand before an enormous bronze bell tied with a silk ribbon; one measures the narrow house door with his outstretched arms, the other scratches his head and holds a tiny basket of loaves. At the yard gate waits a polite and very stubborn delegation of three townsmen with a rolled paper, in front an old round clothworker with a grey moustache and arms dyed blue up to the elbows, hat in hand. Do not show anywhere: a clock, a dial, a sundial, an obelisk, a statue of a warrior, a church porch with several arches, an upside-down dancer or acrobat, knotted ropes, a lamb, sheep or ram, coats of arms, shields, crosses, flags with emblems, weapons raised, blood, modern objects. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### rou-1

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, half-timbered medieval Normandy, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Rouen, summer 1389, the panelled office of the king's bailiff, morning light from a window. On the left, large, waist up, an old round clothworker with a grey moustache and arms dyed blue up to the elbows, cap in his hand, draws a big simple circle in the air with his finger. Next to him stands Jean the clockmaker, a lean craftsman of forty with a reddish beard, a leather apron and a small hammer in his belt, looking far too innocent. On the right, large, behind a table, sits the king's bailiff, a stout dignified man of fifty with a trimmed dark beard, a dark red gown and a plain black cap, who looks up from his breakfast in surprise and relief that the request is so small. A ginger cat on the corner of the table eyes the bailiff's fish. No clock is visible. Do not show: knotted ropes, a lamb, sheep or ram, coats of arms, shields, crosses, a church porch, an obelisk.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rou-2

```text
Use .codex-temp/finale-pilot/rou/1.png only as the reference for Jean and the ginger cat and for the painting technique, not for the place.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, half-timbered medieval Normandy, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Inside a new stone tower room, late 14th century, morning light from one window. In the middle a large iron clock movement of toothed wheels and hanging stone weights in an open frame; there is no dial, no face and no hand anywhere on it. On the left, large, Jean proudly wipes it with a cloth. On the right, large, Jean's sturdy wife in a white cap and a blue dress, a bunch of keys at her belt leans to look behind it in search of its front side, eyebrows raised, one hand open in question. The ginger cat bats at a hanging weight. Do not show: knotted ropes, a lamb, sheep or ram, coats of arms, shields, crosses, a church porch, an obelisk.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rou-3

```text
Use .codex-temp/finale-pilot/rou/1.png only as the reference for Jean, the old clothworker and the ginger cat and for the painting technique, not for the place.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, half-timbered medieval Normandy, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. The open belfry at the top of a stone tower on a spring day in 1396, the town roofs below. In the middle a great bronze bell swings. On the left, large, Jean pulls a perfectly smooth rope with all his weight, beaming. On the right, large, the old clothworker, white-haired now, cups a hand to his ear and shouts a question, delighted. In the foreground the ginger cat flees with its tail like a brush. Do not show: knotted ropes, a lamb, sheep or ram, coats of arms, shields, crosses, a church porch, an obelisk.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rou-4

```text
Use .codex-temp/finale-pilot/rou/2.png only as the reference for Jean and his wife, now twenty years older and grey-haired, and for the painting technique, not for the place.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, half-timbered medieval Normandy, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A narrow street of half-timbered houses in 1410 with a small new wooden pavilion above an old town gate. On the pavilion, seen strongly from the side, hangs a round painted golden disc, half covered by a craftsman on a ladder with a paint pot, so that no hands and no marks can be seen on it. In front, large, waist up, on the left old Jean looks up with folded arms, a little jealous; on the right his grey-haired wife looks up with a satisfied nod, as if finally greeting somebody face to face. A young ginger cat sleeps on a windowsill with bits of white wool stuffed into its ears. Do not show: knotted ropes, a lamb, sheep or ram, coats of arms, shields, crosses, a church porch, an obelisk.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rou-5

```text
Use .codex-temp/finale-pilot/rou/2.png only as the reference for Jean and for the painting technique, not for the place.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, half-timbered medieval Normandy, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. The same old street today on a golden evening, half-timbered houses, cafe tables far away, a stone house on an arch across the lane in the hazy background, seen from the side and without details, its round golden disc is one bright flash of sunlight without hands. On the left, waist up, a young woman and a young man with small backpacks look up, laughing, the man covers one ear. On the right, large, the friendly ghost of Jean, slightly transparent, softly glowing at the edges, leans towards the viewer, winks and raises one finger as good advice. A real ginger cat on a windowsill stares straight at him with flattened ears. Do not show: knotted ropes, a lamb, sheep or ram, coats of arms, shields, crosses, a church porch, an obelisk.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

# Картинки для nafplio-three-fortresses

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: акварель и гуашь с тонкой линией, 3:2, без надписей, букв и цифр. Днём на улице: кремовые стены, терракотовые крыши, полоска синего моря, мягкое золото. Ночью (обложка и поза 1): лунный свет и один тёплый фонарь. В камере и в зале суда только стены и дневной свет из окон. Важное не ставить в нижние 10 %, запас под кадр 16:9.

Колокотронис: 64 года, высокий, жилистый, загорелый, орлиный нос, огромные седые усы, длинные седые волосы, мягкая тёмно-красная шапочка, синяя расшитая куртка, широкие синие шаровары. Терцетис: лет тридцать пять, хрупкий, редкая бородка, серо-зелёный сюртук, гладкий белый воротник. Полизоидис: около тридцати, тёмные усы, пробор, чёрный сюртук, гладкий белый воротник.

**Обложка.** Сентябрьская ночь 1833 года. Старый генерал с лейкой стоит среди саженцев и удивлённо смотрит на смущённого коменданта с фонарём. Солдаты крадутся между грядками, один наступил в ведро.

**Сцена 1, как во сне** (к шагу 2-syntagma). Простая камера: генерал щиплет себя за руку, проверяя, не спит ли, тюремщик принёс суп.

**Сцена 2, газета** (к шагу 4-agios-spyridon). Идра, 1831 год. Издатель развешивает сырые листы, лица почти не видно, мальчик несёт стопку.

## Финал: живая легенда, пять поз

Рисованные позы, камера неподвижна, реплики идут титрами при монтаже, на самих рисунках букв нет.

| Поза | Что происходит | Реплики (титры) |
| --- | --- | --- |
| 1. 1833 год, сад ночью | Комендант с фонарём, генерал с лейкой | Комендант: «Генерал, вы арестованы». Генерал: «Сорок человек? Грядки не топчите» |
| 2. Май 1834 года, суд | Министр протягивает перо, двое судей его не берут | Министр: «Подпишите!» Полизоидис: «Лучше отрубите мне руку». Терцетис: «И я не стану» |
| 3. Осень 1834 года, суд над судьями | Те же двое на скамье подсудимых, зал хлопает | Полизоидис: «Нас оправдали?» Терцетис: «Кажется, нам хлопают» |
| 4. Лето 1836 года, Афины | Генерал кричит из окна вслед судье | Генерал: «Приходи завтра!» И следом: «Приходи рано!» |
| 5. Вечер, наши дни | Гостья звонит домой, рядом светлые тени генерала и судьи | Терцетис: «Говорите, я записываю». Генерал: «Есть кого расспросить? Не откладывай. Приходи рано» |

Напутствие: последняя реплика генерала, титр держать дольше остальных.
Слова об отрубленной руке, «Приходи завтра» и «Приходи рано» взяты из источников (research.md). Остальные реплики придуманы, это сказка поверх фактов.

**Не показывать на обложке и в сценах** (разгадка): двух судей вместе, отказ брать перо, судью за записью, генерала у окна в Афинах, лицо издателя.

**Не показывать нигде** (ответы шагов): петуха и других птиц; часы и башню; колокол; юбку или фустанеллу на мужчине; ствол, пень, бревно; бабочку, галстук, шейный бант; книгу, плиту или табличку с буквами; шлем и гребень на головном уборе.
Не показывать также льва, конный памятник, казнь, цепи, кровь, вывески, машины.

## Готовые картинки

Все картинки нарисованы 28.12.2026: `art/cover.png` (обложка), `art/scene-dream.png` (шаг 2), `art/scene-newspaper.png` (шаг 4), финал из пяти поз. На позе naf-3 отдельной правкой убран шейный бант у обвинителя: это ответ одного из шагов.

## Точные промпты

Первой делается поза naf-1, за ней naf-2. Позы 2–5 берут naf-1 как образец (`.codex-temp/finale-pilot/naf/1.png`), а лица судей в позах 3–5 берутся из naf-2 (`.codex-temp/finale-pilot/naf/2.png`).

### nafplio-three-fortresses-cover

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, deep blue night, cool moonlight with one warm lantern, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A vegetable garden outside Nafplio, a September night in 1833, moonlight and lantern light. On the left, large, Kolokotronis, an old Greek general of about sixty-four, tall and wiry, tanned lined face, eagle nose, huge grey moustache, long grey hair to his shoulders under a small soft dark red cap, dark blue embroidered jacket, wide dark blue baggy trousers and boots, sleeves rolled up, stands among small thin saplings in clay pots with a watering can in his hand and looks up in honest surprise. On the right a young embarrassed commandant in a light blue uniform and a flat peaked cap raises a lantern, behind him a long line of soldiers in the same flat caps tries to tiptoe between the cabbage beds, one has stepped into a bucket. Far behind, a dark hill with an empty wall line with nothing standing on it. Do not show anywhere: a rooster or any bird, a clock, a tower, a bell, a kilt, skirt or fustanella on a man, a tree trunk, stump or log, a bow tie, cravat or knotted scarf, a bound book, tablet or stone slab with letters, a lion, a helmet or crested headgear, an equestrian statue, a guillotine, gallows, blood, chains, cars, shop signs.
No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### nafplio-three-fortresses-scene-dream

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, a plain interior with warm cream walls and soft daylight from the windows, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A small vaulted cell, morning, 1833. Kolokotronis, an old Greek general of about sixty-four, tall and wiry, tanned lined face, eagle nose, huge grey moustache, long grey hair to his shoulders under a small soft dark red cap, dark blue embroidered jacket, wide dark blue baggy trousers and boots sits on a plain bunk and pinches his own forearm with great suspicion, checking whether he is awake. A round-faced jailer has put a bowl of soup on a stool and watches him with sympathy. The small barred window shows only pale sky. Do not show anywhere: a rooster or any bird, a clock, a tower, a bell, a kilt, skirt or fustanella on a man, a tree trunk, stump or log, a bow tie, cravat or knotted scarf, a bound book, tablet or stone slab with letters, a lion, a helmet or crested headgear, an equestrian statue, a guillotine, gallows, blood, chains, cars, shop signs.
No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### nafplio-three-fortresses-scene-newspaper

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm cream walls, terracotta roofs, bougainvillea and a strip of deep blue sea, soft golden light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A tiny printing shop on the island of Hydra, 1831, daylight. A stern dark-haired young publisher with a neat moustache, seen from behind and half in profile, face not clearly visible, white shirt sleeves, inky fingers, pins a damp sheet with faint grey strokes on a line. A boy apprentice with an ink smudge on his nose carries a stack of sheets. The harbour with sailing boats in the open door. Do not show anywhere: a rooster or any bird, a clock, a tower, a bell, a kilt, skirt or fustanella on a man, a tree trunk, stump or log, a bow tie, cravat or knotted scarf, a bound book, tablet or stone slab with letters, a lion, a helmet or crested headgear, an equestrian statue, a guillotine, gallows, blood, chains, cars, shop signs.
No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### naf-1

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, deep blue night, cool moonlight with one warm lantern, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A vegetable garden outside Nafplio, a September night in 1833, moonlight. On the left, large, Kolokotronis, an old Greek general of about sixty-four, tall and wiry, tanned lined face, eagle nose, huge grey moustache, long grey hair to his shoulders under a small soft dark red cap, dark blue embroidered jacket, wide dark blue baggy trousers and boots holds a watering can over small thin saplings in clay pots. On the right, large, a young embarrassed commandant in a light blue uniform and a flat peaked cap holds a lantern and a folded sheet with faint grey strokes. Behind him three soldiers in flat caps stand stiffly between cabbage beds. Do not show anywhere: a rooster or any bird, a clock, a tower, a bell, a kilt, skirt or fustanella on a man, a tree trunk, stump or log, a bow tie, cravat or knotted scarf, a bound book, tablet or stone slab with letters, a lion, a helmet or crested headgear, an equestrian statue, a guillotine, gallows, blood, chains, cars, shop signs.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### naf-2

```text
Use .codex-temp/finale-pilot/naf/1.png as the reference for the painting technique only, not for the people, the place or the light.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, a plain interior with warm cream walls and soft daylight from the windows, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A high domed courtroom in Nafplio, May 1834, daylight from arched windows. On the left, large, a red-faced minister in a richly embroidered dark parade coat holds out a goose quill at arm's length. On the right, large, stand Polyzoidis, a stern dark-haired judge of about thirty with a neat moustache and a side parting, a plain long black coat buttoned up to a simple high white collar, with arms firmly crossed, and Tertsetis, a slight, clean, gentle judge of about thirty-five with thin brown hair, a short thin beard and curious eyes, a plain long grey-green coat buttoned up to a simple high white collar, with both hands hidden behind his back. A sheet with faint grey strokes lies on the table between them. Do not show anywhere: a rooster or any bird, a clock, a tower, a bell, a kilt, skirt or fustanella on a man, a tree trunk, stump or log, a bow tie, cravat or knotted scarf, a bound book, tablet or stone slab with letters, a lion, a helmet or crested headgear, an equestrian statue, a guillotine, gallows, blood, chains, cars, shop signs.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### naf-3

```text
Use .codex-temp/finale-pilot/naf/1.png as the reference for the painting technique only and .codex-temp/finale-pilot/naf/2.png as the reference for the two judges.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, a plain interior with warm cream walls and soft daylight from the windows, large clear shapes, expressive faces, a touch of gentle humour, 3:2. The same kind of courtroom in Nafplio, autumn 1834. In the centre, large, Polyzoidis, a stern dark-haired judge of about thirty with a neat moustache and a side parting, a plain long black coat buttoned up to a simple high white collar and Tertsetis, a slight, clean, gentle judge of about thirty-five with thin brown hair, a short thin beard and curious eyes, a plain long grey-green coat buttoned up to a simple high white collar sit side by side on a plain defendants' bench, one stern, the other with a shy smile. On the right a tall sandy-haired Scottish prosecutor in a dark coat lowers his papers, disappointed. On the left townspeople, women in headscarves and men in long coats, clap with all their might. Do not show anywhere: a rooster or any bird, a clock, a tower, a bell, a kilt, skirt or fustanella on a man, a tree trunk, stump or log, a bow tie, cravat or knotted scarf, a bound book, tablet or stone slab with letters, a lion, a helmet or crested headgear, an equestrian statue, a guillotine, gallows, blood, chains, cars, shop signs.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### naf-4

```text
Use .codex-temp/finale-pilot/naf/1.png as the reference for the general's face and clothes and the painting technique, not for the place or the light, and .codex-temp/finale-pilot/naf/2.png as the reference for the face and clothes of Tertsetis, the slight judge in the grey-green coat.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm cream walls, terracotta roofs, bougainvillea and a strip of deep blue sea, soft golden light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A sunny street in Athens, summer 1836. On the left, large, Kolokotronis, an old Greek general of about sixty-four, tall and wiry, tanned lined face, eagle nose, huge grey moustache, long grey hair to his shoulders under a small soft dark red cap, dark blue embroidered jacket, wide dark blue baggy trousers and boots leans far out of a ground-floor window with blue shutters and shouts with one hand at his mouth, half fierce, half happy. On the right, large, Tertsetis, a slight, clean, gentle judge of about thirty-five with thin brown hair, a short thin beard and curious eyes, a plain long grey-green coat buttoned up to a simple high white collar has stopped on the pavement with a bundle of blank loose sheets under his arm and looks back over his shoulder, beaming. Do not show anywhere: a rooster or any bird, a clock, a tower, a bell, a kilt, skirt or fustanella on a man, a tree trunk, stump or log, a bow tie, cravat or knotted scarf, a bound book, tablet or stone slab with letters, a lion, a helmet or crested headgear, an equestrian statue, a guillotine, gallows, blood, chains, cars, shop signs.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### naf-5

```text
Use .codex-temp/finale-pilot/naf/1.png as the reference for the general's face and clothes and the painting technique, not for the place or the light, and .codex-temp/finale-pilot/naf/2.png as the reference for the face and clothes of Tertsetis, the slight judge in the grey-green coat.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm cream walls, terracotta roofs, bougainvillea and a strip of deep blue sea, soft golden light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Nafplio today, a warm evening, a quiet park alley with palms and oleanders, on a far hill an empty wall line with nothing standing on it. On the left, waist up, a woman traveller of about thirty in a light denim jacket with a small backpack holds a phone at her ear and smiles. On the right, large, the ghost of Kolokotronis, an old Greek general of about sixty-four, tall and wiry, tanned lined face, eagle nose, huge grey moustache, long grey hair to his shoulders under a small soft dark red cap, dark blue embroidered jacket, wide dark blue baggy trousers and boots, whole and alive-looking, slightly transparent, softly glowing at the edges, never a skeleton, sits on a park bench and bends towards the viewer with a warm half-smile, one open hand held out as good advice. Beside him the equally glowing ghost of Tertsetis, a slight, clean, gentle judge of about thirty-five with thin brown hair, a short thin beard and curious eyes, a plain long grey-green coat buttoned up to a simple high white collar writes quickly on loose blank sheets on his knee. Do not show anywhere: a rooster or any bird, a clock, a tower, a bell, a kilt, skirt or fustanella on a man, a tree trunk, stump or log, a bow tie, cravat or knotted scarf, a bound book, tablet or stone slab with letters, a lion, a helmet or crested headgear, an equestrian statue, a guillotine, gallows, blood, chains, cars, shop signs.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

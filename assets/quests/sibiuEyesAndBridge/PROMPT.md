# Картинки для sibiu-eyes-and-bridge

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: акварель и гуашь с тонкой линией, 3:2, без надписей, букв и цифр. Черепица, охра, сине-серая тень, один тёплый свет. Важное не ставить в нижние 10 %, запас под кадр 16:9. На обложке правый верхний угол занят спокойным небом.

Франц Мюллер: лет сорок, худой, длинный любопытный нос, белый парик набекрень, коричневый кафтан, манжеты в чернилах. Лицо условное: портрета нет, марка 1992 года изображает другого человека. Камень: тусклый, серебристый, с кулак, с крупинкой золота и невинными глазами. Кухарка Анна, купец Ганс, старик у заставы, курица, реплики и жесты придуманы. Мюллер и Рупрехт спорили письмами и в журнале, встреча за одним столом условная. Факты в `research.md`.

**Обложка.** Золотой вечер в Сибиу. Мюллер держит щипцами дымящийся камень и зажимает нос, крыши с глазами подозрительно щурятся на обоих. Мимо уходит обиженная курица, выкрашенная до половины, за ней чёрные следы. Обе загадки на месте, мост не показан.

**Сцена 1, посылка** (к шагу 5-bishop). Бергман рассматривает щепотку руды и показывает почтальону, какой ящик ему нужен.

**Сцена 2, курица** (к шагу 9-bridge). Купец красит белую курицу в чёрную, к нему уже идёт старик с заставы. Мост не показан: его возраст и есть развязка.

## Финал: живая легенда, пять поз

Рисованные позы, камера неподвижна, реплики идут титрами при монтаже, на самих рисунках букв нет.

| Поза | Что происходит | Реплики (титры) |
| --- | --- | --- |
| 1. Сибиу, 1782 год, ночь | Мюллер греет руду и зажимает нос. Влетает Анна с редькой. Камень смотрит в сторону | Анна: «Кто трогал мою редьку?» Мюллер: «Это золото. Оно так пахнет» |
| 2. Спор двух химиков | Рупрехт и Мюллер тянут камень к себе за концы шарфа, парики съехали | Рупрехт: «Сурьма! Вылитая!» Мюллер: «Висмут! Одно лицо!» |
| 3. Берлин, 1798 год | Клапрот кланяется камню и протягивает палец, камень на весах тянется навстречу | Клапрот: «Мы, кажется, не знакомы. Будете Теллур?» Камень: «Наконец-то спросили!» |
| 4. Чугунный мост, сказка | Купец божится, старик оттирает крыло тряпкой, под краской белое. Мост стоит | Ганс: «Чёрная с рождения!» Курица: «Со вторника». Мост: «А я вас вообще не застал» |
| 5. Сегодня, тот же мост | Прохожий врёт, широко разведя руки. Мост стоит. Тень Мюллера поворачивается к зрителю, камень подмигивает | Прохожий: «Ноги совсем не гудят!» Мюллер: «Слишком складная история? Спроси у неё дату» |

Подписи места: «Сибиу, 1782», «Берлин, 1798», «Сибиу, сегодня». Напутствие: последняя реплика Мюллера, титр держать дольше остальных. Музыка только со свободной лицензией.
Постер ролика: поза 1. В позах 3, 4 и 5 видны разгадки, на обложку и в анонс их не ставить.

**Не показывать на обложке и в сценах** (разгадка): мост; камень с именем или рукопожатием; Клапрота.

**Не показывать на обложке и в сценах** (ответы шагов): балкон и каменных женщин; латинскую надпись; книгу; памятники; мечи и любое скрещённое оружие; круглый герб; год и любые цифры.

Что металл новый, текст говорит сам на шаге 8, поэтому в финале это не тайна. На обложке и в сценах до шага 8 об этом молчим.

## Готовые файлы (28.12.2026)

- art/cover.png → обложка
- art/scene-parcel.png → шаг 5-bishop
- art/scene-hens.png → шаг 9-bridge
- финал: живая сцена, `scene.json` рядом с этим файлом

## Точные промпты

### sibiu-eyes-and-bridge-cover

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, terracotta roofs, warm ochre and cool blue-grey shadow, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. The old Transylvanian town of Sibiu at golden hour, about 1782: steep tiled roofs with rows of long sleepy eye-shaped dormer openings, behind them one tall pointed church tower with four small corner turrets. Large, in the centre-left, stands Franz Mueller, a mining official of 1782 with an invented face: about forty, lean, a long curious nose, a short white wig slightly askew, a snuff-brown coat with plain buttons and ink-stained white cuffs. With long iron tongs he holds the ore at arm's length and pinches his nose, because a curl of white smoke rises from it. The ore: a dull silvery-white lump of rock the size of a fist with one tiny fleck of gold and a small innocent face with two round eyes. All the roofs squint at the two of them with the same suspicion. In the lower right, large enough to read, the hen: big, white, with a proud face, sloppily painted black from the head to the middle, the back half still white, walks away offended and leaves a trail of small black footprints on the cobblestones. The upper right corner is calm empty evening sky. Do not show anywhere: a bridge, a balcony, stone statues of women, statues or monuments, a book, swords, daggers or crossed weapons, coats of arms or round emblems on walls, Latin inscriptions, plaques, dates, blood, wounds, dead birds, modern objects. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### sibiu-eyes-and-bridge-scene-parcel

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, terracotta roofs, warm ochre and cool blue-grey shadow, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Uppsala in Sweden, spring 1784, a bright study with a tall window and the last snow outside. On the left, large, Torbern Bergman, a Swedish chemist of 1784 with an invented face: just under fifty, thin and pale, bright eager eyes, a grey wig, a dark green coat and a woollen scarf, holds a pinch of silvery crumbs on his open palm and peers at it through a magnifying glass. With his other arm he shows how huge a box he would like instead. On the right a young messenger in a plain brown coat with an empty mail bag scratches his head and turns the tiny paper packet upside down: there is nothing more in it. On the table there are only glass flasks and a small balance. Do not show anywhere: a bridge, a balcony, stone statues of women, statues or monuments, a book, swords, daggers or crossed weapons, coats of arms or round emblems on walls, Latin inscriptions, plaques, dates, blood, wounds, dead birds, modern objects. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### sibiu-eyes-and-bridge-scene-hens

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, terracotta roofs, warm ochre and cool blue-grey shadow, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A town market at dawn, a comic folk-tale mood. Behind a cart, large, Hans, an invented trader from a folk tale: plump, a thin twisted moustache, a long mustard-yellow medieval coat and a red pointed cap, black paint on his fingers, paints a hen with a wide brush. This is the hen: big, white, with a proud face, sloppily painted black from the head to the middle, the back half still white, sitting on a barrel, deeply offended. Two black hens that are already finished drip paint and look at each other in alarm. From the right comes the toll keeper, an invented old man: thin, long grey beard, a green coat and a flat hat, one eyebrow raised, and holds out a wet cloth. Do not show anywhere: a bridge, a balcony, stone statues of women, statues or monuments, a book, swords, daggers or crossed weapons, coats of arms or round emblems on walls, Latin inscriptions, plaques, dates, blood, wounds, dead birds, modern objects. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### sib-1

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, terracotta roofs, warm ochre and cool blue-grey shadow, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Sibiu, a night in 1782, a vaulted kitchen turned into a laboratory, a glowing stove. In the middle, large, Franz Mueller, a mining official of 1782 with an invented face: about forty, lean, a long curious nose, a short white wig slightly askew, a snuff-brown coat with plain buttons and ink-stained white cuffs, leans over a crucible in the stove and pinches his nose. Thick white smoke curls up. On the table in front of him, well lit, sits the ore: a dull silvery-white lump of rock the size of a fist with one tiny fleck of gold and a small innocent face with two round eyes, looking away as if it had nothing to do with it. From the right, large, bursts in Anna, his invented cook: about fifty, stout, rosy, a white cap, rolled-up sleeves and a blue apron, a big white radish raised in her hand, sniffing the air with suspicion. Do not show anywhere: blood, wounds, dead birds, weapons, coats of arms, round emblems, inscribed plaques, dates, statues, books. This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### sib-2

```text
Use .codex-temp/finale-pilot/sib/1.png only as the reference for Mueller, the ore and the painting technique, not for the kitchen or the night light.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, terracotta roofs, warm ochre and cool blue-grey shadow, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A comic dream-like stage: one very long narrow table joins two studies, a mountain town in the window on the left, eye-shaped dormers on the roofs in the window on the right. On the left, large, Anton von Ruprecht, a rival chemist with an invented face: about thirty-five, tall and heavy, bushy black eyebrows, a tight grey wig and a black coat, pulls one end of a long scarf. On the right, large, Franz Mueller, a mining official of 1782 with an invented face: about forty, lean, a long curious nose, a short white wig slightly askew, a snuff-brown coat with plain buttons and ink-stained white cuffs, pulls the other end. In the middle of the table the scarf is tied around the ore: a dull silvery-white lump of rock the size of a fist with one tiny fleck of gold and a small innocent face with two round eyes, whose eyes look from one to the other. Sheets of blank paper fly through the air, both wigs have slipped. Do not show anywhere: blood, wounds, dead birds, weapons, coats of arms, round emblems, inscribed plaques, dates, statues, books. This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### sib-3

```text
Use .codex-temp/finale-pilot/sib/1.png only as the reference for the ore and the painting technique, not for the kitchen, the people or the night light.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, terracotta roofs, warm ochre and cool blue-grey shadow, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Berlin, January 1798, a tidy bright laboratory with frost on the window. On the left, large, Martin Klaproth, a Berlin chemist of 1798: in his middle fifties, round and calm, his own short white hair, a dark blue coat, bows politely, a black bicorne hat pressed to his chest, and holds out one finger for a handshake. On the right, large, on the pan of a brass balance stands the ore: a dull silvery-white lump of rock the size of a fist with one tiny fleck of gold and a small innocent face with two round eyes, now with a faint silvery glow, surprised and very flattered, and stretches a tiny pebble hand towards the finger. Do not show anywhere: blood, wounds, dead birds, weapons, coats of arms, round emblems, inscribed plaques, dates, statues, books. This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### sib-4

```text
Use .codex-temp/finale-pilot/sib/1.png only as the reference for the painting technique, not for the kitchen, the people or the night light.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, terracotta roofs, warm ochre and cool blue-grey shadow, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. The deck of a small cast-iron footbridge seen along its railings, soft morning light, steep roofs with eye-shaped dormers behind. The bridge is whole and stands firmly. On the left, large, Hans, an invented trader from a folk tale: plump, a thin twisted moustache, a long mustard-yellow medieval coat and a red pointed cap, black paint on his fingers, one hand on his heart, swears something with an honest face. In the middle on the railing sits the hen: big, white, with a proud face, sloppily painted black from the head to the middle, the back half still white, and rolls her eyes. On the right, large, the toll keeper, an invented old man: thin, long grey beard, a green coat and a flat hat, wipes the hen's wing with a wet cloth, and the wing under the cloth is snow white. The outer sides of the bridge are not visible. Do not show anywhere: blood, wounds, dead birds, weapons, coats of arms, round emblems, inscribed plaques, dates, statues, books. This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### sib-5

```text
Use .codex-temp/finale-pilot/sib/1.png only as the reference for Mueller, the ore and the painting technique, not for the kitchen or the night light.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, terracotta roofs, warm ochre and cool blue-grey shadow, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Sibiu today, a golden evening on the deck of the same small cast-iron footbridge, seen along its railings, steep roofs with eye-shaped dormers behind. The bridge is whole and stands firmly. On the left, large, a present-day traveller of about thirty in a yellow jacket with a small backpack tells a tall tale, arms spread very wide, dusty shoes, laughing. On the right, large, leaning on the railing, the ghost of Franz Mueller, a mining official of 1782 with an invented face: about forty, lean, a long curious nose, a short white wig slightly askew, a snuff-brown coat with plain buttons and ink-stained white cuffs: whole and alive-looking, slightly transparent, softly glowing at the edges. He looks straight at the viewer and raises one finger as good advice. On his other palm sits the ore: a dull silvery-white lump of rock the size of a fist with one tiny fleck of gold and a small innocent face with two round eyes, winking. The outer sides of the bridge are not visible. Do not show anywhere: blood, wounds, dead birds, weapons, coats of arms, round emblems, inscribed plaques, dates, statues, books. This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### Правка трёх рисунков 28.12.2026

Вторым проходом убраны вещи не той эпохи: шпили собора в окне и коническая колба в сцене с посылкой, керосиновая лампа в позе 1, настенный светильник со стеклом в позе 2.

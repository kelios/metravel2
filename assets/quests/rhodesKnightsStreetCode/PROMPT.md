# Картинки для rhodes-knights-street-code

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: акварель и гуашь с тонкой линией, 3:2, без надписей, букв и цифр. Родос 1482 года: золотистый камень, синее море, один тёплый огонь. Важное не ставить в нижние 10 %, запас под кадр 16:9.

Джем: двадцать два года, высокий, полный, но подвижный, смуглый, короткая светлая борода, белый тюрбан, богатый восточный кафтан. Д'Обюссон: около шестидесяти, худой, седая борода, чёрный орденский плащ, показанный так, чтобы знак на нём был скрыт складкой. Портретного сходства не требовать.

**Обложка.** Утро 29 июля 1482 года. От большого парусника к берегу подошла галера, на воду выведен деревянный помост под коврами. Принц со спины делает первый шаг на берег, перед ним дорога, усыпанная цветами, и ворота между круглыми башнями. Стена над проходом завешена тканями. Праздник, в котором немного тревожно.

**Сцена 1, песня за столом** (к шагу 2-france). Вечер, зал с факелами, длинный стол. Музыкант с флейтами уже сел, певец в простой одежде поёт стоя. Принц слушает и впервые улыбается, магистр смотрит на него внимательно. На столе дыни, виноград, груши.

**Сцена 2, письмо из Каира** (к шагу 3-trinity). Дом в Каире, деревянная решётка на окне, полуденный свет полосами. Пожилая знатная женщина отдаёт посланцу тяжёлый кошель, рядом пустая подушка для гостя. Детей и младенцев в кадре нет.

**Финал.** Два ухода в одном кадре, без разделительной рамки: слева на рассвете уходит парусник, у борта одинокий принц смотрит на остров; справа зимним утром через городские ворота к кораблям идут рыцари с развёрнутыми однотонными знамёнами и барабанщиками. Между ними пустая площадь с каменной лестницей. Спокойно, без боя.

**Не показывать на обложке и в сценах** (разгадка): кардинала, мешки денег от султана, стражу вокруг Джема, замки Франции, рыцарей, уходящих с Родоса.

**Не показывать нигде** (ответы шагов): корону; ангелов и крылатые фигуры; шляпу кардинала; женщину с ребёнком на руках; четыре щита в раме; крест на щите, плаще или знамени; каменные шары на башне; минарет с балконами. Щиты лучше не рисовать вовсе.
Не показывать также бой, казнь, могилы, современные вывески.

## Готовые файлы (28.12.2026)

- art/cover.png → обложка
- art/scene-song.png → шаг 2-france
- art/scene-cairo.png → шаг 3-trinity
- финал: живая сцена, `scene.json` рядом с этим файлом

## Точные промпты

### rhodes-knights-street-code-cover

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, golden limestone, deep blue sea, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Rhodes, a radiant morning in July 1482. A galley has come to the shore and a wooden landing stage covered with splendid carpets has been built out over the water. In the centre, large, seen from behind at a slight angle, Prince Cem, twenty-two, an Ottoman prince: tall, stout but agile, tanned, with a short fair beard, a white turban and a rich crimson and gold patterned kaftan takes his first step on to the carpets, one hand on his heart. Before him lies a way strewn with flowers up to a high town gate between two round towers; the wall above the passage is completely covered by colourful hanging cloths. Townspeople lean from the walls and throw petals; one petal has landed on the nose of a very serious guard who tries not to sneeze. At the gate, small, Grand Master d'Aubusson, about sixty, lean, with a grey beard and clever eyes, bareheaded, in a long plain black cloak without any emblem, waits on a white horse with a smile that is a little too polite. Festive, with a tiny note of unease: long shadows fall from the gate towards the guest. Do not show anywhere: crosses, shields, coats of arms, a crown, angels or winged figures, a cardinal's hat, a woman with a child, stone balls on a tower, a minaret with balconies, a battle, graves, modern objects. All flags are plain, one colour, without emblems. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### rhodes-knights-street-code-scene-song

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, golden limestone, deep blue sea, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Rhodes, August 1482, evening. A vaulted stone hall with torches, a long festive table with melons, grapes and pears. A tired-looking musician sits at the side with a bundle of several flutes in his lap, a little offended. In front of the table stands a singer in simple clothes and sings a song of his homeland with closed eyes and a hand on his chest. Prince Cem, twenty-two, an Ottoman prince: tall, stout but agile, tanned, with a short fair beard, a white turban and a rich crimson and gold patterned kaftan, sits in the middle of the table with a slice of melon halfway to his mouth, has forgotten it and smiles for the first time, his eyes moist. Next to him Grand Master d'Aubusson, about sixty, lean, with a grey beard and clever eyes, bareheaded, in a long plain black cloak without any emblem, does not look at the singer but watches the prince attentively from the side. Do not show anywhere: crosses, shields, coats of arms, a crown, angels or winged figures, a cardinal's hat, a woman with a child, stone balls on a tower, a minaret with balconies, a battle, graves, modern objects. All flags are plain, one colour, without emblems. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### rhodes-knights-street-code-scene-cairo

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, golden limestone, deep blue sea, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A noble house in Cairo in the 1480s, midday. Light falls in stripes through a carved wooden lattice. An elderly noble woman with a proud, worried face, in a fine veil and dark blue robe, hands a heavy purse to a messenger in travelling clothes and does not let go of it yet, looking him straight in the eye. He bows, embarrassed. Beside her lies a large embroidered cushion for a guest, empty, with a bowl of fresh melon and two glasses set out next to it. Do not show anywhere: crosses, shields, coats of arms, a crown, angels or winged figures, a cardinal's hat, a woman with a child, stone balls on a tower, a minaret with balconies, a battle, graves, modern objects. All flags are plain, one colour, without emblems. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### rho-1

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, golden limestone, deep blue sea, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Rhodes, summer 1482, a sunny harbour square with low golden stone houses and masts behind them. In the middle, large, waist up, two men shake hands: on the left Prince Cem, twenty-two, an Ottoman prince: tall, stout but agile, tanned, with a short fair beard, a white turban and a rich crimson and gold patterned kaftan, open and trusting, on the right Grand Master d'Aubusson, about sixty, lean, with a grey beard and clever eyes, bareheaded, in a long plain black cloak without any emblem, smiling, his other hand holds a rolled paper with a plain red wax seal behind his back. A small brown monkey with a bright waistcoat sits on the prince's shoulder and looks suspiciously at the hidden paper; a green parrot sits on the prince's other shoulder. Do not show: crosses, shields, coats of arms, a crown, angels, a minaret. Flags plain, without emblems.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rho-2

```text
Use .codex-temp/finale-pilot/rho/1.png only as the reference for the prince, the monkey, the parrot and the painting technique, not for the place.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, golden limestone, deep blue sea, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. September 1482, dawn on the sea. The same prince stands large on the left at the rail of a big sailing ship and looks back at the small golden island town on the horizon, his smile has gone. Behind him at the right several silent guards in plain helmets stand so closely that there is no way past them. The monkey on his shoulder counts the guards on its fingers, the parrot has pulled its head into its feathers. Do not show: crosses, shields, coats of arms, a crown, angels, a minaret. Flags plain, without emblems.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rho-3

```text
Use .codex-temp/finale-pilot/rho/1.png only as the reference for the prince, the monkey, the parrot and the painting technique, not for the place.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, golden limestone, deep blue sea, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A tower room in a snowy French castle in the 1480s, a barred window with snow and bare hills, a warm fireplace. In the middle a table with a chessboard. On the left the same prince, a little older, a blanket over his kaftan, chin on his hand, has just lost and throws up his other hand with a helpless laugh. On the right on a high chair the monkey, very dignified, makes the winning move. The parrot on the back of the chair spreads its wings in triumph. Behind the half-open door stands a guard who secretly follows the game. Do not show: crosses, shields, coats of arms, a crown, angels, a minaret. Flags plain, without emblems.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rho-4

```text
Use .codex-temp/finale-pilot/rho/1.png only as the reference for the painting technique and, for the ghost, for the prince, the monkey and the parrot.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, golden limestone, deep blue sea, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Rhodes, a cold clear morning on 1 January 1523. Through a town gate in the middle walk weary knights in cloaks and plain armour, with plain unfurled banners and a boy drummer, towards ships in the harbour. On the right, large, Sultan Suleiman, twenty-eight, slim, with a thin moustache, a tall white turban and a dark green kaftan, sits on a horse and points the free way to the sea with an open hand, serious. On the left, large, stands the ghost of the same prince, pale and slightly transparent, glowing at the edges, with the ghostly monkey and parrot on his shoulders; he watches in amazement, eyebrows raised. Do not show: crosses, shields, coats of arms, a crown, angels, a minaret. Flags plain, without emblems.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rho-5

```text
Use .codex-temp/finale-pilot/rho/1.png as the reference for the square, the prince, the monkey, the parrot and the painting technique.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, golden limestone, deep blue sea, one warm light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. The same harbour square on a golden summer evening today, cafe tables with small lamps in the distance. On the left, waist up, a young woman and a young man in light modern clothes laugh and seal a promise with a handshake. On the right, large, the ghost of the same prince, slightly transparent, glowing warmly, bends towards the viewer, winks and raises one finger as good advice; under his arm he holds a big melon. The monkey on his shoulder lays its little paw on top of the two shaking hands as a witness, the parrot flaps its wings. Do not show: crosses, shields, coats of arms, a crown, angels, a minaret. Flags plain, without emblems.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### Правки рисунков 28.12.2026

```text
Вторым проходом убраны анахронизмы: бугенвиллея на обложке и в сцене песни заменена каперсом и виноградом, вид Каира перерисован без купольной мечети XIX века, стеклянные стаканы заменены керамическими чашками. Остальное в кадрах прежнее.
```

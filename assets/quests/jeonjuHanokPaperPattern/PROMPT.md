# Картинки для jeonju-hanok-paper-pattern (текст от 27.12.2026)

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Картинки нарисованы 27.12.2026. Прежний замысел с мастером бумаги отменён.

Общее: акварель и гуашь, 3:2, без надписей, иероглифов, букв и цифр. Тушь, тёплая охра, серо-синие горы, бумажный белый.
Одежда Чосона конца XVI века: светлые ханбоки, чёрные шляпы кат у книжников. Без оружия, крови и пожара крупным планом.

**Обложка.** Рассвет, горная тропа. Вереница носильщиков несёт на спинах деревянные сундуки, впереди двое немолодых книжников.
Далеко внизу в тумане черепичные крыши города волнами, как узор на бумаге.

**Сцена к шагу 4-wall.** Внутренний двор летним вечером: люди выносят сундуки из деревянного хранилища, седой книжник
придерживает крышку, второй смотрит на дорогу. Хранилище двухъярусное, показать фрагментом.

**Сцена к шагу 5-giant.** Хижина в горах Нэджансан, дождь. Двое у сундуков под навесом, один пишет кистью дневник, другой
греет руки у жаровни. Текст дневника не виден.

**Финал.** Утро у реки. На низком столе раскрытая старая книга, рядом такая же новая, из белой бумаги; страницы пустые.
За ними река и дальние горы.

**Чего не показывать нигде** (это ответы): внешнюю стену ворот Пхуннаммун и её форму; фасад и купола собора; каменных зверей
под плитой; дерево с молодым ростком рядом и ограду вокруг него; домик с решётчатыми стенами на Омокдэ; красные ворота со
стрелами; мост и постройку на нём.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-chests.png → шаг 4-wall
- art/scene-hut.png → шаг 5-giant
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### jeonju-hanok-paper-pattern-cover

```text
PROMPT:
Korean-flavoured watercolour and gouache with fine ink lines, warm ochre, grey-blue mountains, paper white. Korea, 1592, Joseon dynasty clothes. Heroes: two elderly country scholars in light hanbok coats and black wide-brimmed gat hats. An Ui, sixty-four, thin, long white beard. Son Hongnok, fifty-six, stockier, short greying beard. Kind, stubborn, dignified faces.

Dawn on a mountain path. The two scholars walk in front, An Ui with a walking stick, Son Hongnok steadying a wooden chest on the back-frame of the first porter. Behind them a line of porters carries wooden book chests on A-frame carriers uphill between pines and autumn-touched maples. Far below in the mist lie the tiled roofs of the town, wave after wave, like a pattern on paper. Determined, quiet mood, pale sky in the upper right.

Do not show: a fortress gate or a curved wall, a cathedral or domes, stone animals under a slab, a ginkgo tree with a sapling and a fence, a small house with latticed side walls, red gates with arrows, a bridge with a pavilion, weapons, blood, a burning building. No text, letters, Korean or Chinese characters, digits, signs, logos or watermarks; all pages and covers are blank. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### jeonju-hanok-paper-pattern-scene-chests

```text
Use cover.png as the reference for the two scholars and for the painting technique.

PROMPT:
Korean-flavoured watercolour and gouache with fine ink lines, warm ochre, grey-blue mountains, paper white. Korea, 1592, Joseon dynasty clothes. Heroes: two elderly country scholars in light hanbok coats and black wide-brimmed gat hats. An Ui, sixty-four, thin, long white beard. Son Hongnok, fifty-six, stockier, short greying beard. Kind, stubborn, dignified faces.

An inner courtyard on a summer evening: men carry wooden chests down the steps of a raised timber storehouse shown only as a fragment. An Ui holds down the lid of a chest, Son Hongnok stands by the open plain gate and looks anxiously at the road. An ox cart waits. Hurry without panic, long golden light.

Do not show: a fortress gate or a curved wall, a cathedral or domes, stone animals under a slab, a ginkgo tree with a sapling and a fence, a small house with latticed side walls, red gates with arrows, a bridge with a pavilion, weapons, blood, a burning building. No text, letters, Korean or Chinese characters, digits, signs, logos or watermarks; all pages and covers are blank. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### jeonju-hanok-paper-pattern-scene-hut

```text
Use cover.png as the reference for the two scholars and for the painting technique.

PROMPT:
Korean-flavoured watercolour and gouache with fine ink lines, warm ochre, grey-blue mountains, paper white. Korea, 1592, Joseon dynasty clothes. Heroes: two elderly country scholars in light hanbok coats and black wide-brimmed gat hats. An Ui, sixty-four, thin, long white beard. Son Hongnok, fifty-six, stockier, short greying beard. Kind, stubborn, dignified faces.

A small thatched hut high in the mountains in the rain. Under the eaves the two scholars sit by a row of wooden chests covered with oiled paper: Son Hongnok writes a diary with a brush, the page is turned away from us; An Ui warms his hands over a small clay brazier and watches the misty valley. Patient, cosy and lonely at once.

Do not show: a fortress gate or a curved wall, a cathedral or domes, stone animals under a slab, a ginkgo tree with a sapling and a fence, a small house with latticed side walls, red gates with arrows, a bridge with a pavilion, weapons, blood, a burning building. No text, letters, Korean or Chinese characters, digits, signs, logos or watermarks; all pages and covers are blank. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### jeo-1

```text
Use cover.png as the reference for the two scholars and for the painting technique.

PROMPT:
Night in front of the mountain hut, seen straight on, stage-like. In the centre a low wooden chest, on it lies one very thick old book with a blue cloth cover and stitched spine, standing slightly propped towards us; on its blank cover a gentle painterly sleeping face, eyes closed. Left of the chest An Ui sits on a straw mat, right of it Son Hongnok sits with a small writing table and a brush, a paper lantern hangs from the eaves. The left third of the picture beyond An Ui is empty misty darkness between pines. No other people.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### jeo-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Out of the mist on the left has stepped the spirit of the first king of the dynasty: a tall old man with a white beard in a deep blue royal robe with golden round dragon emblems and a black royal cap, softly glowing and slightly translucent, full length. He bends forward curiously and stretches a hand towards the book. Both scholars have risen to their knees; An Ui has firmly laid his palm on the book, politely but unyielding. The book is still asleep.
No text, letters, digits, signs or watermarks.
```

### jeo-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The king has drawn back his hand, scratches his beard and laughs good-naturedly. An Ui and Son Hongnok bow to him slightly and smile. The book has woken up: its eyes are open, it looks sideways at the king with a sly smile.
No text, letters, digits, signs or watermarks.
```

### jeo-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Golden morning, the mist glows, green mountains are visible. The book stands open on the chest and beams, and from its blank pages four new identical books with blue covers fly up into the air, flapping their white pages like the wings of birds. The king and both scholars look up at them with delight, Son Hongnok has thrown up his hands.
No text, letters, digits, signs or watermarks.
```

### jeo-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The four new books are far away in the sky, flying off in different directions, small. The old book stands closed on the chest, awake, and smiles straight at the viewer. The king and both scholars look at the viewer in a friendly way; the king has folded his arms, both scholars stand side by side next to the book with one hand each on it.
No text, letters, digits, signs or watermarks.
```

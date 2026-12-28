# Картинки для turku-two-banks (текст от 26.12.2026)

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Прежнее задание с почтальоном и конвертом отменено. Картинки и живой финал нарисованы и опубликованы 27.12.2026.

Общее: северная акварель, 3:2, без надписей, букв и цифр. Охра, серо-синяя вода, тёплые окна.

**Обложка.** Сумерки над Аурой, два берега: на одном деревянный старый город, на другом широкие новые улицы.
По мосту идёт человек с большой сумкой на спине, за ним санки. Башня собора видна далеко, без циферблата и без намёка на него.
Мост XIX века, каменный или деревянный, не похожий на нынешний Kirjastosilta.

**Сцена в середине.** Зимняя дорога, Матти Похто у крыльца хутора принимает из рук хозяйки стопку старых книг, рядом санки.
К шагу 3-aboa. Обложки книг без букв.

**Финал.** Утро, те же два берега, на воде два отражения одного светлого неба, на перилах моста лежит раскрытая старая книга.

**Чего не показывать нигде** (это ответы): гранитный камень с бронзовым планом и годом; башенные часы и вообще крупный циферблат; перо в руке и памятник
Портану; балкон дома Brinkkala; льва и фонтан; фасад со словом Bibliotheca; купол церкви; постамент Браге с девизом.
Пожар крупным планом тоже не нужен: он в истории короткий, тон квеста светлый.

## Точные промпты

Фактические задания генерации, служебные строки о сохранении файла убраны. Правки вторым проходом идут отдельными пунктами.

### turku-two-banks-cover

```text
PROMPT:
Northern watercolour illustration, ochre walls, grey-blue water, warm windows, Turku, Finland, early 1840s. Hero: a wandering book collector, a sturdy middle-aged Finnish man with a short brown beard, grey homespun coat, brown fur hat, and a large worn canvas sack on his back.

Winter dusk over the narrow river Aura, thin snow. The man crosses a low nineteenth-century wooden bridge, pulling a small wooden sledge loaded with old books tied with rope. On one bank stands a cluster of old small wooden houses, on the other a broad straight new street of low neoclassical ochre houses. Far away, small in the haze, the blunt brick silhouette of a cathedral tower with no dial and no detail. Main subject left or centre, calm sky in the upper right, tower top at least 15% below the top edge.

Do not show: clock faces or any large round dial, a stone with a bronze plan, a quill or a writer statue, balconies, lions, fountains, domes, church facades close up, pedestals or monuments, fire or ruins. No modern bridge. No text, letters, digits, signs, logos or watermarks, also none on books. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### turku-two-banks-cover-fix

```text
PROMPT:
Keep the whole picture, the man, his clothes, the bridge, the river, the houses, the light and the painting technique exactly as they are. Fix only the sledge rope. Remove the two straight sticks or cords that run forward and down from his lower hand toward the railing, and restore the railing, water and planks behind them. His lower arm now reaches back and down behind him, and one slack brown rope runs from this hand backward to the front crossbar of the wooden sledge with the books, clearly tied to it, so that he is pulling the sledge behind him. Correct hand anatomy. No text, letters, digits, clock faces or logos.
```

### turku-two-banks-scene-farm-books

```text
PROMPT:
Northern watercolour illustration, ochre walls, grey-blue water, warm windows, Turku, Finland, early 1840s. Hero: a wandering book collector, a sturdy middle-aged Finnish man with a short brown beard, grey homespun coat, brown fur hat, and a large worn canvas sack on his back.

A snowy country road at midday, a red-ochre log farmhouse. On the porch step a farm woman in a wool shawl hands the man a small stack of worn leather-bound old books; he takes them carefully with both hands. The wooden sledge with a few more books stands beside him. Blank covers.

Use .codex-temp/quests-plan/turku-two-banks/art/cover.png as the style and character reference: same river, same man and clothes, same painting technique.

Do not show: clock faces or any large round dial, a stone with a bronze plan, a quill or a writer statue, balconies, lions, fountains, domes, church facades close up, pedestals or monuments, fire or ruins. No modern bridge. No text, letters, digits, signs, logos or watermarks, also none on books. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### tur-0

```text
Keep absolutely everything the same. Change ONLY the big round clock on the tower: make the dial a little larger, and its single golden hand must point down and slightly to the right, exactly where five o'clock would be. Only one hand. No digits, letters or marks with text.
```

### tur-1

```text
Use .codex-temp/quests-plan/turku-two-banks/art/cover.png as the reference for the place, for the character if the prompt mentions one, and for the painting technique.

PROMPT:
Winter dusk on a wooden bridge in Turku. On the left the same book pedlar as in the reference, in a fur cap, grey coat and with a backpack, now facing the viewer in three-quarter view, full figure, a sled with old books on a rope behind him, looks up at the tower. On the right beyond the frozen river rises the big medieval cathedral tower of dark red brick with a tall green copper spire and a large round clock dial with only one golden hand and no digits, the dial seen clearly and rather large. Warm windows, light snow.
This is the first frame of an animated storybook scene with a locked camera: a clear stage-like composition, figures large and well separated, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### tur-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The clock dial on the tower has got a sleepy friendly face around its single hand: two half-open eyes and a smile. The pedlar shades his eyes with his hand and calls to it, mouth open.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

### tur-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The clock face winks and looks a bit guilty, eyebrows up. The pedlar laughs with his head thrown back, hands on his belt.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

### tur-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The pedlar has taken an old book from the sled and holds it out to the viewer with both hands, smiling warmly. The clock face smiles.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

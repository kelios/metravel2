# Картинки для rechytsa-dnieper-letter

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: акварель и гуашь с тонкой линией, 3:2, без надписей, букв и цифр. Днепр, высокий берег, серо-синий и охра, один тёплый огонь. Главное держать слева или по центру, справа сверху спокойное небо. В нижних 10% ничего важного, запас под кадр 16:9.
Историк: мужчина под шестьдесят, седые волнистые волосы, усы, тёмный сюртук. Гимназист: тот же человек в двадцать лет, тёмные кудри. Портретного сходства не требовать.

**Обложка.** Поздняя осень 1926 года, сумерки. Историк со спины стоит на высоком берегу Днепра с пустым раскрытым портфелем в руке. Внизу у причала небольшой пароход с одним тёплым окном, за рекой луга в тумане. Ветер гонит жёлтые листья, и среди них один чистый белый лист.
Загадка: где то, что лежало в портфеле. Ни кабинета, ни людей в форме, ни стопок бумаги.

**Сцена 1, рисовальщик у крепости** (к шагу 4-zamak). XVII век, ясное утро. Молодой голландский художник в широкополой шляпе сидит на складном стуле на лугу у Днепра и рисует. На дальнем холме деревянная крепость с шатровыми крышами и подъёмным мостом. Рядом пасётся его лошадь. Рисунок на доске повёрнут от зрителя. Боя и пожара нет.

**Сцена 2, телеграф ночью** (к шагу 3-poshta). Около 1910 года, контора в провинциальном городе. Телеграфист у аппарата под зелёной лампой, за его спиной шкаф с папками, кот спит на стуле. За окном снег. Текст на бланках не виден.

**Финал.** Живой финал готов отдельно: архивная комната ночью, Штамп запрещает рукопись и велит её размножить, Машинка печатает, две рукописи спят под присмотром Штампа, утром историк держит изданную книгу.

**Не показывать на обложке и в сценах** (разгадка): пишущую машинку, две одинаковые стопки листов, архив и сейф, заседание за столом.

**Не показывать нигде** (ответы шагов): перо на свитке и писчее перо вообще; витязей со щитом и цифры; фасад с балконом; каменный замок-фонтан и часы на башне; башню собора с колоколами; окно костёла с круглым верхом; крест с двумя перекладинами и часовню.
Не показывать также картины Александра Исачёва и подражания им, рисунки Вестерфельда, могилы, военную технику, флаги, гербы, современные вывески.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-fortress.png → шаг 4-zamak
- art/scene-telegraph.png → шаг 3-poshta
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### rechytsa-dnieper-letter-cover

```text
PROMPT:
Late autumn of 1926, dusk. A man of about sixty with grey wavy hair, dark frock coat, seen from behind, stands on the high bank of a wide calm river, left of centre, holding an open empty leather briefcase in one hand. Below at a small wooden pier a little river steamer with one warm lit window. Beyond the river, flat meadows in mist. The wind carries yellow leaves, and among them one single clean white blank sheet of paper flying over the river. Muted grey-blue and ochre, one warm light, calm sky on the upper right. Quiet mystery, no other people, no buildings in the foreground. Watercolour and gouache with a fine ink line. No text, letters, digits, signs, flags, emblems or watermarks anywhere. Nothing important in the bottom tenth of the picture.
```

### rechytsa-dnieper-letter-scene-fortress

```text
PROMPT:
Seventeenth century, clear morning. A young Dutch artist in a wide-brimmed hat and plain travelling clothes sits on a folding stool in a riverside meadow and draws with concentration; the drawing board is turned away from the viewer. His horse grazes beside him. On the far hill above the river stands a wooden fortress of pine logs with tent-shaped roofs, five towers and a drawbridge. Peaceful, dewy grass, no battle, no soldiers, no fire, no quill pen: he draws with a stick of charcoal. Watercolour and gouache with a fine ink line. No text, letters, digits, signs, flags, emblems or watermarks anywhere. Nothing important in the bottom tenth of the picture.
```

### rechytsa-dnieper-letter-scene-telegraph

```text
PROMPT:
Around 1910, a small provincial telegraph office at night. A telegraph clerk with a neat moustache, dark uniform jacket, sits at a brass telegraph key under a green-shaded lamp and taps a message. Behind him a tall wooden cabinet full of paper folders. A tabby cat sleeps on a chair. Snow falls outside the window. Paper forms on the desk are blank or show only unreadable faint strokes. No typewriter, no clock, no pen. Watercolour and gouache with a fine ink line. No text, letters, digits, signs, flags, emblems or watermarks anywhere. Nothing important in the bottom tenth of the picture.
```

### rch-1

```text
PROMPT:
Watercolour and gouache with a fine ink line. An archive room at night in the 1920s, seen straight on, stage-like. A long dark wooden table runs across the whole picture. Behind it tall shelves with rows of cardboard folders tied with string, and on the far right a half-open door with a dark corridor. A green-shaded lamp hangs above the table and gives warm light. On the table stand three characters, each about the size of a large melon, with lively painterly faces and small arms and legs. On the left: an old black typewriter with round keys, kind sly eyes and a smile, no paper in it yet. In the centre: a thick manuscript, a tall stack of yellowed sheets tied crosswise with a red ribbon, with big worried eyes, hugging itself. On the right: a big strict rubber stamp with a round turned wooden handle as a bald head, bushy eyebrows and a moustache, one arm raised in a forbidding gesture, scowling at the manuscript.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rch-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The typewriter on the left has come to life with joy: it types with its own small hands, laughing, and sheets of paper with faint unreadable strokes fly out of it in an arc over the table. The manuscript in the centre looks at the typewriter with surprise and hope. The rubber stamp on the right has lowered its arm, folded both arms on its chest and looks away with dignity, as if everything goes by the rules.
No text, letters, digits, signs or watermarks.
```

### rch-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
No more flying sheets. In the centre, instead of the manuscript there now stand two identical manuscript twins side by side, slightly thinner, each tied with a red ribbon, holding hands and beaming with joy. The typewriter on the left bows proudly. The rubber stamp on the right stares at the twins with wide round eyes, its mouth open, counting them with a raised finger.
No text, letters, digits, signs or watermarks.
```

### rch-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Many years later: the same room, thin cobwebs on the shelves. The two manuscript twins sleep on the table in the centre, leaning against each other, covered with a small blanket. The typewriter on the left dozes with closed eyes. The rubber stamp on the right, older, with a grey moustache, stands guard over the twins with a small lantern in its hand and carefully straightens their blanket; its face is still strict but tender.
No text, letters, digits, signs or watermarks.
```

### rch-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Morning: the door on the right is wide open and bright golden sunlight pours from it into the room; no cobwebs, no blanket, no lantern. In the doorway behind the table stands a man of about sixty with grey wavy hair, a grey moustache and a dark frock coat, large, waist up, holding a new thick hardcover book with a plain blank dark-red cover open in his hands; he looks at the viewer with a happy, moved smile. On the table the two manuscript twins wave to the viewer, the typewriter applauds, the rubber stamp wipes a tear of joy from its eye.
No text, letters, digits, signs or watermarks.
```

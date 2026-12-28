# Картинки: Страсбург, что прятал Гутенберг?

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

## Общий стиль

Рисованная историческая иллюстрация, тёплый свет свечи против зимней синевы, крупные ясные формы, живая линия. Страсбург 1438–1439 годов: фахверк, островерхие крыши, снег. 3:2, 1536×1024, запас под обрезку 16:9, важное не в нижних 10 %. Без текста, букв, цифр, логотипов и рамок. Люди в одежде XV века, лица с характером.

## Обложка

Ночь, снег. По мостику над чёрной водой бежит слуга с фонарём, полы плаща отлетели. За его спиной в тёмном доме светится одно окно, в нём виден силуэт человека, накрывшего тканью что-то высокое на столе. Настроение: успеет или нет. Предмет под тканью опознать нельзя.

## Сцена 1. Бессонная работа

Комната ночью, свеча почти догорела. Усталый Андреас с закатанными рукавами отмахивается от торговки с корзиной. На столе ткань, под ней угадывается что-то угловатое. Торговка всплеснула руками.

## Сцена 2. Опоздал

Утро 26 декабря, тот же дом. Токарь стоит на пороге, снег на плечах. Посреди комнаты большой деревянный винтовой станок, внутри пусто. За дверью мелькает чей-то плащ.

## Финал, живая сцена

Комната в старой башне, 1745 год. Историк в парике и камзоле раскрывает пыльный том, луч из узкого окна падает на страницу (текст неразличим). Из пыли в луче встают полупрозрачные свидетели: торговка, токарь, слуга, молодой Андреас. Потом луч становится отсветом пожара, том исчезает, а на полках остаётся ряд одинаковых книг. Стиль рисованных поз с титрами и напутствием, как в утверждённых финалах.

## Не показывать на обложке и в сценах (разгадка)

Печатные листы, литеры, наборные кассы, стопки одинаковых книг, пожар библиотеки, сам печатный процесс. Книги и историк появляются только в финале.

## Не показывать нигде (ответы шагов)

Навес или крышу над мостом и слово об этом; повёрнутый мостик; кожи и шкуры на чердаках; башенные часы; зеркала, в том числе на стене и в руках; лист с надписью у статуи; юношу с яблоком; ювелира за работой, золото и табличку улицы.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-night.png → шаг 3-oster
- art/scene-late.png → шаг 1-faisan
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### strasbourg-ill-five-arms-cover

```text
PROMPT:
Hand-drawn historical storybook illustration, watercolour and gouache with a lively ink line, warm candlelight against winter blue, large clear shapes, expressive faces, a touch of gentle humour. Strasbourg, Alsace, Christmas 1438: half-timbered houses, steep roofs, snow, 15th-century clothes. 3:2. Night, falling snow. A young servant with a lantern runs across a small open wooden footbridge over a black canal, coat flying behind him, face full of panic, glancing over his shoulder. Behind him, in a dark half-timbered house, a single window glows: inside, the silhouette of a man hurriedly throws a large cloth over something tall standing on a table; the object cannot be recognised. A cat on the railing watches the runner in surprise. Mood: will he make it in time? Do not show anywhere: roofed bridges, a turning bridge, hides or skins, a church clock, mirrors, a printed or written sheet, books, type, printing, an apple, a goldsmith, gold, street signs. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### strasbourg-ill-five-arms-scene-night

```text
PROMPT:
Hand-drawn historical storybook illustration, watercolour and gouache with a lively ink line, warm candlelight against winter blue, large clear shapes, expressive faces, a touch of gentle humour. Strasbourg, Alsace, Christmas 1438: half-timbered houses, steep roofs, snow, 15th-century clothes. 3:2. A room at night, the candle almost burnt down. An exhausted middle-aged craftsman with rolled-up sleeves, dark circles under his eyes and tousled hair waves away a stout market woman with a basket, without looking up from his work. On the table a cloth covers something angular that cannot be recognised. The woman throws up her hands in amazement, eyebrows high. A few coins lie on the floor, a pear with one bite taken rests on the bench. Do not show anywhere: roofed bridges, a turning bridge, hides or skins, a church clock, mirrors, a printed or written sheet, books, type, printing, an apple, a goldsmith, gold, street signs. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### strasbourg-ill-five-arms-scene-late

```text
PROMPT:
Hand-drawn historical storybook illustration, watercolour and gouache with a lively ink line, warm candlelight against winter blue, large clear shapes, expressive faces, a touch of gentle humour. Strasbourg, Alsace, Christmas 1438: half-timbered houses, steep roofs, snow, 15th-century clothes. 3:2. Early winter morning, pale blue light through the open door. A sturdy wood turner stands in the doorway, snow on his shoulders, hat in his hand, mouth open in dismay. In the middle of the room stands a large wooden screw press, completely empty; two big wooden screws lie on the floor beside it. In the opposite doorway the hem of a cloak and one boot are just disappearing. Wet footprints lead from the press to that doorway. Do not show anywhere: roofed bridges, a turning bridge, hides or skins, a church clock, mirrors, a printed or written sheet, books, type, printing, an apple, a goldsmith, gold, street signs. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### str-1

```text
PROMPT:
Hand-drawn historical storybook illustration, watercolour and gouache with a lively ink line, warm candlelight against winter blue, large clear shapes, expressive faces, a touch of gentle humour. 3:2. A round room in an old stone tower, Strasbourg, 1745. A cheerful middle-aged historian in a powdered wig and a brown 18th-century coat, spectacles on his nose, cobwebs on his sleeve, stands on the right side of the picture behind a heavy oak table and has just opened a huge dusty parchment volume. A bright beam of light from a narrow window falls on the open pages; a cloud of golden dust rises from them. He sneezes from the dust and at the same time stares at the page with wide delighted eyes. Shelves with old volumes behind him. The left half of the room is empty and dim. The writing on the pages is only faint unreadable strokes. No mirrors, no printed sheets, no clock.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### str-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Out of the golden dust three glowing, slightly translucent figures in 15th-century clothes have risen in the left half of the room, all talking at once and interrupting each other: a stout market woman with a basket, hands on hips; a sturdy wood turner with a hat, pointing at an imaginary object; a young servant with a lantern, shielding his mouth with a hand as if telling a secret. The historian leans back in astonishment, wig askew, hands raised, delighted.
No text, letters, digits, signs or watermarks.
```

### str-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
A fourth glowing translucent figure has burst out of the open volume in the middle of the picture: Gutenberg, a tall man of about forty with a long beard, a fur-trimmed cap and a craftsman's apron, terribly agitated, one finger pressed to his lips, the other hand waving at the three witnesses to stop talking. The market woman laughs straight in his face, the turner shrugs, the servant hides behind his lantern. The historian writes hastily with a quill on a loose sheet, grinning.
No text, letters, digits, signs or watermarks.
```

### str-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The light has changed to an anxious red glow. The old volume on the table is burning, its pages turn into sparks; the three witnesses look down at themselves in fright, they are fading and dissolving into sparks from the feet up, reaching out their hands. Gutenberg clutches his head in despair. The historian, calm and sly, hides something large behind his back and winks at the viewer.
No text, letters, digits, signs or watermarks.
```

### str-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Warm golden light again, no fire. The shelves of the whole room are now filled with rows of identical new brown books without any lettering. The historian proudly holds out one open book of the same kind; from it the three witnesses, bright and whole again, lean out up to the waist, laughing and chatting. More tiny copies of the same three witnesses look out of other books on the shelves. Gutenberg stands in the middle, no longer angry, laughing with his arms wide open, ink stains on his fingers.
No text, letters, digits, signs or watermarks.
```

### правка strc-2 (поверх первой версии картинки)

```text
Edit of the previous version of this picture, landscape 1536x1024.

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Remove the decorated fir tree with candles on the right completely; in its place show an ordinary snowy half-timbered house with one lit window and the snowy bank of the canal. Remove the green garland with red berries above the big window on the left; leave plain snowy timber. The cathedral tower in the distance is still under construction: its spire is unfinished, a little shorter, with wooden scaffolding and a small crane at the top. Everything else stays exactly the same.
No text, letters, digits, signs or watermarks.
```

### правка strl-2 (поверх первой версии картинки)

```text
Edit of the previous version of this picture, landscape 1536x1024.

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Remove the two huge wooden screws from the floor completely; the stone floor there is empty, only wood shavings and wet footprints. On the table of the empty press lie two tiny wooden turning knobs, each no bigger than a walnut. Everything else stays exactly the same.
No text, letters, digits, signs or watermarks.
```

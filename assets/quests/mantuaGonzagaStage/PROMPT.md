# Картинки для mantua-gonzaga-stage

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

## Общее

Акварель и гуашь с живой тонкой линией, формат 3:2, без надписей. Важное не ставить в нижние 10 %, кадр должен выдержать обрезку 16:9.

Персонажи:
- **Маттелло**, живой шут, конец XV века: лет сорока, худой, быстрые глаза, коричневая монашеская ряса не по размеру, из-под капюшона торчит красно-зелёный шутовской колпак с бубенцами.
- **Пьяве**, либреттист, 1850: сорок лет, высокий лоб, тёмные вьющиеся волосы, густая тёмная борода, тёмный сюртук, белая рубашка (по прижизненному портрету). В Венеции с цензурой договаривался он, а не Верди: Верди в кадре только письмом в руке.
- **Мартелло**, чиновник: лет пятидесяти, седые бакенбарды, тёмно-серый мундир без знаков различия, перо за ухом.
- **Герцог**: без портретного сходства, вишнёвый камзол, белый воротник, самодовольная улыбка.
- **Риголетто**, выдуманный шут: горбатый, немолодой, жёлто-синий костюм, рогатый колпак, грустные глаза.

**Обложка.** Маттелло в рясе и колпаке сидит на краю театральных подмостков посреди площади Мантуи и смотрит, как за кулисой примеряют пустой герцогский камзол. Позади старые дома и вечерний свет.

**Сцена 1** (к шагу 4). Лунная улица 1582 года: молодой принц со щитом толкает закутанного прохожего, приятель принца оборачивается. Момент до драки, без крови.

**Сцена 2** (к шагу 8). Распродажа во дворце: носильщики выносят картины в рамах, купец считает, старый слуга обнимает последнюю раму.

## Финал: живая легенда, пять поз

| Поза | Что происходит | Реплики (титры) |
| --- | --- | --- |
| 1 | Пьяве с письмом от Верди и Мартелло над рукописью | Мартелло: «Короля нельзя». Пьяве: «Верди меня съест» |
| 2 | Пьяве ведёт пером по карте, Мартелло задумался | Пьяве: «Может, Мантуя?» Мартелло: «Я там служил…» Титр в углу: «Так могло быть» |
| 3 | Герцог выходит на сцену, писарь вымарывает строку | Герцог: «А фамилия?» Писарь: «И так узнают» |
| 4 | Риголетто получает ключ от чужого дома | Риголетто: «Я же выдуманный». Горожанин: «Зато с адресом» |
| 5 | Маттелло диктует письмо секретарю на пустой площади | Маттелло: «Пиши: место шута было занято» |

Напутствие: «Заиграет песенка герцога, вспомни про Маттелло».

Не показывать на обложке и в сценах (разгадка): соборных священников у дома Риголетто, вычеркнутую фамилию, Пьяве и Мартелло с картой.

Везде: никаких машин, фонарей, мебели уличных кафе и других современных предметов.

Не показывать нигде (ответы шагов): башенки над круглым окном, венок на фронтоне, статую Мадонны под часами, клетку на башне, ряд из семи окон, отверстия в острых фронтонах, табличку у ворот.

## Готовые файлы (28.12.2026)

- art/cover.png → обложка
- art/scene-night.png → шаг 4-torre-orologio
- art/scene-sale.png → шаг 8-palazzo-ducale
- финал: живая сцена, `scene.json` рядом с этим файлом

## Точные промпты

### mantua-gonzaga-stage-cover

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm evening light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A thin quick-eyed man of about forty in an oversized brown friar's habit, a red and green jester's cap with bells poking out from under the hood, sits on the edge of a small wooden stage in the middle of a northern Italian Renaissance square. Behind him two stagehands hold up an empty cherry-red ducal doublet with a white collar, as if looking for somebody to wear it. Arcades and old warm-coloured houses in the background, kept simple. Do not show anywhere: a clock tower, a statue in a niche, a cage, a wreath, pointed gables with round openings, a church front with turrets, a plaque. No cars, street lamps, café furniture or modern objects. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### mantua-gonzaga-stage-scene-night

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, cool moonlight and deep blue shadows, large clear shapes, expressive faces, a touch of gentle humour, 3:2. A narrow Italian street in the summer of 1582. A nineteen-year-old prince in a light doublet and tall cap playfully shoves a passer-by with a small round shield; the passer-by, a young man wrapped in a dark cloak, turns in surprise; the prince's friend looks back over his shoulder. The moment before a quarrel: no blood, no wounds, no drawn swords. Do not show anywhere: a clock, a statue, a cage, masks. No cars, street lamps, café furniture or modern objects. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### mantua-gonzaga-stage-scene-sale

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, soft daylight, large clear shapes, expressive faces, a touch of gentle humour, 3:2. The great hall of an Italian palace around 1627 during a sale. Porters in simple jackets carry out large gilt-framed paintings, the pictures turned away or only loosely suggested; a merchant in black with a white ruff counts on his fingers; an old servant hugs the last small frame and will not let go. Pale empty rectangles remain on the walls. Do not show anywhere: a cage, a wreath, a religious statue, the row of windows outside. No cars, street lamps, café furniture or modern objects. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### man-1

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm lamplight, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Venice, 1850, a plain office. On the left a librettist of forty, high forehead, dark wavy hair, thick dark beard, dark frock coat, white shirt, a worried and slightly comic look, holds a crumpled unfolded letter in one hand and shields a stack of blank-looking manuscript pages with the other. On the right an official of about fifty, grey side-whiskers, plain dark grey uniform, a quill behind his ear, raises one finger in refusal. A small paper crown lies on the desk between them. This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No cars, street lamps, café furniture or modern objects. No text, letters, digits, signs, logos or watermarks.
```

### man-2

```text
Use .codex-temp/finale-pilot/man/1.png as the reference for the two men, their clothes, the office, the light and the painting technique.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, warm lamplight, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Use pose 1 as the character reference: the same official and the same librettist. The librettist hopefully points his quill at one spot on an unlabelled map of northern Italy; the official leans back, chin in hand, looking past the map with a dreamy half-smile, as if remembering an old posting. This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No cars, street lamps, café furniture or modern objects. No text, letters, digits, signs, logos or watermarks.
```

### man-3

```text
Use .codex-temp/finale-pilot/man/1.png only as the reference for the painting technique, not for the people or the office.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, golden stage light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Same style as pose 1. A smug duke in a cherry-red doublet and white collar steps through a theatre curtain, one hand on his chest, and looks down puzzled at a small clerk who is blotting out a line on a sheet of paper; the sheet shows only a thick ink smear. This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No cars, street lamps, café furniture or modern objects. No text, letters, digits, signs, logos or watermarks.
```

### man-4

```text
Use .codex-temp/finale-pilot/man/1.png only as the reference for the painting technique, not for the people or the office.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, soft morning light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Same style as pose 1. In front of an open gate of an old Italian house with a small arcaded porch, a stooped elderly jester in a yellow and blue costume and a two-horned cap, sad kind eyes, receives a large iron key from a cheerful townsman in a nineteenth-century waistcoat. The jester points at himself in disbelief. This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No cars, street lamps, café furniture or modern objects. No text, letters, digits, signs, logos or watermarks.
```

### man-5

```text
Use .codex-temp/quests-plan/mantua-gonzaga-stage/art/cover.png only as the reference for the jester in the friar habit and the painting technique, not for the stage, the stagehands or the doublet.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, quiet dusk light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Same style as pose 1; use the cover as the reference for the jester. On an empty cobbled square the thin man in the oversized brown friar's habit, jester's cap with bells under the hood, dictates with a grand gesture; beside him a tired young secretary of the 1490s writes on a board on his knees and hides a smile. This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No cars, street lamps, café furniture or modern objects. No text, letters, digits, signs, logos or watermarks.
```

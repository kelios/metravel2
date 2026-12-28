# Кембридж: мелодия, которую не съело время. Задания на картинки

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общий стиль: тёплая рисованная книжная иллюстрация, английский университетский город, медовый камень, вечерний свет. Без надписей, букв, цифр, логотипов и водяных знаков.

## Нельзя рисовать: это ответы
- петуха или любую фигурку на шпиле Круглой церкви (шпиль обрезать краем кадра);
- решётку под короной и вообще опускную решётку на воротах;
- пустой белый щит и ряд гербов на воротах Тринити;
- ряд высоких печных труб над стеной;
- полумесяц, луну в небе;
- солнечные часы;
- год над циферблатом церкви, любые цифры;
- гранёный почтовый ящик;
- латинскую надпись под часами.
Биг-Бен и Вестминстер не показывать на обложке и в сценах: это развязка.

## Обложка, 16:9
Prompt: Warm hand-painted storybook illustration, golden evening on an old English university street with honey-coloured stone buildings. In the foreground a large round golden clock disc behind glass, with a fantastical grasshopper-like creature crouching on its rim. Four small glowing musical notes slip out of its reach and fly away over the rooftops into a soft clear sky. A parked bicycle leans on a wall. No text, no letters, no numbers, no heraldic shields, no chimneys, no moon, no weathervane, no sundial, no post box.
Главный предмет в центре: края обрежутся на карточке.

## Сцена 1. Мальчик и апельсин
Prompt: Warm storybook illustration, England around 1779. A very small boy in a simple jacket sits at a wooden chamber organ in a candlelit parlour and laughs, turning away from the keys. An elegantly dressed lady offers him an orange, a gentleman holds a slice of cake. No text, no letters, no coats of arms, no windows with moon.

## Сцена 2. Крошечный садик
Prompt: Warm storybook illustration, late 18th century Cambridge college lane. A short, good-natured professor in a black gown proudly waters a tiny triangular garden with a tiny wooden fence in the corner of a stone wall. Two students peek around the corner, trying not to laugh. No text, no letters, no coats of arms, no chimneys, no moon, no sundial.

## Финал: рисованные позы, титры, напутствие
Здесь Лондон уже можно показать.
1. Студент 1830-х стоит на улице Кембриджа с поднятой головой и слушает звон, четыре ноты кружат над ним.
2. Он же, старше, с чертежом часов под мышкой, несёт ноты в дорожном саквояже.
3. Часовая башня над Темзой в утренней дымке, ноты вылетают из неё над городом. Циферблат без читаемых цифр.
4. Современная дверь, рука у звонка, те же четыре ноты; на полке рядом игрушечный кузнечик-чудище смотрит обиженно.
Prompt для ключевого кадра: Warm storybook illustration, a Victorian gentleman with a travelling bag from which four glowing musical notes escape, behind him a tall London clock tower above the Thames at dawn, no readable numerals, no text.
Титры: «Кембридж, 1794», «Лондон, 1859», «Сегодня, где-то у двери». Напутствие: «Услышишь знакомый перезвон, вспомни, откуда он родом».
Мелодия: четыре ноты, четыре фразы. Запись брать только со свободной лицензией или сыграть самим.

## Готовые файлы (28.12.2026)

- art/cover.png → обложка
- art/scene-orange.png → шаг 4-lane
- art/scene-garden.png → шаг 5-jowett
- финал: живая сцена, `scene.json` рядом с этим файлом

## Точные промпты

### cambridge-clock-devours-time-cover

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, honey-coloured stone, one warm light against cool blue shadow, large clear shapes, expressive faces, a touch of gentle humour, 3:2. An old English university town. Golden late evening, a street corner. Large in the centre a huge round rippled golden clock disc without hands and without numerals, with small blue lights, set in a wall; on its upper rim crouches a fantastical golden grasshopper-like time-eating beast with long jointed legs, big round eyes, small fangs and a spiky back, comic rather than scary, it has just snapped its jaws and missed: four small glowing golden musical notes slip out past its nose and fly up over the roofs into a clear soft sky. The beast looks after them, offended and cross-eyed. Below at the left a student on an old bicycle has stopped, one foot on the ground, scarf flying, and stares up with an open mouth. Do not show anywhere: a weathercock or any figure on a roof tip, a portcullis or gate grating, coats of arms or shields, tall chimneys, the moon or a crescent, a sundial, numerals, a pillar post box, inscriptions, a famous London clock tower, modern cars. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### cambridge-clock-devours-time-scene-orange

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, honey-coloured stone, one warm light against cool blue shadow, large clear shapes, expressive faces, a touch of gentle humour, 3:2. An old English university town. England around 1779, a candlelit parlour. A very small boy of three in a little velvet jacket sits on a high cushion at a wooden chamber organ, has turned away from the keys and chases a wooden toy with his foot, laughing. Around him elegantly dressed grown-ups in wigs try to lure him back to the keyboard: a lady holds out an orange, a stout gentleman kneels with a slice of cake, an old man holds an apple. The boy bargains: he points at the biggest piece. No windows. Do not show anywhere: a weathercock or any figure on a roof tip, a portcullis or gate grating, coats of arms or shields, tall chimneys, the moon or a crescent, a sundial, numerals, a pillar post box, inscriptions, a famous London clock tower, modern cars. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### cambridge-clock-devours-time-scene-garden

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, honey-coloured stone, one warm light against cool blue shadow, large clear shapes, expressive faces, a touch of gentle humour, 3:2. An old English university town. A Cambridge college lane, late 18th century. In the corner of a high stone wall lies a ridiculously tiny triangular garden, three flowers and a cabbage, behind a tiny wooden fence that reaches only to the ankle. A very short good-natured professor in a black gown and a wig waters it with a big watering can with enormous pride and has almost no room for his shoes. Behind the corner two students bite their sleeves with laughter, one writes something on a scrap of paper on the back of the other. Do not show anywhere: a weathercock or any figure on a roof tip, a portcullis or gate grating, coats of arms or shields, tall chimneys, the moon or a crescent, a sundial, numerals, a pillar post box, inscriptions, a famous London clock tower, modern cars. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### cbr-1

```text
PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, honey-coloured stone, one warm light against cool blue shadow, large clear shapes, expressive faces, a touch of gentle humour, 3:2. An old English university town. Night, seen straight on. On the right half, large, a big round rippled golden clock disc without hands and numerals, with tiny blue lights, in a dark stone wall; on its rim sits a fantastical golden grasshopper-like time-eating beast with long jointed legs, big round eyes, small fangs and a spiky back, comic rather than scary, very large, bib-like shadow under its chin, licks its lips and stares greedily at four small glowing golden musical notes with tiny frightened faces that dance in the air in the middle of the picture. On the left a dark empty pavement and an old stone wall with a warm lantern: free space for another figure. Do not show: coats of arms, chimneys, the moon, numerals, inscriptions, a weathercock.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### cbr-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
On the free pavement at the left now stands, large, a self-confident Victorian gentleman of about forty with thick dark side whiskers, in a long dark frock coat and a tall hat, a ghost from the past, slightly glowing at the edges. He holds a wide open leather travelling bag, and the four notes jump into it one after another, the last one is still in the air. He wags his finger at the beast. The beast has snapped its jaws on empty air and looks insulted.
No text, letters, digits, signs or watermarks.
```

### cbr-3

```text
Use .codex-temp/finale-pilot/cbr/2.png only as the reference for the gentleman with the travelling bag (same face, side whiskers, coat, hat), for the notes and the painting technique, not for the place.

PROMPT:
Watercolour and gouache storybook history illustration with a fine lively ink line, honey-coloured stone, one warm light against cool blue shadow, large clear shapes, expressive faces, a touch of gentle humour, 3:2. An old English university town. London, 1859, a pink misty dawn over the Thames. On the right rises the tall Victorian Gothic clock tower of the parliament; its dial is hazy, without readable numerals. On the left in the foreground, large, waist up, the gentleman with the open travelling bag, hat pushed back, very pleased with himself, conducts with one hand; four small glowing golden musical notes, now big, proud and shining, fly from the bag around the tower and over the river. A boatman below has taken off his cap and listens. Pigeons fly up. Do not show: coats of arms, chimneys, the moon, numerals, inscriptions, a weathercock.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### cbr-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The beast is not greedy any more: one of the notes has landed on the tip of its nose, the other three sit in a row on its back like small birds and sing with open mouths. The beast squints at the note on its nose, melts with pleasure and holds its front legs together like someone at a concert, a small tear of joy in its eye.
No text, letters, digits, signs or watermarks.
```

### cbr-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
On the pavement at the left now stand a young woman and a boy today, in light modern jackets, with a small backpack; the boy sings with his mouth wide open, the woman laughs. The beast leans out of the wall towards the viewer, winks with one eye and waves with one long front leg. The four notes dance in a circle above everybody's heads.
No text, letters, digits, signs or watermarks.
```

### Правка обложки 28.12.2026

На первом варианте фон занял купол Рэдклиффской камеры, а это Оксфорд. Второй проход заменил только фон: «one long late Gothic college chapel of pale stone, very high windows, four slender pinnacled corner turrets, seen across a lawn; no dome, no columns».

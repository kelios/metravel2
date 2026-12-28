# Картинки для busan-nampo-book-film

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: корейская акварель с тушью, 3:2, без букв, иероглифов и цифр. Серо-синее море, тёплые фонари,
охра рыночных навесов. Люди в одежде начала 1950-х. Без солдат, оружия, огня и крови.

**Обложка.** Вечер, тонкий молодой месяц над перилами старого разводного моста, на самом мосту никого. На переднем плане
рыночный торговец в поношенном пальто складывает прилавок и смотрит в ту сторону. Мост довоенный, низкий, без столбов с табличками.
(В песне над перилами только месяц, ожидание у моста додумали слушатели, поэтому человека на мосту не рисовать.)

**Сцена 1, к шагу 4-words.** Тэгу, ночь, кафе на втором этаже. Окна завешены толстыми одеялами, под одной лампой певец у
микрофона, рядом несколько музыкантов со скрипкой и контрабасом. Певец в рубашке с расстёгнутым воротом.

**Сцена 2, к шагу 5-market.** Рынок Кукчэ в начале пятидесятых: торговец за прилавком с банками и чайниками откладывает в сторону
пару тёплых детских ботинок. Вокруг дощатые ряды и навесы.

**Финал.** Летний день, двор музея. Двенадцать женщин от шестидесяти до восьмидесяти лет, в ханбоках и летних платьях, смеются и хлопают в такт небольшому оркестру
(труба, барабан, без аккордеона). Лица
обобщённые, без сходства с участницами встречи 2010 года. Вдали бледный дневной месяц.

**Чего не показывать нигде** (это ответы):
- аккордеон, баян, гармонь;
- детей, закрывающих уши;
- дракона с шаром и вообще белый шар;
- человека с книгами и галстуком, крупный галстук;
- женщину с узлом на голове, семью беженцев у воды;
- табличку с иероглифами на столбе моста;
- здание с дугами-крыльями, чаек в небе и на перилах.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-cafe.png → шаг 4-words
- art/scene-boots.png → шаг 5-market
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### busan-nampo-book-film-cover

```text
PROMPT:
Korean-flavoured watercolour with fine ink lines and gouache, grey-blue sea, warm lanterns, ochre market awnings. Busan, Korea, early 1950s, everyday clothes of that time. Hero: a Korean market trader of about thirty-five, lean, kind tired face, short black hair, worn grey-brown overcoat, a knitted scarf.

Evening on the harbour embankment. In the foreground on the left the trader is packing up his small wooden stall with kettles, enamel bowls and folded cloth, a paper lantern glows above it; he has stopped, one hand on the stall, and looks over his shoulder at the bridge. In the middle distance an old low steel-and-stone bascule bridge of the 1930s with plain railings, completely empty, nobody on it. A thin young crescent moon hangs right over its railings, reflected in the calm grey-blue water. Longing and tenderness, calm sky in the upper right.

Do not show: an accordion or concertina, children covering their ears, a dragon, a white ball, a man with a stack of books, a necktie, a woman carrying a bundle on her head, a refugee family by the water, a plaque with characters, a building with wing-shaped arcs, seagulls or any birds, soldiers, weapons, fire, blood. No text, letters, Korean or Chinese characters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### busan-nampo-book-film-scene-cafe

```text
Use cover.png as the reference for the trader and for the painting technique.

PROMPT:
Korean-flavoured watercolour with fine ink lines and gouache, grey-blue sea, warm lanterns, ochre market awnings. Busan, Korea, early 1950s, everyday clothes of that time.

Night, an upstairs cafe turned into a makeshift recording room. The windows are covered with thick hanging blankets, one lamp under a shade. A singer in a shirt with an open collar stands at an old microphone with closed eyes, singing; around him a violinist, a double-bass player and a drummer with brushes; a recording man at a small table with a disc-cutting machine holds a finger up for silence. Warm small pool of light in the dark room.

Do not show: an accordion or concertina, children covering their ears, a dragon, a white ball, a man with a stack of books, a necktie, a woman carrying a bundle on her head, a refugee family by the water, a plaque with characters, a building with wing-shaped arcs, seagulls or any birds, soldiers, weapons, fire, blood. No text, letters, Korean or Chinese characters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### busan-nampo-book-film-scene-boots

```text
Use cover.png as the reference for the trader and for the painting technique.

PROMPT:
Korean-flavoured watercolour with fine ink lines and gouache, grey-blue sea, warm lanterns, ochre market awnings. Busan, Korea, early 1950s, everyday clothes of that time. Hero: a Korean market trader of about thirty-five, lean, kind tired face, short black hair, worn grey-brown overcoat, a knitted scarf.

A market lane of plank stalls and cloth awnings in the early 1950s. The trader behind his counter with tins, kettles and enamel bowls holds a pair of small warm child's boots and gently sets them aside on a shelf under the counter, wrapped halfway in brown paper. Shoppers pass by blurred. Tender quiet moment.

Do not show: an accordion or concertina, children covering their ears, a dragon, a white ball, a man with a stack of books, a necktie, a woman carrying a bundle on her head, a refugee family by the water, a plaque with characters, a building with wing-shaped arcs, seagulls or any birds, soldiers, weapons, fire, blood. No text, letters, Korean or Chinese characters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### bus-1

```text
Use cover.png as the reference for the trader and for the painting technique.

PROMPT:
Night embankment seen straight on, stage-like. On the left the trader stands by his wooden stall with a glowing paper lantern, full length, turned towards the bridge, both hands cupped at his mouth, calling out. Behind, across the whole picture, the old low bascule bridge with plain railings, its two halves lowered, empty. Above the middle of the bridge, large, a crescent moon with a gentle sleeping painterly face in profile, eyes closed. The right third of the embankment is empty and dark. Deep blue night, reflections on the water. Nobody else.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### bus-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The crescent moon has woken up: its eye is open, it smiles and looks down at the trader, glowing brighter. The trader has lowered his hands and looks up at the moon, astonished.
No text, letters, digits, signs or watermarks.
```

### bus-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The bridge has come alive: one half of its roadway is raised up high like a waving arm, and warm golden light pours from beneath and behind it onto the empty right part of the embankment. In that light on the right appear the soft dark silhouettes of a crowd of women coming closer. The trader has taken a step towards the light, a hand on his heart.
No text, letters, digits, signs or watermarks.
```

### bus-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The women have come out of the light and now fill the right half of the embankment: about a dozen cheerful Korean grandmothers aged sixty to eighty in bright hanbok dresses of different colours, laughing, several of them raise a hand high as if answering a roll call, one small grandmother in front in a yellow and pink hanbok steps towards the trader with her arms open. The trader stares at them, happy and lost, mouth open. The moon laughs.
No text, letters, digits, signs or watermarks.
```

### bus-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Everybody claps their hands in rhythm, the grandmothers and the trader stand side by side, he laughs with joy, all of them look at the viewer in a friendly way. The moon winks at the viewer. Warm golden light over the whole embankment.
No text, letters, digits, signs or watermarks.
```

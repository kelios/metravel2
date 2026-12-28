# Картинки для pruzhany-market-clock (27.12.2026)

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Готовы `art/cover.png`, `art/scene-bridge.png`, `art/scene-seal.png`, их замысел не меняется. Финал: живая сцена, `scene.json` рядом с этим файлом. Размер 1536×1024 (3:2), без текста.

Общее: акварель и гуашь с тонкой чернильной линией. Полесский городок у реки, конец XVI века: деревянные дома, соломенные и дранковые крыши, ярмарочные возы. Холодный серо-голубой воздух и тёплый медовый свет. Главный объект слева или по центру, правый верх — спокойное небо.

**Обложка.** Вечер перед ярмаркой, деревянный мост через узкую реку. По тёмной воде к мосту тянется длинный извилистый блеск, похожий на огромную змею в короне. Непонятно, зверь это или отражение. На мосту маленькая фигура королевы в тёмном плаще смотрит вниз. Ребёнка нет: чем кончится встреча, обложка не говорит.

**Сцена 1, предание** (к шагу 5-river-wedding). Прогнувшийся старый мост, лошади упёрлись, люди на берегу застыли. Королева протянула ладонь к реке, вода уходит от берега узкой лентой. Змея видна только изгибом спины под водой. Ни ребёнка в беде, ни жертв.

**Сцена 2, печать** (к шагу 4-oak-queens). Комната с одним окном, 1588 год. Пожилая королева Анна во вдовьем чёрном платье и белом чепце прижимает печать к тёплому воску. Рядом маленький портрет её матери в итальянском платье. Рисунок на печати закрыт её ладонью.

**Финал.** Утро ярмарки на площади. Над возами на светлом полотнище голубая змея в золотой короне, и живой улыбающийся ребёнок выходит из её пасти с раскинутыми руками. Анна смотрит на знамя из толпы и улыбается. Это сцена из грамоты 1589 года, с которой начинается текст финала: четыре ярмарки и дитя, которое тянется наружу. Только здесь можно показать ребёнка со змеёй: картинку видят после разгадки. Белую скульптуру из шага 7 тоже не рисовать, ответ там свободный, но лишняя подсказка ни к чему.

**Не показывать нигде, кроме названного в финале** (это ответы): ребёнка в пасти змеи, руки в стороны на щите; пять белых арок на торце; камень с годом; мостик с парой и гребнями волн; балкон на четырёх колоннах; женщину с девочкой в нише; печь с лицом; башню с круглым окном. Также не показывать каменного идола, кровь, утопающих, современные машины и логотипы.

## Точные промпты

Общий хвост для каждой картинки:

No text, letters, digits, signs, logos or watermarks. Main subject on the left or in the centre, calm open sky in the upper right. Nothing important in the lowest 10%. Safe for a centred 16:9 crop with a slow 1.15x zoom. 1536x1024.

### pruzhany-market-clock-cover

```text
Watercolour and gouache with fine ink lines. Polesia, a small wooden river town, late sixteenth century, dusk before a market day, cold blue-grey air and warm honey light in a few windows. A simple wooden bridge over a narrow dark river on the left and in the centre. Under it a long winding gleam on the water looks like an enormous crowned blue serpent, and it stays unclear whether it is an animal or a reflection. On the bridge stands one small figure of a queen in a dark travelling cloak, seen from behind, looking down. Loaded market carts wait far away. Mystery, no horror.
Do not show: any child, an open serpent mouth, arcades with arches, stone boulders with carving, a balcony on columns, church niches with statues, a stove with a face, a tower with a round window, a stone idol, wave ornaments on the bridge.
```

### pruzhany-market-clock-scene-bridge

```text
Same technique, palette and period as the cover. A sagging old wooden bridge, one plank broken, two horses have stopped in front of it. A queen in a dark travelling cloak and Italian headdress stands on the bank and holds one palm above the river, angry and grieving. The water shrinks away from the bank into a thin ribbon. Only one curve of a blue scaly back shows under the surface. Servants stand still behind her.
Do not show: any child, drowning, blood, a carriage falling, an open serpent mouth, a couple on the bridge, wave ornaments.
```

### pruzhany-market-clock-scene-seal

```text
Same technique and palette. A quiet chamber with one window, year 1588. Queen Anna Jagiellon, a dignified woman of sixty-four, black widow's dress, white cap and veil, presses a seal into warm wax on a parchment. Her palm covers the design completely. Beside her stands a small framed portrait of her mother in an Italian Renaissance dress. Tender, thoughtful mood, soft daylight. The parchment is seen at an angle and carries no readable writing.
Do not show: a serpent, a child, a coat of arms.
```

### pruzhany-market-clock-finale

```text
Same technique and palette, now a bright morning. A lively market square of a small wooden town, carts, black clay jugs, bread, apples. Above the crowd a pale silver cloth banner shows a winding blue serpent with a golden crown; a cheerful child steps out of its mouth up to the waist with both arms spread wide, clearly being set free. In the crowd on the left the old queen in black with a white cap looks up at the banner and smiles.
Do not show: fear, blood, teeth, modern buildings, cars, a round tower window, arcades, stone idols.
```

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-bridge.png → шаг 5-river-wedding
- art/scene-seal.png → шаг 4-oak-queens
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### pruzhany-market-clock-cover

PROMPT:
Watercolour and gouache with fine ink lines. Polesia, a small wooden river town, late sixteenth century, dusk before a market day, cold blue-grey air and warm honey light in a few windows. A simple wooden bridge over a narrow dark river on the left and in the centre. Under it a long winding gleam on the water looks like an enormous crowned blue serpent, and it stays unclear whether it is an animal or a reflection. On the bridge stands one small figure of a queen in a dark travelling cloak, seen from behind, looking down. Loaded market carts wait far away. Mystery, no horror.
Do not show: any child, an open serpent mouth, arcades with arches, stone boulders with carving, a balcony on columns, church niches with statues, a stove with a face, a tower with a round window, a stone idol, wave ornaments on the bridge.

No text, letters, digits, signs, logos or watermarks. Main subject on the left or in the centre, calm open sky in the upper right. Nothing important in the lowest 10%. Safe for a centred 16:9 crop with a slow 1.15x zoom. 1536x1024.

### pruzhany-market-clock-scene-bridge

Use cover.png as the reference for the painting technique and palette.

PROMPT:
Same technique, palette and period as the cover. A sagging old wooden bridge, one plank broken, two horses have stopped in front of it. A queen in a dark travelling cloak and Italian headdress stands on the bank and holds one palm above the river, angry and grieving. The water shrinks away from the bank into a thin ribbon. Only one curve of a blue scaly back shows under the surface. Servants stand still behind her.
Do not show: any child, drowning, blood, a carriage falling, an open serpent mouth, a couple on the bridge, wave ornaments.

No text, letters, digits, signs, logos or watermarks. Main subject on the left or in the centre, calm open sky in the upper right. Nothing important in the lowest 10%. Safe for a centred 16:9 crop with a slow 1.15x zoom. 1536x1024.

### pruzhany-market-clock-scene-seal

Use cover.png as the reference for the painting technique and palette.

PROMPT:
Same technique and palette. A quiet chamber with one window, year 1588. Queen Anna Jagiellon, a dignified woman of sixty-four, black widow's dress, white cap and veil, presses a seal into warm wax on a parchment. Her palm covers the design completely. Beside her stands a small framed portrait of her mother in an Italian Renaissance dress. Tender, thoughtful mood, soft daylight. The parchment is seen at an angle and carries no readable writing.
Do not show: a serpent, a child, a coat of arms.

No text, letters, digits, signs, logos or watermarks. Main subject on the left or in the centre, calm open sky in the upper right. Nothing important in the lowest 10%. Safe for a centred 16:9 crop with a slow 1.15x zoom. 1536x1024.

### pru-1

Use cover.png as the reference for the painting technique and palette.

PROMPT:
Watercolour and gouache with fine ink lines, bright warm morning, late sixteenth century, a small wooden market town in Polesia. Seen straight on, stage-like. In the centre and right, large, a friendly dignified blue serpent with a small golden crown has risen in two thick coils on the wooden boards of the market square, head at the height of a man, expressive kind amber eyes; its mouth is closed and its cheeks are puffed out like a child who holds something back. It looks embarrassed. On the left stands old Queen Anna Jagiellon, about sixty-four, full length, black widow's dress, white cap and veil, a small round wooden seal box in her hands, looking at the serpent with a strict but amused raised eyebrow. In the background, small, three frightened townspeople peep out from behind a market cart with loaves, apples and black clay jugs; low wooden houses, a wide calm sky. No child is visible yet.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.

### pru-2

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The serpent has opened its mouth wide, gently, without teeth, and a cheerful rosy boy of about four with fair curls, in a white linen shirt, has popped out of its mouth up to the waist, both arms spread wide, laughing. He is dry, clean and perfectly happy. The queen has raised one hand to her cheek in delighted surprise. The townspeople behind the cart have opened their mouths in amazement.
No text, letters, digits, signs or watermarks.

### pru-3

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The boy has climbed out completely: he sits astride on the upper coil of the serpent as on a pony, full figure visible, holding on to its golden crown with one hand and waving with the other. The serpent, its mouth closed, squints with pleasure and smiles. The townspeople have come out from behind the cart, relieved, one man takes off his hat. The queen smiles warmly, hands lowered.
No text, letters, digits, signs or watermarks.

### pru-4

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The queen has stepped closer and presses a round wooden seal into a big round pat of red wax on a barrel in front of her. The serpent, with the boy still astride it, has bent its head down and watches curiously from very near. The townspeople in the background now hold up loaves, apples and black jugs and cheer, coloured ribbons hang over the cart. The surface of the wax is completely covered by the seal, no design is visible.
No text, letters, digits, signs or watermarks.

### pru-5

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The barrel and the wax are gone. The serpent has raised its head again in the centre, looks straight at the viewer and winks with a warm smile. The boy sits astride its coil with both arms spread wide towards the viewer, as if for a hug, laughing. The queen stands beside them with one hand on the serpent and looks at the viewer kindly.
No text, letters, digits, signs or watermarks.

# Картинки для tainan-city-layers-clock (текст от 27.12.2026, круг 2 после рецензии)

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Прежний замысел с вымышленным ремонтником часов отменён. Картинки нарисованы 27.12.2026, список и точные промпты в конце файла.

**Общее.** Акварель и гуашь, 3:2, без надписей, букв и иероглифов. Тёплый вечерний свет, влажный южный воздух, кирпич, серая
черепица, баньяны с висячими корнями. Время действия 1940-е: деревянные велосипеды, керосиновые лампы, белые рубашки.
Герой: крепкий мужчина сорока лет, тёмный пиджак, короткие зачёсанные волосы. Реальный человек, поэтому лицо не портретное:
со спины, в профиль или в тени. Без крови, расстрела, оружия крупным планом и флагов.

**Обложка.** Момент общий для обоих рассказов о сожжении: военных в кадре нет, драки тоже. Вечерний переулок старого Тайнаня. В приоткрытой двери невысокого дома спиной к зрителю стоит адвокат, у его ног
в жестяной миске догорает лист бумаги, искры поднимаются к фонарю.

**Сцена 1, к шагу 5-dojo.** Токио, зима: тот же человек за низким столом, стопка книг, лампа, на подоконнике конверт из дома.
За окном снег и чужие крыши.

**Сцена 2, к шагу 7-council.** Ночная улица Тайнаня, март 1947-го: адвокат в накинутом пальто и несколько студентов с фонарями
идут рядом, лавки закрыты, на улице тихо.

**Финал.** Тот же переулок сегодня, утро. К двери дома тянется очередь горожан разных возрастов, каждый несёт небольшой
листок; листки складываются в светлую стену дома. Адвокат уходит по переулку к солнцу, на нём пиджак
из начала истории. Монеты, мост, цепочку и цветок из текста финала не рисовать: они указывают на ответы.

**Чего не показывать нигде** (это ответы):
- фигуру на одной ноге на столбе и её опорную ступню;
- каменную плашку с гранёными фигурами на кирпичном фронтоне и их число;
- лошадь, седло, всадника, стелу у ворот храма;
- треугольный фронтон с рядом решётчатых окошек;
- круглые окна универмага;
- мост или крытый переход между двумя зданиями;
- цветок на фронтоне суда, цветы сливы отдельным знаком.
До финала не показывать очередь дарителей и список имён: это разгадка.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-tokyo.png → шаг 5-dojo
- art/scene-night-watch.png → шаг 7-council
- финал: живая сцена, `finale-pilot/poses/tnn/scene.json`; замысел финала выше заменён живой сценой

## Точные промпты

### tainan-city-layers-clock-cover

```text
PROMPT:
Watercolour and gouache illustration, warm evening light, humid southern air, red brick, grey tiled roofs, banyan trees with hanging roots. Tainan, Taiwan, 1940s. Hero: a sturdy man of forty, a lawyer, dark suit jacket over a white shirt, short dark combed-back hair; his face is not a portrait: seen from behind, in profile or in shadow. Calm and dignified, no blood, no weapons, no soldiers, no flags.

A narrow old alley of low houses at dusk. In the half-open wooden door of a modest house stands the lawyer, three-quarter view from behind, light of a lamp from inside outlines him. On the stone doorstep at his feet a sheet of paper burns down in a round tin basin, orange sparks rise in a curl towards a paper lantern above the door. A bicycle leans on the brick wall on the left. Quiet tension, deep blue sky, calm area in the upper right.

Do not show: a figure on a pole, a stone plaque with faceted shapes, horses, saddles, a stone stele, a gable with a row of latticed windows, round windows, a bridge or covered passage between buildings, a flower ornament or plum blossoms, a queue of people, a list of names. No text, letters, Chinese characters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### tainan-city-layers-clock-scene-tokyo

```text
Use .codex-temp/quests-plan/tainan-city-layers-clock/art/cover.png as the reference for the hero (same hair, same clothes) and for the painting technique.

PROMPT:
Watercolour and gouache illustration, warm evening light, humid southern air, red brick, grey tiled roofs, banyan trees with hanging roots. Tainan, Taiwan, 1940s. Hero: a sturdy man of forty, a lawyer, dark suit jacket over a white shirt, short dark combed-back hair; his face is not a portrait: seen from behind, in profile or in shadow. Calm and dignified, no blood, no weapons, no soldiers, no flags.

Tokyo, winter night, early 1940s: the same man in a plain dark kimono-style house coat over his shirt sits at a low table under a lamp, bent over thick law books, a stack of books beside him, an opened envelope from home lies on the window sill. Outside the window soft snow falls on unfamiliar roofs. Lonely but stubborn mood. Blank pages and covers.

Do not show: a figure on a pole, a stone plaque with faceted shapes, horses, saddles, a stone stele, a gable with a row of latticed windows, round windows, a bridge or covered passage between buildings, a flower ornament or plum blossoms, a queue of people, a list of names. No text, letters, Chinese characters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### tainan-city-layers-clock-scene-night-watch

```text
Use .codex-temp/quests-plan/tainan-city-layers-clock/art/cover.png as the reference for the hero (same hair, same clothes) and for the painting technique.

PROMPT:
Watercolour and gouache illustration, warm evening light, humid southern air, red brick, grey tiled roofs, banyan trees with hanging roots. Tainan, Taiwan, 1940s. Hero: a sturdy man of forty, a lawyer, dark suit jacket over a white shirt, short dark combed-back hair; his face is not a portrait: seen from behind, in profile or in shadow. Calm and dignified, no blood, no weapons, no soldiers, no flags.

Tainan at night, early March 1947: the lawyer with a coat thrown over his shoulders walks down a quiet street together with four young students in school caps and white shirts who carry paper lanterns. Shops are shuttered, warm pools of lantern light on the pavement, a cat on a roof. Mood of care and calm, they keep the street safe.

Do not show: a figure on a pole, a stone plaque with faceted shapes, horses, saddles, a stone stele, a gable with a row of latticed windows, round windows, a bridge or covered passage between buildings, a flower ornament or plum blossoms, a queue of people, a list of names. No text, letters, Chinese characters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### tnn-1

```text
Use .codex-temp/quests-plan/tainan-city-layers-clock/art/cover.png as the reference for the hero (same hair, same clothes) and for the painting technique.

PROMPT:
The same narrow old alley at night, seen straight on. In the centre the open wooden door of the low brick house with a paper lantern above it. Right of centre, on the doorstep, the lawyer sits on a low stool in his dark jacket, turned three-quarters to us, calm non-portrait face in soft light, in front of him a round tin basin on the ground where one sheet of paper burns with a small bright flame. Left of centre stands a slim student of seventeen in a white shirt and dark school cap, holding a round paper lantern, looking worriedly at the fire. Deep blue night, warm lantern light. No soldiers, no weapons, no flags.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### tnn-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The sheet of paper has turned to ash, the flame is almost gone, and a curl of bright golden sparks rises from the basin up between the two men. The lawyer has turned his face to the student, a small sly smile, one finger raised to his lips. The student, surprised, opens his mouth.
No text, letters, digits, signs or watermarks.
```

### tnn-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The golden sparks have flown up and turned into many warm glowing fireflies that fill the whole alley above the roofs. The sky behind the roofs turns from night blue to the first pink of dawn. Both the lawyer and the student look up at the lights in wonder, the lawyer lowers his hand to his knee.
No text, letters, digits, signs or watermarks.
```

### tnn-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
It is now a bright early morning, soft golden sun in the alley, no fireflies. The student is gone. From the left side five cheerful present-day townspeople have come up to the door: in front a small smiling grandmother in a flowered blouse, behind her a young woman, a man with a little girl by the hand, a teenager. Each of them holds out one small softly glowing blank sheet of paper. The lawyer has risen from the stool and stands by the door, deeply moved, one hand on his chest.
No text, letters, digits, signs or watermarks.
```

### tnn-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
All the glowing sheets have flown together and now cover the brick wall around the door like shining golden tiles, the house glows. The lawyer has turned to the viewer, warm smile, and with an open hand invites the viewer into the wide open door. The townspeople look at the viewer too and smile, their hands are empty.
No text, letters, digits, signs or watermarks.
```

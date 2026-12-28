# Картинки для trier-gateway-of-three-ages (текст от 26.12.2026, после рецензии 1)

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Картинки нарисованы 26.12.2026

Общее: тёплая акварель с тонким пером, 3:2, 1536x1024, без надписей, букв и цифр. Тёмный песчаник, красный кирпич, вечерний свет.
Главный объект слева или по центру, справа вверху спокойное небо, сверху 15% запаса под кадрирование.

**Обложка.** XI век, сумерки. Огромные чёрные римские ворота, вид снаружи, с севера. Две круглые башни одинаковой высоты, в каждой четыре яруса: глухой нижний и три ряда окон над ним. Между башнями два проезда и над ними два ряда окон, по шесть в ряду; середина на ярус ниже башен. Верх башен не выше 15% кадра от верхнего края, справа вверху чистое небо. У подножия тесная толчея: телеги, волы, торговцы с фонарями.
В левой башне, во втором ряду окон над нижним ярусом, горит маленький огонёк, под окном подвешена корзина с хлебом (она есть в житии). Человека в окне нет, только тёплый свет.

**Сцена 1, к шагу 1-simeon.** Дождь, мокрая площадь, вода по щиколотку. Горожане в плащах сердито машут руками в сторону левой башни (вид снаружи), камень летит к окошку.
Лица скорее растерянные, чем злые. Никто не ранен.

**Сцена 2, к шагу 2-marx.** Начало XIX века, солнечное утро. Рабочие на лесах разбирают средневековую пристройку на римских воротах,
из-под неё показываются старые арки. Внизу, спиной к зрителю, стоит маленький мальчик и смотрит вверх. В руках у него ничего нет.

**Финал.** Ранняя ночь, пустая мостовая после дождя, ворота целиком, в башне то же светлое окошко. На земле у проезда спит кошка.

**Чего не показывать нигде** (это ответы): головной убор Симеона и рельеф с лежащей фигурой; памятник Марксу и вещь в его руке;
фасад Дома Трёх королей и проём высоко в стене; навершие рыночного креста и зверя в круге; надпись на Красном доме;
башенные часы собора; Петра с рыбацкой снастью; каменную ступню у терм.
Портал дворца больше не ответ, но крупно его лучше не рисовать: на нём надпись.
Скобы и дыры от них крупным планом тоже не рисовать: на первом шаге про них спрашивают.

## Готовые файлы (26.12.2026)

- cover.png → обложка
- art/scene-storm.png → шаг 1-simeon
- art/scene-boy.png → шаг 2-marx (левая башня на ярус ниже правой, вид снаружи)
- финал: живая сцена, `scene.json` рядом с этим файлом; огонёк в левой башне, если вид снаружи

## Точные промпты

Фактические задания генерации, служебные строки о сохранении файла убраны. Правки вторым проходом идут отдельными пунктами.

### cov-trier

```text
PROMPT:
Painterly historical storybook illustration, 11th century, dusk. The huge blackened Roman city gate Porta Nigra in Trier, seen frontally from outside the city, from a distance. Two rounded towers of EQUAL height, each with exactly FOUR storeys: a plain ground storey and three rows of arched windows above it. Between them a lower middle section with exactly THREE storeys: two gateways at ground level and two rows of six arched windows above. The tower tops stay below the upper 15% of the frame, with calm empty sky above and in the upper right corner. At its foot a tight, slightly comic traffic jam: ox carts, traders with lanterns, sacks, a stubborn ox. In the LEFT tower, in the middle row of windows, one small window glows warm, and below it a wicker basket with a loaf of bread hangs on a rope. No person in the window, only warm light. All other windows are dark. Cold blue evening, warm lantern light.
Do not show: a hat or cap in the window, reliefs or lying figures, statues, market cross, house facades with a door high in the wall, clocks, fishing nets, a stone foot, close-ups of holes or iron clamps in the stone, scaffolding.
No text, letters, digits, signs, logos or watermarks anywhere. Nothing important in the lowest 10%; everything important inside the central 16:9 crop.
```

### t5-tri-flood

```text
Use .codex-temp/quests-plan/trier-gateway-of-three-ages/cover.png as the reference for the painting technique, light and for recurring characters.

PROMPT:
The 11th century, heavy rain, ankle-deep water in front of the huge blackened Roman gate Porta Nigra in Trier, seen from outside the city: two rounded towers of EQUAL height, each with exactly FOUR storeys, a plain ground storey and three rows of arched windows, between them a lower middle section with two gateways. Townspeople in wet cloaks shake their arms angrily towards the LEFT tower, where one small window glows warm; one small stone is flying towards it. The faces are more confused than evil. Nobody is hurt.
Do not show: a person in the window, a hat or cap in the window, reliefs or lying figures, statues, a market cross, clocks, fishing nets, a stone foot, scaffolding.
No text, letters, digits, signs, logos or watermarks anywhere. Nothing important in the lowest 10%; everything important inside the central 16:9 crop.
```

### t5-tri-marx

```text
Use .codex-temp/quests-plan/trier-gateway-of-three-ages/cover.png as the reference for the painting technique, light and for recurring characters.

PROMPT:
Sunny morning at the beginning of the 19th century in Trier. Workers on simple wooden scaffolding take down a medieval church building that was built into the ancient Roman gate; old blackened Roman arches appear from under the lighter masonry, dust in the sun, carts with stones. In the foreground a little boy of about six with dark curly hair stands with his back to the viewer and looks up, his hands are empty.
Do not show: any monument or statue, books or papers in the hands of the boy, a cap, reliefs with lying figures, a market cross, clocks, fishing nets, a stone foot.
No text, letters, digits, signs, logos or watermarks anywhere. Nothing important in the lowest 10%; everything important inside the central 16:9 crop.
```

### t5-tri-boy2

```text
PROMPT:
Keep the whole picture exactly as it is: the same painting technique, light, boy, workers, carts, scaffolding, half-demolished light church building and the right tower. Change ONLY the LEFT dark Roman tower: its top storey is missing, it was taken down centuries ago. The left tower now has only a plain ground storey and TWO rows of arched windows and ends with a flat, slightly uneven stone edge at the height of the roofline of the dark middle section, clearly one full storey lower than the right tower. Where the removed storey was there is blue sky and a little of the tree tops. The right tower stays full height with a ground storey and three rows of windows.
No text, letters, digits, signs, logos or watermarks anywhere.
```

### tri-1

```text
Use .codex-temp/quests-plan/trier-gateway-of-three-ages/cover.png as the reference for the characters (same faces, hair, clothes) and for the painting technique.

PROMPT:
Deep night after rain, closer view of the right rounded tower of the blackened Roman gate Porta Nigra. In the centre of the picture one large arched window opening, big enough to show a person from the waist up, with an old wooden shutter closed on it and warm candlelight in the cracks. Beneath the window a wicker basket with loaves of bread hangs on a rope from the sill. At the foot of the wall in the lower centre-left on the wet cobbles a grey tabby cat sits and looks up at the basket, tail around its paws. Cold blue moonlight on black stone, one lantern on the right. No people visible yet.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### tri-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The wooden shutter is now wide open. In the window, lit by warm candlelight, an old hermit leans out from the waist up: long grey beard, coarse brown wool robe, a plain brown knitted wool cap, one hand on the sill, bushy eyebrows drawn together, a grumbling but good-natured face, mouth slightly open, looking down at the viewer. The cat looks up at him.
No text, letters, digits, signs or watermarks.
```

### tri-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The hermit has recognised the viewer: his eyebrows are up, his eyes are kind, he smiles warmly through the beard. The cat is unchanged.
No text, letters, digits, signs or watermarks.
```

### tri-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The hermit smiles and leans a little further out, his right arm stretched down towards the viewer holding out a round loaf of bread, his left hand on the sill. The basket below is unchanged. The cat has raised one front paw towards the bread.
No text, letters, digits, signs or watermarks.
```

### tri-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The hermit smiles warmly and waves goodbye to the viewer with his raised right hand, his left index finger held to his lips in a gentle hush. The cat has turned its face to the viewer.
No text, letters, digits, signs or watermarks.
```

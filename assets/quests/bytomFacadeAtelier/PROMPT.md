# Картинки для bytom-facade-atelier (текст от 26.12.2026)

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Обложка нарисована и принята 26.12.2026, сцены и финал рисовать в её стиле.

Общее: акварель и гуашь, 3:2, без надписей, букв, вывесок и номеров домов. Красный кирпич, светлая лепнина, тёплый свет, влажный камень мостовой.
Лица героев не портретные: фотографий Капстов в источниках нет, показывать со спины или в профиль.

**Обложка.** Раннее утро около 1905 года, улица с высокими кирпичными домами. Скульптор в рабочем фартуке стоит на лесах и поправляет
каменную сову на фасаде. Внизу идёт прохожий и смотрит вверх. Лампа и ведро с гипсом на досках.

**Сцена 1, к шагу 5-jagiellonska.** Кузница слесаря: горн, искры, на верстаке завиток решётки без самого балкона. Сколько балконов на доме, показывать нельзя.

**Сцена 2, к шагу 10-atelier.** Мастерская во дворе: полки с гипсовыми листьями, цветами и масками, на столе форма для отливки, старший мастер
показывает младшему резец. Окно с кирпичной стеной напротив. На полках и столе только листья, цветы и женские или звериные маски:
мужских голов и бюстов не показывать, это ответ шага 9.

**Финал.** Вечер на рыночной площади, спящий бронзовый лев в стороне, передние лапы закрыты постаментом или тенью. На фасадах зажигаются окна,
каменные маски будто переглядываются.

**Чего не показывать нигде** (это ответы):

- лапу льва, свисающую через край плиты;
- драконов, змеев и ящеров на балконе;
- парусник и любой корабль на медальоне;
- дом с шестью коваными балконами или счёт балконов;
- шапку с крыльями и юношей в таких шапках;
- женщину с рукой на мужской голове или бюсте, а также мужские головы и бюсты на полках мастерской.

Атланта, если понадобится, рисовать без букв на камне.

## Готовые файлы (26.12.2026)

- cover.png → обложка
- art/scene-forge.png → шаг 5-jagiellonska
- art/scene-atelier.png → шаг 10-atelier
- финал: живая сцена, `scene.json` рядом с этим файлом

## Точные промпты

Фактические задания генерации, служебные строки о сохранении файла убраны. Правки вторым проходом идут отдельными пунктами.

### cov-bytom

```text
PROMPT:
Painterly storybook illustration, early morning around 1905, a street of tall brick and stucco art nouveau tenement houses in the Upper Silesian city of Bytom. A sculptor in a dusty work apron stands on a simple wooden scaffold and adjusts a stone owl on a facade, a lamp and a bucket of plaster beside him on the boards. Far below a passer-by with a bicycle has stopped and looks up. The only ornament on the walls is leaves, flowers and one calm female mask. Soft pink dawn light, a touch of coal smoke.
Do not show: lions or lion paws, dragons, snakes or lizards, ships or sailing boats, medallions, rows of wrought-iron balconies, winged hats, male heads or busts carved in stone, a woman figure with a man's head, atlas figures.
No text, letters, digits, signs, logos or watermarks anywhere. Nothing important in the lowest 10%; everything important inside the central 16:9 crop.
```

### t5-byt-forge

```text
Use .codex-temp/quests-plan/bytom-facade-atelier/cover.png as the reference for the painting technique, light and for recurring characters.

PROMPT:
A locksmith workshop in the Upper Silesian city of Bytom around 1905, evening. A glowing forge, sparks, an anvil. A sturdy locksmith in a leather apron, seen in profile, bends a hot iron bar into a curl of an art nouveau grille; one finished iron scroll with a leaf lies on the workbench. Tongs and hammers on the wall.
Do not show: any balcony or a house facade, lions or paws, dragons, snakes or lizards, ships, winged hats, male heads or busts.
No text, letters, digits, signs, logos or watermarks anywhere. Nothing important in the lowest 10%; everything important inside the central 16:9 crop.
```

### t5-byt-atelier

```text
Use .codex-temp/quests-plan/bytom-facade-atelier/cover.png as the reference for the painting technique, light and for recurring characters.

PROMPT:
A plaster and stone sculpture workshop in a courtyard in Bytom around 1905, soft morning light. Shelves with plaster leaves, flowers, an owl and calm female masks, a casting mould on the table, white dust in the light. An older master, seen from behind in three-quarter view, shows a chisel to a younger one who stands in profile. Through the window a brick wall opposite.
Do not show: male heads or busts, a woman figure with a male head, lions or paws, dragons, ships, winged hats, balconies.
No text, letters, digits, signs, logos or watermarks anywhere. Nothing important in the lowest 10%; everything important inside the central 16:9 crop.
```

### byt-1

```text
Use .codex-temp/quests-plan/bytom-facade-atelier/cover.png as the reference for the place, for the character if the prompt mentions one, and for the painting technique.

PROMPT:
Dusk in Bytom, a close view of a red brick and stucco art nouveau facade. On the left on a carved bracket sits a big stone owl, motionless, eyes closed, dusty. In the middle a large stone female mask with leaves and flowers in her hair, eyes closed. On the right two more smaller stone faces in the ornament, a laughing one and a moustached one, eyes closed. Below in the lower right corner on the street level a bronze lion lies asleep on a low plinth, head on paws, clearly visible. Lit windows, violet sky. No people.
This is the first frame of an animated storybook scene with a locked camera: a clear stage-like composition, figures large and well separated, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### byt-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The stone owl has opened its big round eyes, ruffled its stone feathers and shakes off a little dust, looking at the viewer proudly. The other stone faces are still asleep.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

### byt-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The big stone female mask has opened her eyes and looks sideways at the owl, offended, mouth open. The two smaller stone faces have opened their eyes too and grin. The owl looks at the mask. The lion still sleeps, one ear raised.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

### byt-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The owl and all the stone faces look at the viewer, bow their heads slightly and smile. The lion still sleeps with a slight smile.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

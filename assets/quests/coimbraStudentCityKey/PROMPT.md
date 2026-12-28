# Картинки для coimbra-student-city-key (текст от 26.12.2026)

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Прежнее задание с безымянным студентом и чистым листом отменено. Картинки и живой финал нарисованы и опубликованы 27.12.2026.

Общее: акварель и гуашь, 3:2, без надписей и букв. Свет тёплый, камень известняковый, крыши терракотовые, мостовая мокрая.
Герой — студент 1880-х: худой, тёмные кудри, чёрный студенческий плащ. Лицо не портретное, со спины или в профиль.

**Обложка.** Вечер, крутая улочка верхнего города, студент в плаще поднимается к старой каменной башне, в её окне горит свет.
Башня обобщённая, без доски и табличек на стене.

**Сцена в середине.** Комната в башне ночью: стол с закрытыми учебниками, свеча, исписанный лист (строки неразборчивы),
в узком окне огни нижнего города. К шагу 4-memory.

**Финал.** Утро, тот же студент уходит по спуску к реке Мондегу, за ним остаётся башня с горящим окном, внизу туман над водой.

**Чего не показывать нигде** (это ответы): круглое окно церкви; гитару и бронзовую женщину во дворике; девушку с кувшином;
доску на башне и имена; портрет на плитке; фасад Нового собора со статуями; каменную фигуру в короне.
Другого человека рядом с башней тоже не рисовать: друг Нобре назван в ответе.

## Точные промпты

Фактические задания генерации, служебные строки о сохранении файла убраны. Правки вторым проходом идут отдельными пунктами.

### coimbra-student-city-key-cover

```text
PROMPT:
Watercolour and gouache illustration, warm light, pale limestone walls, terracotta roofs, wet cobbles, Coimbra, Portugal, late 1880s. Hero: one thin young student with dark curly hair, in a long black student cape over a black suit, seen from behind or in profile, no recognisable portrait face.

Evening after rain. A steep narrow lane of the upper town with stone steps. The student climbs it toward an old square stone tower of plain masonry with simple small rectangular windows; warm light burns in one upper window. Below and behind, terracotta roofs fall away. Main subject left or centre, calm sky in the upper right, tower top at least 15% below the top edge.

Do not show: a round church window, any guitar or lute, bronze or stone statues, a girl with a jug, plaques or tablets on walls, portraits on tiles, a church facade with statues, crowns. No second person anywhere. No text, letters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### coimbra-student-city-key-scene-tower-room

```text
PROMPT:
Watercolour and gouache illustration, warm light, pale limestone walls, terracotta roofs, wet cobbles, Coimbra, Portugal, late 1880s. Hero: one thin young student with dark curly hair, in a long black student cape over a black suit, seen from behind or in profile, no recognisable portrait face.

Night, a small round-less plain square room inside the tower. The student sits at a wooden table seen from behind at three quarters, writing on a sheet; the lines are only illegible soft strokes. Closed textbooks are pushed aside, one candle burns. Through a narrow rectangular window: scattered warm lights of the lower town and a dark river.

Use .codex-temp/quests-plan/coimbra-student-city-key/art/cover.png as the style and character reference: same student, same cape, same tower, same painting technique.

Do not show: a round church window, any guitar or lute, bronze or stone statues, a girl with a jug, plaques or tablets on walls, portraits on tiles, a church facade with statues, crowns. No second person anywhere. No text, letters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### coi-1

```text
Use .codex-temp/quests-plan/coimbra-student-city-key/art/cover.png as the reference for the place, for the character if the prompt mentions one, and for the painting technique.

PROMPT:
Evening in the old town of Coimbra, steep stone stairs. On the right the old square stone tower of Anto with dark windows. On the left on the steps sits a young student poet of about twenty with dark hair and a thin moustache in a black academic cape over a black suit, face turned to the viewer in three-quarter view, chin in his hand, sad, a crumpled exam sheet without writing in the other hand. The middle of the stairs is empty. Violet and pink sky.
This is the first frame of an animated storybook scene with a locked camera: a clear stage-like composition, figures large and well separated, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### coi-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
On the middle of the stairs a living bronze guitar has come up: a dark bronze Portuguese guitar about as tall as a child with a graceful female silhouette, small bronze arms and a friendly face hinted in the metal. It looks at the student and touches its strings. The student has raised his head and looks at it in surprise.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

### coi-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The windows of the old tower are lit warm and four students in black capes lean out of them, singing with raised arms. The student poet has jumped to his feet, arms open, laughing. The exam sheet lies on the step. The bronze guitar plays with closed eyes.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

### coi-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The student poet stands next to the bronze guitar with one hand on its shoulder, looks at the viewer and beckons with his other hand, smiling. The guitar looks at the viewer. The students in the windows wave.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

# Промпты: kathmandu-bahal-craft-lanes

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее для всех: 1536x1024, тёплая книжная иллюстрация, гуашь и тонкий контур, цвета кирпича, тёмного дерева, охры и вечерней синевы. Главное держать в центральной зоне 16:9. Без текста, логотипов, флагов и водяных знаков.

Не рисовать, это подсказки или запрет: Кумари и девочек в церемониальном наряде; храмовые балконы с фигурами зверей; многоярусные крыши, которые можно сосчитать; ряд солдат, ружья и военные трубы; фасад с рядом фигурок; монеты; бревно; глаза на ступе; молитвенные барабаны; людей на молитве.

## Обложка (cover)

Editorial storybook illustration, 1536x1024. Early morning in an old Kathmandu brick lane with carved dark wooden windows. A lean young man in a simple traditional Nepali tunic and cap, seen from behind, walks toward a low archway. He carries an empty cloth bundle over his shoulder. A few pigeons rise from the pavement ahead of him, and one small golden grain glints on the stones. Warm light at the end of the lane, long soft shadows, a feeling of a tale beginning. No temple, no stupa, no carved animals, no other figures, no lettering.

## Сцена 1: рис и птицы

Storybook illustration, 1536x1024. A sunny forest clearing in the Himalayan foothills. The same young man sleeps under a tree with his cap over his face. Beside him rice is spread on a cloth to dry. A flock of grey pigeons pecks at it, and among the last white grains lie small shapeless nuggets of gold. Dappled light, distant blue hills, quiet humour. The gold must look like rough nuggets, never like round discs. No nails, no log, no buildings, no lettering.

## Сцена 2: великан несёт ношу

Storybook illustration, 1536x1024. Dusk on a hill path above an old brick town. A huge, shaggy, good-natured giant with big ears and a wide mouth carries an enormous tied sack on his back. The small young man walks ahead with an oil lamp and looks back at him, half grateful, half worried. Below are plain rooftops and a few warm windows. Slightly funny, not frightening. No children, no weapons, no religious buildings, no lettering.

## Финал

Storybook illustration, 1536x1024, wide calm composition different from the cover. Evening under a full moon on a large open field at the edge of an old town. The giant sits cross-legged on the grass in front of a big clay pot of steaming rice and many small bowls. On the near side townspeople of different ages, seen from behind and in everyday clothes, set down the last dishes with small lamps. Peaceful, generous mood, deep blue sky, golden lamplight. No temple, no idol, no girl in ceremonial dress, no lettering.

## Точные промпты

### cover.png

```text
Generate ONE image with the image_gen tool, landscape 1536x1024 (3:2), from the prompt below, and save the resulting PNG exactly at .codex-temp/quests-plan/kathmandu-bahal-craft-lanes/art/cover.png (create the folder, overwrite if present). Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

PROMPT:
Editorial storybook illustration, 1536x1024. Early morning in an old Kathmandu brick lane with carved dark wooden windows. A lean young man in a simple traditional Nepali tunic and cap, seen from behind, walks toward a low archway. He carries an empty cloth bundle over his shoulder. A few pigeons rise from the pavement ahead of him, and one small golden grain glints on the stones. Warm light at the end of the lane, long soft shadows, a feeling of a tale beginning. No temple, no stupa, no carved animals, no other figures, no lettering.

Style for the whole series: warm storybook gouache with a thin ink contour, brick red, dark wood, ochre and evening blue. Do not show: a living goddess or a girl in ceremonial dress; temple balconies with animal figures; multi-tiered roofs that can be counted; a row of soldiers, rifles or military horns; a facade with a row of small figures; coins or any round gold discs; a log; painted eyes on a stupa; prayer wheels; people at prayer. No text, letters, digits, flags, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### scene-birds-gold.png

```text
Generate ONE image with the image_gen tool, landscape 1536x1024 (3:2), from the prompt below, and save the resulting PNG exactly at .codex-temp/quests-plan/kathmandu-bahal-craft-lanes/art/scene-birds-gold.png (create the folder, overwrite if present). Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

PROMPT:
Storybook illustration, 1536x1024. A sunny forest clearing in the Himalayan foothills. The same young man sleeps under a tree with his cap over his face. Beside him rice is spread on a cloth to dry. A flock of grey pigeons pecks at it, and among the last white grains lie small shapeless nuggets of gold. Dappled light, distant blue hills, quiet humour. The gold must look like rough nuggets, never like round discs. No nails, no log, no buildings, no lettering.

Use .codex-temp/quests-plan/kathmandu-bahal-craft-lanes/art/cover.png as the style and character reference: same young man, same clothes, same painting technique.

Style for the whole series: warm storybook gouache with a thin ink contour, brick red, dark wood, ochre and evening blue. Do not show: a living goddess or a girl in ceremonial dress; temple balconies with animal figures; multi-tiered roofs that can be counted; a row of soldiers, rifles or military horns; a facade with a row of small figures; coins or any round gold discs; a log; painted eyes on a stupa; prayer wheels; people at prayer. No text, letters, digits, flags, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### scene-giant.png, первая версия

```text
Generate ONE image with the image_gen tool, landscape 1536x1024 (3:2), from the prompt below, and save the resulting PNG exactly at .codex-temp/quests-plan/kathmandu-bahal-craft-lanes/art/scene-giant.png (create the folder, overwrite if present). Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

PROMPT:
Storybook illustration, 1536x1024. Dusk on a hill path above an old brick town. A huge, shaggy, good-natured giant with big ears and a wide mouth carries an enormous tied sack on his back. The small young man walks ahead with an oil lamp and looks back at him, half grateful, half worried. Below are plain rooftops and a few warm windows. Slightly funny, not frightening. No children, no weapons, no religious buildings, no lettering.

Use .codex-temp/quests-plan/kathmandu-bahal-craft-lanes/art/cover.png as the style and character reference: same young man, same clothes, same painting technique.

Style for the whole series: warm storybook gouache with a thin ink contour, brick red, dark wood, ochre and evening blue. Do not show: a living goddess or a girl in ceremonial dress; temple balconies with animal figures; multi-tiered roofs that can be counted; a row of soldiers, rifles or military horns; a facade with a row of small figures; coins or any round gold discs; a log; painted eyes on a stupa; prayer wheels; people at prayer. No text, letters, digits, flags, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### scene-giant.png, правка

```text
Edit ONE image with the image_gen tool (landscape 1536x1024) using .codex-temp/quests-plan/kathmandu-bahal-craft-lanes/art/scene-giant-v1-lamp.png as the input, and save the resulting PNG exactly at .codex-temp/quests-plan/kathmandu-bahal-craft-lanes/art/scene-giant.png. Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

PROMPT:
Keep the whole picture exactly as it is: the giant, the sack, the young man, his pose and face, the path, the houses, the sky, the ink contour and gouache technique. Replace only the glass oil lamp in the young man's hand with a small open clay oil lamp, a shallow bowl with one flame, giving the same warm light. No text, letters, digits or logos.
```

### Финал, поза 1

```text
Generate ONE image with the image_gen tool, landscape 1536x1024 (3:2), from the prompt below, and save the resulting PNG exactly at .codex-temp/finale-pilot/kat/1.png (create the folder, overwrite if present). Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

Use .codex-temp/quests-plan/kathmandu-bahal-craft-lanes/art/scene-giant.png as the reference for the characters (same faces, hair, clothes) and for the painting technique.

PROMPT:
Night of the full moon on a wide open grassy field at the edge of an old brick Nepali town with warm windows. On the right the huge shaggy good-natured giant sits cross-legged on the grass facing the viewer, asleep, eyes closed, mouth closed, hands resting on his knees, no sack. On the left the young man in the patterned cap stands facing him in three-quarter view, much smaller, holding with both hands a very large round brass platter heaped with steaming white rice, looking up at the giant a little nervously. Clay oil lamps glow in the grass. Deep blue sky with a big round moon on the upper left. Nobody kneels or bows.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### Финал, поза 1, правка

```text
Edit ONE image with the image_gen tool using .codex-temp/finale-pilot/kat/1.png as the input image, landscape 1536x1024, and save the resulting PNG exactly at .codex-temp/finale-pilot/kat/1b.png (overwrite if present). Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Behind the young man on the far left and in the darker background between him and the giant add four townspeople, clearly smaller because they stand further away: two women and two men in plain traditional clothes, standing calmly, carrying bowls of food and small clay oil lamps. Give the young man a calm respectful expression with a small smile and no sweat drop. The giant stays asleep.
No text, letters, digits, signs or watermarks.
```

### Финал, поза 2

```text
Edit ONE image with the image_gen tool using .codex-temp/finale-pilot/kat/1b.png as the input image, landscape 1536x1024, and save the resulting PNG exactly at .codex-temp/finale-pilot/kat/2.png (overwrite if present). Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The giant has just woken: one eye is open and looks sideways at the platter of rice, the other still closed, one eyebrow raised, nostrils wide as he sniffs, the corner of his mouth starting to smile.
No text, letters, digits, signs or watermarks.
```

### Финал, поза 3

```text
Edit ONE image with the image_gen tool using .codex-temp/finale-pilot/kat/1b.png as the input image, landscape 1536x1024, and save the resulting PNG exactly at .codex-temp/finale-pilot/kat/3.png (overwrite if present). Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The giant is fully awake with both eyes open and holds the big round platter of rice himself in both hands in front of his chest, looking at it with delight, mouth open in a happy laugh. The young man's hands are now empty, lowered and relaxed, he smiles up at the giant. The four townspeople smile.
No text, letters, digits, signs or watermarks.
```

### Финал, поза 4

```text
Edit ONE image with the image_gen tool using .codex-temp/finale-pilot/kat/1b.png as the input image, landscape 1536x1024, and save the resulting PNG exactly at .codex-temp/finale-pilot/kat/4.png (overwrite if present). Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The giant is fully awake, the big round platter of rice now stands on the grass in front of his crossed legs. He looks straight at the viewer with a warm broad smile, mouth open as if speaking, and with his raised right hand, palm up, invites the viewer to sit down and join. The young man's hands are empty, he has turned his face to the viewer and smiles too.
No text, letters, digits, signs or watermarks.
```

### Финал, поза 5

```text
Edit ONE image with the image_gen tool using .codex-temp/finale-pilot/kat/4.png as the input image, landscape 1536x1024, and save the resulting PNG exactly at .codex-temp/finale-pilot/kat/5.png (overwrite if present). Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The giant smiles with his mouth closed and lays his right hand on his chest in thanks. The young man waves to the viewer with his raised right hand, mouth open as he says something with a sly friendly smile. The platter stays on the grass.
No text, letters, digits, signs or watermarks.
```

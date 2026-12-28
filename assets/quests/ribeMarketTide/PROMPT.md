# Картинки для ribe-market-tide

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Обложка `cover.png` нарисована и принята 26.12.2026. Сцены и финал рисовать в её стиле, Марен та же.

Общее: плотная живописная иллюстрация, как на готовой обложке, 3:2, без надписей, букв и цифр. Кирпично-красный, охра, серо-зелёные марши, низкое северное небо. Настроение тревожное, но тёплое. Пытки, костра и казни нет ни на одной картинке.

**Обложка.** Раннее утро в Рибе XVII века, узкая булыжная улица с фахверковыми домами. Марен, горожанка лет сорока, стоит на пороге своего трактира, прямая и упрямая, руки в боки. За ставнями напротив видны силуэты соседок. Вдали над крышами башня собора.

**Сцена 1, к шагу 1-column.** Трактир Марен вечером, свечи. Марен указывает на дверь худому портному с пустой кружкой, гости за столом обернулись. Сцена чуть смешная.

**Сцена 2, к шагу 6-king.** Портной в стоптанных башмаках стоит в большом зале перед королём, мнёт шапку. Король наклонился к нему и слушает. Лиц придворных почти не видно. На троне, гербе и коврах нет льва и слона.

**Финал.** XVIII век, комната при церкви: невысокий полный священник у окна читает толстую стопку старых бумаг, рядом бокал вина, из-за двери выглядывают дети. За окном светлый город.

**Чего не показывать нигде** (это ответы): надпись на постаменте Дагмар; столб с кольцами и любые годы; синюю уличную табличку; балку над воротами с надписью и датой; дверную голову с кольцом и вообще льва; белую доску на кирпичной стене; камень Бординга, газету и печатный лист с заголовком; портал Св. Екатерины с вензелем, короной и слоном.

## Готовые файлы (26.12.2026)

- cover.png → обложка
- art/scene-tavern.png → шаг 1-column
- art/scene-king.png → шаг 6-king
- финал: живая сцена, `scene.json` рядом с этим файлом

## Точные промпты

Фактические задания генерации, служебные строки о сохранении файла убраны. Правки вторым проходом идут отдельными пунктами.

### cov-ribe

```text
PROMPT:
Painterly storybook illustration, early morning in the Danish town of Ribe in the 1630s, a narrow cobbled street of low half-timbered houses with red tiles. Maren, a townswoman of about forty in a plain dark wool dress, white apron and linen cap, stands on the doorstep of her own tavern, straight-backed and stubborn, hands on her hips, looking at the viewer. Behind the shutters across the street the silhouettes of whispering neighbours. Far above the roofs the square brick tower of the cathedral in cold sea mist, warm light from her open door.
Do not show: monuments or pedestals, posts or columns with rings, street name plates, carved inscriptions or dates on beams, door knockers, lions, elephants, crowns, monograms, white wall plaques, large boulders, newspapers or printed sheets, fire, stakes, torture or chains.
No text, letters, digits, signs, logos or watermarks anywhere. Nothing important in the lowest 10%; everything important inside the central 16:9 crop.
```

### t5-rib-tavern

```text
Use .codex-temp/quests-plan/ribe-market-tide/cover.png as the reference for the painting technique, light and for recurring characters.

PROMPT:
Evening in a small tavern in Ribe in the 1630s, candles, clay jugs. Maren, the same woman as on the reference cover with the same face, white cap, dark dress and apron, stands with one hand on her hip and points at the door; in front of her a thin tailor with a measuring ribbon around his neck holds an empty mug and looks offended. A few guests at the table have turned around, amused. Slightly funny scene.
Do not show: any crowd violence, torture, stakes, posts with rings, lions, elephants, crowns, newspapers or printed sheets, inscriptions or dates.
No text, letters, digits, signs, logos or watermarks anywhere. Nothing important in the lowest 10%; everything important inside the central 16:9 crop.
```

### t5-rib-king

```text
Use .codex-temp/quests-plan/ribe-market-tide/cover.png as the reference for the painting technique, light and for recurring characters.

PROMPT:
A large dim royal hall in Denmark around 1640. The same thin tailor with a measuring ribbon around his neck, in worn-out shoes, stands before the king and crumples his cap in his hands. The king, an elderly heavy man with a pointed grey beard and a single thin braid, dressed in dark velvet, sits in a plain armchair, leans forward and listens. A few courtiers in the shadow, faces hardly visible.
Do not show: lions, elephants, coats of arms, crowns, monograms, patterns with animals on the chair or carpets, documents with writing, fire, torture.
No text, letters, digits, signs, logos or watermarks anywhere. Nothing important in the lowest 10%; everything important inside the central 16:9 crop.
```

### rib-1

```text
Use .codex-temp/quests-plan/ribe-market-tide/cover.png as the reference for the place, for the character if the prompt mentions one, and for the painting technique.

PROMPT:
Quiet evening in Ribe. The same Maren as in the reference with the same face, white cap, dark dress and white apron stands on the left on the doorstep of her timber-framed tavern, full figure from the knees up, facing the viewer in three-quarter view, arms folded, listening calmly, the door behind her closed. The cobbled street leads to the right, empty, the shutters of the houses opposite are closed, the brick cathedral tower far away in light mist. No open fire anywhere, no smoke.
This is the first frame of an animated storybook scene with a locked camera: a clear stage-like composition, figures large and well separated, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### rib-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Three present-day townspeople in modern clothes have come and stand on the right in the street a few steps from her, calm and respectful: a woman of about forty in a modern rain jacket with a small closed electric lantern in her hand, an elderly man who has taken off his knitted cap, and a young man with a backpack who has taken off his cap. The shutters opposite are open with warm windows. Maren looks at them, arms still folded, one eyebrow raised.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

### rib-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Maren has opened the door of the tavern wide, warm lamp light falls out, and with a wide gesture of her arm she invites the three townspeople in, with a slight ironic smile. They smile with relief.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

### rib-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Maren stands in the open doorway and looks straight at the viewer, serious and kind, with one finger raised. The three townspeople stand beside the door and listen.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

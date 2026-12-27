# Бордо, #4893: промпты картинок к новому сюжету

Действует вместо `package/PROMPT.md`, `package/PROMPT-v1.md` и `package/PROMPT-cover-replacement.md`: там прежняя история о чертеже. Картинки и живой финал нарисованы и опубликованы 27.12.2026.

Сюжет: кто и зачем пробил стену между Бордо и Гаронной. Все три кадра в одной технике, ландшафт 3:2, 1536x1024.

## 1. Обложка, `cover.png`

Середина XVIII века: корабли на Гаронне, старая стена с проломом, за ним светлые фасады.

```text
Use case: catalog cover of a historical city walking quest for adults, "Bordeaux: the port behind the city wall".
Asset type: landscape illustration, 3:2, 1536x1024, PNG.

Scene: Bordeaux in the middle of the 18th century, seen from a boat on the Garonne on a clear morning. The left bank bends in a wide crescent. Left of centre, a weathered medieval city wall runs along the shore and suddenly breaks off in a rough gap with stone blocks and timber scaffolding. Through and beside the gap stands a brand-new row of pale honey-coloured limestone facades with arcades on the ground floor, tall windows and steep blue-grey slate roofs, in the manner of Place de la Bourse. In front, two or three wooden merchant sailing ships with furled sails lie at anchor, and small rowing boats and a barge carry wine barrels to a sloping gravel shore. A few small dock workers seen from behind roll barrels.

Style: polished editorial gouache with fine graphite line, warm limestone, muted river green-blue, small wine-red accents. Readable as a small thumbnail: old dark wall against bright new facades, ships in front.

Composition: the gap in the wall and the facades are the main subject, left of centre. Upper right corner is calm empty sky. The tops of masts and roofs stay at least 15% of the image height below the top edge. The lowest 10% is plain water with nothing important. Safe for a central 16:9 crop and a slow 1.15x zoom.

Constraints: no text, letters, numbers, logos, coats of arms, flags with symbols or watermark. No modern objects, no bridge, no tram. No chained or enslaved people as decoration.
Do not show: any golden or other statue on a tower or spire; any bell, belfry or bell opening; winged figures or reliefs with a shield; carved faces or masks; any fountain; a group of female figures; a theatre or a countable row of large columns; a notebook, album, plan or map.
```

## 2. Сцена для `3-cloche`, `03-salt-revolt.png`

Вместо `package/media/03-notebook.png`. 1548 год, спор из-за налога на соль. Показана причина бунта, а ворота и колокол остаются за кадром.

```text
Use case: story illustration inside a historical city walking quest, the year 1548 in Bordeaux.
Asset type: landscape illustration, 3:2, 1536x1024, PNG.

Scene: a narrow medieval street market in Bordeaux on a grey August morning. In the centre, open sacks and a wooden tub of coarse grey sea salt on a trestle table with a simple hand balance. On one side a royal tax officer in a dark 16th-century doublet holds out an open palm for payment. On the other side a salt seller in a linen cap covers the sack with both arms, and behind her a tight group of townspeople, a cooper, a baker and a boatman, stand with folded arms and stubborn faces. Tension without violence. Plain stone and timber-framed house walls close the background.

Style: same polished editorial gouache with fine graphite line as the cover, warm limestone, grey salt, small wine-red accents.

Composition: salt and hands in the centre, no important detail in the outer 10% of the frame, calm area in the upper right corner.

Constraints: no text, letters, numbers, coats of arms or watermark. No blood, no raised weapons, no execution, no modern objects.
Do not show: any bell, clock, belfry, tower, city gate or empty opening above a street; a gilded animal or weathervane; winged figures; carved faces or masks; any statue; any fountain; a notebook, ledger, album or map.
```

## 3. Кадр финала, `finale-art.png`

Вместо раскрытого альбома. Из этого кадра собрать `finale.mp4` и `poster.jpg`. Время суток дневное: вечером фасады, по найденным рецензентом данным, не освещены.

```text
Use case: closing image and source frame for a slow zoom video of a historical city walking quest in Bordeaux.
Asset type: landscape illustration, 3:2, 1536x1024, PNG.

Scene: present-day Bordeaux in soft late-afternoon daylight, seen from the riverside promenade. The symmetrical 18th-century limestone ensemble of Place de la Bourse, with ground-floor arcades, tall windows and steep blue-grey slate roofs, opens towards the viewer and is mirrored in a very thin sheet of water on wide dark granite paving. A few small walkers seen from behind stand at the dry edge and look at the facades. Where the old city wall once ran there is only open space and light.

Style: same polished editorial gouache with fine graphite line as the cover, warm limestone, blue-grey slate, small wine-red accents.

Composition: facades in the middle band, reflection below, calm sky above. Roof tops at least 15% below the top edge, nothing important in the lowest 10%. Safe for a central 16:9 crop and a slow 1.15x zoom. One foreground walker stands on the central axis and hides the middle of the square.

Constraints: no text, letters, numbers, logos or watermark. No night view, no floodlit facades, no fireworks, no traffic in the foreground.
Do not show: the fountain in the middle of the square or any female figures on it; any other statue; any bell or belfry; winged figures; carved faces or masks; a theatre or a countable row of large columns; a notebook, album, plan or map.
```

## Проверка готовых файлов

- Сверить каждый растр со своим списком `Do not show`. Деталь из списка означает новую генерацию.
- На обложке проверить чистый правый верхний угол и запас сверху.
- Фотографии с Wikimedia Commons служат только для сверки архитектуры, в рисунок не переносятся.

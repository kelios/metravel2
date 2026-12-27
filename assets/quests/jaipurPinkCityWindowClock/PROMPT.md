# Джайпур: промпты картинок к новому сюжету

Действует вместо `package/PROMPT.md` и `package/PROMPT-v1-optional-draft.md`: там прежняя редакция с пустым планом. Картинки и живой финал нарисованы и опубликованы 27.12.2026.

Сюжет: каждое окно старого Джайпура что-нибудь знает, а одно окно знает время. Его надо найти. Все кадры в одной технике, ландшафт 3:2, 1536x1024.

Готовые картинки из `package/media`: на обложке только закрытые двери и девушка с планом, окон нет. На базаре ткани, а история шага рассказывает о браслетах из лака. В финале пустой лист, хотя история кончается лучом света.

## 1. Обложка, `cover.png`

Окно, которое ищет игрок, и обсерватория не показаны: это разгадка.

```text
Use case: catalog cover of a historical city walking quest for adults, "Jaipur: the window that knows the time".
Asset type: landscape illustration, 3:2, 1536x1024, PNG.

Scene: a street in the old Pink City of Jaipur, India, early in the morning. A long flat terracotta-pink facade with fine white painted lines runs diagonally from the left into the distance, with a long row of plain rectangular windows with simple wooden shutters, more than can be counted at a glance. Most shutters are closed; one near the centre stands slightly open and catches warm sunlight. A clear diagonal line between shadow and sunlight crosses the facade. A traveller in light linen clothes with a small shoulder bag, seen from behind, has stopped and looks up at the open window. In the far distance a low brown ridge of the Aravalli hills.

Style: polished editorial gouache with fine graphite line, terracotta pink, white, warm morning gold, small indigo accents. Readable as a small thumbnail: pink facade, one lit window, one figure.

Composition: the lit window and the traveller left of centre. Upper right corner is calm empty sky. The top of the facade and the traveller's head stay at least 15% of the image height below the top edge. The lowest 10% is plain paving with nothing important. Safe for a central 16:9 crop and a slow 1.15x zoom.

Constraints: no text, letters, numbers, logos or watermark. No modern vehicles, no animals, no religious symbols.
Do not show: any tower, balcony, gallery or railing; an arch, arched gate or arcade; a lattice, pierced stone screen or patterned window grille; triangular or curved pediments above windows; a facade or gate with only two windows; a sundial, clock, observatory, sloping wall, ramp or stairway; a ray of light through a small hole; a bowl or water clock; a map or plan.
```

## 2. Сцена для `3-market`, `03-lac-bangles.png`

Вместо `package/media/02-market.png`. Мастер скатывает браслет из лака над жаровней, как в истории шага. Вопрос шага свободный: игрок сам выбирает вещь на улице.

```text
Use case: story illustration inside a historical city walking quest, a lac bangle workshop near Tripolia Bazaar in Jaipur.
Asset type: landscape illustration, 3:2, 1536x1024, PNG.

Scene: close view of a low wooden workbench in a small workshop. The hands of an anonymous craftsman roll a softened stick of red lac over a small brazier with glowing charcoal and bend it into a ring. Beside the brazier lie a simple wooden rolling tool, a few raw amber-coloured lumps of lac and a loose pile of finished plain bangles in red, ochre and green. Plain pink plaster wall behind.

Style: same polished editorial gouache with fine graphite line as the cover, terracotta pink, lac red, warm charcoal glow.

Composition: hands and ring in the centre, no important detail in the outer 10% of the frame, calm wall in the upper right corner.

Constraints: no text, letters, numbers, prices, logos or watermark. No children working, no recognizable person, no modern objects.
Do not show: windows, doors, arches, balconies, lattices or patterned screens; triangular ornaments; any clock, sundial, water vessel or bowl with a hole; a map or plan.
```

## 3. Кадр финала, `finale-art.png`

Из этого кадра собрать `finale.mp4` и `poster.jpg`. Кадр раскрывает разгадку, поэтому показывать его только в финале: не ставить обложкой, превью или картинкой шага.

```text
Use case: closing image and source frame for a slow zoom video of a historical city walking quest in Jaipur, the answer to its riddle.
Asset type: landscape illustration, 3:2, 1536x1024, PNG.

Scene: inside a tall, narrow dark masonry chamber of an 18th-century Indian observatory at noon. High in the end wall there is one tiny round opening. A single thin ray of sunlight enters through it, crosses the dusty dark air and falls as one small bright oval spot on a smooth, gently curved pale stone scale that rises along the side wall, with a few fine unnumbered engraved lines. An 18th-century astronomer in a simple white robe and turban, seen from behind in the shadow, watches the spot.

Style: same polished editorial gouache with fine graphite line as the cover, deep warm shadow, pale stone, one gold accent of light.

Composition: the spot of light and the curved scale near the centre, the opening in the upper third but at least 15% below the top edge, the astronomer in the middle third. Nothing important in the lowest 10%. Safe for a central 16:9 crop and a slow 1.15x zoom.

Constraints: no text, letters, numbers, clock hands, dials, logos or watermark. Only one opening and one ray, no ordinary windows, no lamps, no modern objects.
Do not show: a tower with balconies; arched gates; a lattice screen; triangular pediments; a facade with windows; the exterior of the observatory or its sloping wall.
```

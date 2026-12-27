# Корк: бочка масла, которой верил весь мир (#5052)

Обложка нарисована и принята: `art/cover.png` в папке квеста, она заменяет
`package/media/cover.png`. Финал заменён живой сценой, `scene.json` рядом с этим файлом. Старая `market.png` не используется: на ней овощи, а история о масле. Вместо неё `art/scene-market.png`, блок в конце файла.

Узнаваемое место обложки: холм Шандон с двухцветной башней Святой Анны. Верх башни и часы
скрыты облаком, потому что флюгер служит ответом. Фото для сверки силуэта:
https://commons.wikimedia.org/wiki/File:Landscape_of_Shandon,_Cork_City.jpg (30.08.2015),
https://commons.wikimedia.org/wiki/File:ChapelStreet_-_Cork.jpg (13.05.2011).

## Обложка → `cover.png`

```text
Use case: MeTravel walking quest cover.
Asset type: landscape editorial travel illustration, 1536x1024, 3:2.
A damp early morning in nineteenth-century Cork, Ireland, on the steep cobbled street that runs down from Shandon hill to the River Lee. In the centre-left foreground a sturdy cooper with rolled-up sleeves and a leather apron steadies a small wooden butter barrel on the slope, one palm resting on its staves with evident pride. The barrel is the clear main object: pale oak staves bound with split willow hoops, a few grains of coarse salt and a trace of golden butter at the rim. Behind him a carrier from Kerry leads a tired horse with two more small barrels strapped to its sides. The street of narrow painted houses, blue, ochre and rose, with slate roofs and small rectangular windows climbs behind them. At the top rises the lower half of the landmark square tower of Saint Anne's, Shandon, with one wall of warm red sandstone and the adjoining wall of pale limestone. Low cloud completely hides the upper half of the tower. A strip of the river and ship masts glimmers in the distance. Painterly historical illustration in gouache and ink, butter yellow, brick red, slate blue and wet stone grey, lively and warm, not gloomy.
Constraints: keep the cooper's whole head, his hand and the barrel inside the central 16:9 area with generous margins; the top of his head no higher than 15% from the top edge; nothing important in the bottom 10%; leave the upper right corner as quiet cloudy sky for interface badges. One continuous scene, no collage, no map.
Do not show: an arched or rounded entrance, window or arcade; a gear, cogwheel, toothed rim or street clock; the tower clock faces or their numerals; any bridge or bridge spans; a church portico, columns or pediment; any round or cylindrical building, dome or rotunda; a fish, salmon, weather vane or golden figure.
No lettering, brand marks, numbers, shop signs, logos or watermarks; the barrel lid and staves carry no mark at all.
```

## Кадр финала → вместо `finale-art.png`, затем `finale.mp4` и `poster.jpg`

```text
Use case: MeTravel walking quest, final frame for a slow zoom video and its poster.
Asset type: landscape editorial historical illustration, 1536x1024, 3:2.
Golden dusk on the quays of the River Lee in nineteenth-century Cork. One small oak butter barrel with willow hoops hangs in a rope sling above the deck of a wooden sailing ship, caught at the moment before it is lowered into the hold. It is the bright centre of the picture. Two dockers reach up to guide it, and a woman in a shawl on the quay, who has brought it all the way from Kerry, watches it go. Beyond the masts the painted houses of the city climb Shandon hill, their small rectangular windows beginning to glow, and the lower part of the square red sandstone and pale limestone tower fades into evening cloud. Calm water carries long yellow reflections out towards the sea. Painterly gouache and ink, butter yellow, brick red, slate blue, the same style as the cover, a feeling of departure and pride.
Constraints: the barrel stays in the exact centre, safe for a 1.15x zoom and a 16:9 centre crop; all heads fully inside the central area; no important detail above 15% from the top or in the bottom 10%; leave the upper right corner as quiet evening sky. One continuous scene.
Do not show: an arched or rounded entrance, window or arcade; a gear, cogwheel, ship's wheel, toothed rim or clock; any bridge or bridge spans; a church portico, columns or pediment; any round or cylindrical building, dome or rotunda; a fish, fishing catch, weather vane or golden figure.
No lettering, brand marks, ship name, numbers, flags with emblems, logos or watermarks.
```


## Шаг `market` → `art/scene-market.png`

```text
Use case: MeTravel walking quest, illustration for one stop.
Asset type: landscape editorial historical illustration, 1536x1024, 3:2.
A butter stall in a nineteenth-century covered food market in Cork. In the centre a large mound of fresh yellow butter on a white marble slab, two ridged wooden butter paddles beside it and one small firkin barrel with willow hoops. A stallholder in a white apron offers a taste on a small wooden spatula to a well-dressed lady in a dark bonnet. At the side, softly, neighbouring counters with fish on ice and cuts of meat. Plain timber beams and flat whitewashed walls, soft daylight from the side. Painterly gouache and ink, butter yellow, brick red, slate blue, the same style as the cover.
Constraints: butter and both faces inside the central 16:9 area; nothing important in the bottom 10%.
Do not show: any arched or rounded entrance, window, arcade or vault; a gear, cogwheel or clock; bridges; columns or pediment; a round building or dome; a weather vane or golden fish.
No lettering, price signs, numbers, logos or watermarks.
```

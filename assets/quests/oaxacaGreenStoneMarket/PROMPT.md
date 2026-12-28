# Картинки для oaxaca-green-stone-market (текст от 27.12.2026, круг 2)

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Картинки нарисованы 27.12.2026, список и точные промпты в конце файла.

Общее: акварель и гуашь, 3:2, без надписей, букв и логотипов. Утренний тёплый свет, зеленоватый камень Оахаки,
низкие дома, тёмные кованые решётки на окнах, вдали горы.
Герой — пожилой худощавый художник в простой светлой рубашке. Лицо не портретное: со спины, в профиль или в тени.

**Обложка.** Площадь с деревьями и старыми аркадами. Художник протягивает прохожим тамале в банановом листе, рядом
большая плетёная корзина, от неё идёт пар. Вокруг несколько человек, все уже едят. Дворец на заднем плане не показывать.

**Сцена 1, к шагу 2-iago.** Прохладная комната старого дома: полки с книгами до потолка, открытая во двор дверь,
двое читают за длинным столом, художник ставит на полку ещё одну книгу. Никаких машин и инструментов.
По смыслу: двери открыты, сюда заходят как к соседу.

**Сцена 2, к шагу 8-mercado.** Рынок под крышей: дым над углями, глиняные чашки с шоколадом, плоские тамале
в банановом листе. Продавец подаёт тарелку покупателю. Вывесок нет.

**Финал.** Мастерская кузнеца: на углях светится железный прут, двое кузнецов собирают высокую ограду, на верстаке
лежит лист с карандашными линиями. Узор ограды показать смутно: игрок сам решает, на что она похожа. Художника в кадре нет:
последнюю работу заканчивают другие, это главный смысл сцены.

**Чего не показывать нигде** (это ответы): каменный крест из круглых камней и любой счётный ряд таких камней;
печатный станок и любой пресс с рычагом; рельеф со святыми, церковь или домик в руках; глаз на табличке; гербы и щиты на фасаде; колокол, в том числе
праздничный в беседке. Колючки, гвозди и кузнечиков рядом с решёткой тоже не рисовать.
Логотип и цвета McDonald's не использовать.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-library.png → шаг 2-iago
- art/scene-market.png → шаг 8-mercado
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### oaxaca-green-stone-market-cover

```text
PROMPT:
Watercolour and gouache illustration, warm morning light, pale green volcanic stone, low colonial houses, dark wrought-iron window grilles, mountains far away. Oaxaca, Mexico, summer 2002. Hero: a lean older artist in a loose plain white cotton shirt, light trousers and leather sandals, tousled grey hair; his face is not a portrait, seen from behind, in profile or in shadow.

A shady town square with big laurel trees and an old arcade of round stone arches behind. The artist, in three-quarter view from behind, holds out a tamale wrapped in a banana leaf to a passer-by. Beside him on a low table stands a large woven basket full of leaf-wrapped tamales, white steam rises from it. Around him seven or eight ordinary townspeople of different ages, a grandmother in a shawl, a student, a father with a child on his shoulders, all already eating and laughing. Cheerful, generous mood. Calm foliage in the upper right.

Do not show: a stone cross, any row of round stones, a printing press or any press with a lever, reliefs with saints, a model of a church held in hands, an eye symbol, coats of arms or shields, bells of any kind, crickets, thorns, a restaurant logo, burgers, red and yellow corporate colours, a palace facade. No text, letters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### oaxaca-green-stone-market-scene-library

```text
PROMPT:
Watercolour and gouache illustration, warm morning light, pale green volcanic stone, low colonial houses, dark wrought-iron window grilles, mountains far away. Oaxaca, Mexico, summer 2002. Hero: a lean older artist in a loose plain white cotton shirt, light trousers and leather sandals, tousled grey hair; his face is not a portrait, seen from behind, in profile or in shadow.

A cool high room of an old house: bookshelves up to the ceiling, a tall door open to a sunny courtyard with a green plant. Two young readers sit at a long wooden table, a schoolboy and an old man with a hat on his knee. The artist, seen in profile in the shade, puts one more large art book on the shelf. Feeling that anyone may walk in from the street. Blank book spines. No machines, no tools.

Use cover.png as the style and character reference: same artist, same clothes, same painting technique.

Do not show: a stone cross, any row of round stones, a printing press or any press with a lever, reliefs with saints, a model of a church held in hands, an eye symbol, coats of arms or shields, bells of any kind, crickets, thorns, a restaurant logo, burgers, red and yellow corporate colours, a palace facade. No text, letters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### oaxaca-green-stone-market-scene-market

```text
PROMPT:
Watercolour and gouache illustration, warm morning light, pale green volcanic stone, low colonial houses, dark wrought-iron window grilles, mountains far away. Oaxaca, Mexico, summer 2002. Hero: a lean older artist in a loose plain white cotton shirt, light trousers and leather sandals, tousled grey hair; his face is not a portrait, seen from behind, in profile or in shadow.

Inside a covered food market in Oaxaca: blue smoke over charcoal braziers, sun rays fall through the smoke, clay cups with foamy chocolate, flat square tamales in banana leaves on a clay plate. A woman cook in an apron with a long dark braid hands the plate over the counter to a traveller with a backpack, both smile. Other cooks and eaters in the haze behind. Blank awnings, no signboards.

Use cover.png as the style reference only; the artist is not in this picture.

Do not show: a stone cross, any row of round stones, a printing press or any press with a lever, reliefs with saints, a model of a church held in hands, an eye symbol, coats of arms or shields, bells of any kind, crickets, thorns, a restaurant logo, burgers, red and yellow corporate colours, a palace facade. No text, letters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### oax-1

```text
Use cover.png as the reference for the artist (same man, hair, clothes; non-portrait face) and for the painting technique.

PROMPT:
Golden dusk in Oaxaca, a small church garden seen straight on. Across the picture runs a tall dark wrought-iron fence with vertical bars like long pointed agave leaves on a low pale green stone wall, in the middle an open gate, behind it a tree and a warm evening sky. In front of the wall on the right a stone bench with a big woven basket of tamales in banana leaves, steam rises. On the horizontal rail of the fence sit two large black iron crickets the size of a cat, clearly forged from metal, motionless: one left of the gate, one right above the basket. No people yet.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### oax-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The two crickets have come alive: they are now warm bronze-green, with bright friendly eyes and long moving feelers. The right cricket has jumped down onto the edge of the basket and hugs a leaf-wrapped tamale with its front legs. The left cricket leans from the rail and shakes one front leg at it, scolding.
No text, letters, digits, signs or watermarks.
```

### oax-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
In the open gate now stands the artist from the reference picture in his loose white shirt, full length, softly lit by golden light as if stepping out of the sunset, face in soft three-quarter shadow, smiling, one open hand towards the cricket on the basket: help yourself. Both crickets look at him, delighted.
No text, letters, digits, signs or watermarks.
```

### oax-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Townspeople have gathered on the left side in front of the fence: a blacksmith in a leather apron with a hammer in his belt, a grandmother in a dark shawl, a young man with a boy. They already eat tamales from banana leaves and laugh. The blacksmith proudly rests his palm on the iron fence. The artist looks at the fence, pleased, a hand on one of the bars. The right cricket eats its tamale on the basket.
No text, letters, digits, signs or watermarks.
```

### oax-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The artist has turned to the viewer and holds out a steaming open tamale on a banana leaf straight to the viewer with both hands, warm smile. The townspeople and both crickets look at the viewer in a friendly way.
No text, letters, digits, signs or watermarks.
```

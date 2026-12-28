# Картинки для charleston-painted-harbour (текст от 27.12.2026)

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Прежний замысел с палитрой реставратора отменён. Картинки нарисованы 27.12.2026.

Общее: акварель, 3:2, без надписей, букв и цифр. Влажный южный свет, серо-зелёная вода, охра и бледная зелень, тёплый фонарь
как единственный яркий акцент. Люди достойные и собранные, без цепей, плетей, сцен насилия и торга. Черты Роберта Смолса брать с
портретов 1860–1870-х годов (Библиотека Конгресса): молодой темнокожий мужчина, 23 года.

**Обложка.** Гавань перед рассветом, туман. Колёсный пароход идёт слева направо, над трубой низкий дым. На палубе один Роберт
без шляпы, в рабочей рубахе и жилете, смотрит вперёд. Далеко впереди низкий тёмный форт на воде. Полоса света на горизонте.

**Сцена 1, к шагу 1-cityhall.** Вечерняя улица 1850-х, мальчик-подросток на лесенке зажигает уличный фонарь. За его спиной проходят
двое стражников и на него не смотрят. Фасады условные, без узнаваемой ратуши.

**Сцена 2, к шагу 5-waterfront.** Ночь, палуба парохода «Этиван» у причала. Ханна с малышом на руках и ещё двое детей рядом
всматриваются в туман, где проступает силуэт другого парохода. Вода тихая, один огонь.

**Финал.** Солнечное утро 1865 года, тот же пароход, палуба полна нарядных свободных людей. На мостике Роберт без шляпы,
лицо открыто, он смотрит вперёд. Форт позади, над водой чайки.

**Чего не показывать нигде** (это ответы): головы баранов и быков, фасад рынка с фризом; круглые окна и фасад ратуши; лист клевера и
портал церкви гугенотов; крест и шпиль Св. Филиппа крупно; знак у дома 40 East Bay и любые его слова; пушку на лафете в парке с табличкой.
Белую простыню на мачте тоже не показывать до шага 7-planter. С круга 2 шляпа и свисток тоже впервые появляются в 7-planter:
в картинках к более ранним шагам капитанскую шляпу не выделять. Слова daring и impossible нигде не писать. Флаг Конфедерации не рисовать.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-lamplighter.png → шаг 1-cityhall
- art/scene-wharf.png → шаг 5-waterfront
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### charleston-painted-harbour-cover

```text
PROMPT:
Watercolour and gouache illustration. Charleston harbour, 1860s, humid southern light, grey-green water, ochre and pale green, one warm lantern as the only bright accent. Hero: a young Black man of twenty-three, sturdy, short hair, short moustache, calm and dignified. People are composed and strong; no chains, no whips, no violence, no slave market.

The harbour just before dawn, light fog. A low side-wheel steamer glides from left to right, thin smoke over the funnel, one lantern on deck. On the upper deck stands the hero alone in a dark captain's coat and a wide straw hat, his face in the shadow of the hat, straight back, hands behind him. Far ahead on the right a low dark brick sea fort on the water. A band of pale gold light on the horizon. Quiet suspense, calm area in the upper right.

Do not show: heads of rams or bulls, a market hall frieze, round windows, a city hall facade, clover or trefoil shapes, a Gothic church portal, a church cross or spire, a cannon with a plaque, a white sheet on a mast, any flag. No text, letters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### charleston-painted-harbour-scene-lamplighter

```text
Use cover.png as the reference for the steamer and for the painting technique.

PROMPT:
Watercolour and gouache illustration. Charleston harbour, 1860s, humid southern light, grey-green water, ochre and pale green, one warm lantern as the only bright accent. Hero: a young Black man of twenty-three, sturdy, short hair, short moustache, calm and dignified. People are composed and strong; no chains, no whips, no violence, no slave market.

An evening street of the early 1850s: a slim Black boy of thirteen in a simple shirt and cap stands on a short ladder and lights a street lamp. Behind him two night watchmen in long coats walk past and do not look at him. The boy looks after them attentively. Plain, unrecognisable pastel house fronts with shutters, palmetto, violet dusk.

Do not show: heads of rams or bulls, a market hall frieze, round windows, a city hall facade, clover or trefoil shapes, a Gothic church portal, a church cross or spire, a cannon with a plaque, a white sheet on a mast, any flag. No text, letters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### charleston-painted-harbour-scene-wharf

```text
Use cover.png as the reference for the steamer and for the painting technique.

PROMPT:
Watercolour and gouache illustration. Charleston harbour, 1860s, humid southern light, grey-green water, ochre and pale green, one warm lantern as the only bright accent. Hero: a young Black man of twenty-three, sturdy, short hair, short moustache, calm and dignified. People are composed and strong; no chains, no whips, no violence, no slave market.

A wooden wharf at night: a young Black woman in a shawl with a small child in her arms, a girl of about ten beside her holding her hand, a small bundle at their feet. They look into the fog where the silhouette of the side-wheel steamer with one light is appearing. Still water, reflections of the light. Hope and held breath.

Do not show: heads of rams or bulls, a market hall frieze, round windows, a city hall facade, clover or trefoil shapes, a Gothic church portal, a church cross or spire, a cannon with a plaque, a white sheet on a mast, any flag. No text, letters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### chs-1

```text
Use cover.png as the reference for the hero (dark captain coat, wide straw hat), the steamer and the painting technique.

PROMPT:
Night on the harbour, light fog, stage-like close view. On the right, large, the side deck of the wooden steamer with the hero at the rail, waist up to knees visible, dark captain's coat, wide straw hat pulled low, face in shadow; a warm lantern hangs by him and a whistle cord hangs above his hand. On the left, close to the steamer, the brick parapet of the sea fort rises from the water, and on it a big old round iron cannon with a clearly visible sleepy cartoon-like but painterly face on its barrel: heavy eyelids closed, a dented mouth, moss on the wheels. Dark water between them. Nobody else.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### chs-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The cannon has opened one eye and looks suspiciously at the steamer, one iron brow raised. The hero, straight and calm, has raised his hand and pulls the whistle cord, a white curl of steam rises above the deck. His face is still in the shadow of the hat.
No text, letters, digits, signs or watermarks.
```

### chs-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The cannon has closed its eyes again with a contented sleepy smile. No steam. The hero has lowered his hand and puts a finger to his lips. Behind him from the cabin door a young Black woman in a shawl and two children peep out, holding their breath.
No text, letters, digits, signs or watermarks.
```

### chs-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
It is now a golden sunrise, the fog has gone, warm light on the water. The hero has taken off the straw hat and holds it at his chest, his open face is fully lit, he smiles proudly and looks at the cannon. The woman and the two children have come out on deck and hug him. The cannon has both eyes wide open in astonishment, its mouth is a round O.
No text, letters, digits, signs or watermarks.
```

### chs-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The hero has turned to the viewer and waves the straw hat high in a cheerful greeting, warm smile; the woman and the children look at the viewer and smile too. The cannon smiles, a little embarrassed, and looks at the hero with respect.
No text, letters, digits, signs or watermarks.
```

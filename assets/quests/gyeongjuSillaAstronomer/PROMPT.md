# Картинки для gyeongju-silla-astronomer (текст от 27.12.2026, круг 2)

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Прежнее задание с «учеником придворного наблюдателя» отменено. Обложка и две сцены нарисованы: `art/cover.png`, `art/scene-star.png`, `art/scene-smoke.png`. Финал: живая сцена, `scene.json` рядом с этим файлом.

Общее: акварель и гуашь, 3:2, без надписей, букв, иероглифов и цифр. Глубокая синяя ночь, один тёплый огонь, рыжая зимняя земля, далёкие мягкие горы.
На обложке и в финале люди мелкие; в двух сценах герои среднего плана. Главный объект слева или по центру, правый верх — спокойное небо. Эпоха — Силла, VII век: никакой одежды и построек Чосона.

**Обложка.** Зимняя ночь, земляной вал крепости с частоколом и дворцовой крышей. Над валом поднимается яркая золотая звезда, от неё вниз тянется россыпь искр.
Почему она поднимается, не видно. Внизу палатки и маленькие фигуры, которые смотрят вверх. Змея, верёвки, куклы и человека, который что-то держит, на обложке быть не должно: это разгадка.

**Сцена 1, падение звезды** (к шагу 2-rampart). Крепостной вал ночью, яркая звезда прочерчивает небо и гаснет за деревянными крышами дворца.
На валу спиной к зрителю стоит правительница в тёмно-синем плаще, лица не видно: кто из двух двоюродных сестёр был на троне в ту ночь, в тексте под вопросом. Чуть в стороне тёмная фигура советчика в простом плаще, без доспеха и оружия: что он военный, игрок узнаёт позже. Имён не подписывать. Змея и верёвки нет.

**Сцена 2, дым над двором** (к шагу 6-bridge). День, вид с горного склона: далеко внизу над одним из дворов столицы встаёт прямой столб дыма.
На переднем плане Сондок и молодой вельможа верхом, она указывает на дым. Огня крупно, людей у костра, змея и верёвки не показывать.

**Финал.** Утро после той ночи. Пустая дорога от крепости, по ней идут прохожие и переговариваются, над валом в бледном небе висит бумажный змей с погасшим фонариком.

Это единственная картинка, где змей допустим: её видят после разгадки.

**Чего не показывать нигде** (это ответы): проём Чхомсондэ и любое квадратное окно в башне; ледник и его крышу, заросший травой холм с дверью; шестиугольный павильон;
знак тэгык (инь-ян) на воротах, флагах, одежде и на змее в финале; каменные столбы, львов и других каменных зверей; колодец с каменными брусьями.
Не показывать также: казнь, жертвенного коня, бой крупным планом, людей на курганах.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-star.png → шаг 2-rampart
- art/scene-smoke.png → шаг 6-bridge
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### gyeongju-silla-astronomer-cover

```text
Use scene-star.png as the reference for the queen, the general and for the painting technique.

PROMPT:
Watercolour and gouache with fine ink lines. Deep blue winter night, one warm light, rusty dry winter grass, soft distant mountains. Korea, kingdom of Silla, January 647, seventh century: clothes, armour and wooden halls of the Three Kingdoms period, no Joseon hats and no Joseon hanbok. Heroes: Queen Seondeok, a dignified woman of about fifty, a slim golden Silla crown with upright branches, a long pale silk robe and a warm cloak. General Kim Yusin, fifty, broad-shouldered, short dark beard with grey, hair in a topknot, dark iron lamellar armour, a plain dark cloak.

Wide mysterious winter night over a long curved earthen rampart with a wooden palisade. A single big golden star climbs UP from behind the rampart into the starry sky, leaving a short warm trail below it, and lights the dry grass. Tiny soldiers on the rampart and in the camp in front of it point upwards. Far away stands the very small dark bottle-shaped silhouette of an old stone tower, without any visible window. The queen and the general are not in the picture. Wonder and riddle. There is no kite, no rope and no person holding anything anywhere: how the star rises must stay a mystery.

Do not show: a window or opening in a stone tower, a small grassy mound with a door, a six-cornered pavilion, a yin-yang sign, stone pillars with animals, a well, people standing on burial mounds, fighting, blood, executions. No text, letters, Korean or Chinese characters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### gyeongju-silla-astronomer-scene-star

```text
PROMPT:
Watercolour and gouache with fine ink lines. Deep blue winter night, one warm light, rusty dry winter grass, soft distant mountains. Korea, kingdom of Silla, January 647, seventh century: clothes, armour and wooden halls of the Three Kingdoms period, no Joseon hats and no Joseon hanbok. Heroes: Queen Seondeok, a dignified woman of about fifty, a slim golden Silla crown with upright branches, a long pale silk robe and a warm cloak. General Kim Yusin, fifty, broad-shouldered, short dark beard with grey, hair in a topknot, dark iron lamellar armour, a plain dark cloak.

On top of an earthen fortress rampart at night. A large bright star has just streaked across the sky and is fading behind the dark tiled roofs of wooden palace halls, a thin glowing trail remains. In the foreground, three-quarter view, the queen looks up at the trail, one hand at her chest, shaken but upright. Half a step behind her the general is calm, he looks not at the sky but at her. A few small soldiers with torches further along the rampart have frozen with raised heads.

Do not show: a window or opening in a stone tower, a small grassy mound with a door, a six-cornered pavilion, a yin-yang sign, stone pillars with animals, a well, people standing on burial mounds, fighting, blood, executions. No text, letters, Korean or Chinese characters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### gyeongju-silla-astronomer-scene-smoke

```text
Use scene-star.png as the reference for the queen, the general and for the painting technique.

PROMPT:
Watercolour and gouache with fine ink lines. Deep blue winter night, one warm light, rusty dry winter grass, soft distant mountains. Korea, kingdom of Silla, January 647, seventh century: clothes, armour and wooden halls of the Three Kingdoms period, no Joseon hats and no Joseon hanbok. Heroes: Queen Seondeok, a dignified woman of about fifty, a slim golden Silla crown with upright branches, a long pale silk robe and a warm cloak. General Kim Yusin, fifty, broad-shouldered, short dark beard with grey, hair in a topknot, dark iron lamellar armour, a plain dark cloak.

Clear day in early spring on the slope of a pine-covered mountain. In the foreground the queen on a calm white horse and a young nobleman on a brown horse, seen from behind and in profile; the queen raises her hand towards the valley, the young man has turned pale and grips the reins. Far below lie the tiled and thatched roofs of the capital, and from one courtyard a straight column of grey smoke rises. No flames and no people near the fire can be seen. The general is not in the picture.

Do not show: a window or opening in a stone tower, a small grassy mound with a door, a six-cornered pavilion, a yin-yang sign, stone pillars with animals, a well, people standing on burial mounds, fighting, blood, executions. No text, letters, Korean or Chinese characters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### gye-1

```text
Use scene-star.png as the reference for the queen, the general and for the painting technique.

PROMPT:
Watercolour and gouache with fine ink lines. Deep blue winter night, one warm light, rusty dry winter grass, soft distant mountains. Korea, kingdom of Silla, January 647, seventh century: clothes, armour and wooden halls of the Three Kingdoms period, no Joseon hats and no Joseon hanbok. Heroes: Queen Seondeok, a dignified woman of about fifty, a slim golden Silla crown with upright branches, a long pale silk robe and a warm cloak. General Kim Yusin, fifty, broad-shouldered, short dark beard with grey, hair in a topknot, dark iron lamellar armour, a plain dark cloak.

Night on a flat grassy top of the fortress rampart, seen straight on, stage-like. In the centre on the dry grass sits a fallen star the size of a large pumpkin: a plump five-pointed golden star with a gentle painterly face, dim, sooty at the tips, sad, with a tear. On the left stands the general in armour, full length, holding under his arm a large folded paper kite made of plain white paper and bamboo, and a wooden reel of cord in his hand; he looks at the star kindly. On the right, a little further back, stands the queen, full length, hands pressed together, worried. Behind them a low wooden palisade and a wide starry sky, which fills the upper half of the picture.

No text, letters, characters, digits or emblems; the kite is completely plain.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### gye-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The general has knelt on one knee in front of the star. The large white kite is open and stands upright behind the star, and he is tying the star to it with a cord. The star has raised its eyes to him and stopped crying, it glows a little brighter, surprised and hopeful. The queen has come one step closer and leans forward curiously.
No text, letters, digits, signs or watermarks.
```

### gye-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The kite has taken off. It is in the middle of the sky in the upper centre, the star hangs under it on a short cord, shining bright gold and laughing with delight, mouth open. The general stands on the left with his feet firmly planted, leaning back, and holds the reel with the taut cord that leads up to the kite. The queen on the right has thrown up her hands and laughs. The grass is lit with gold.
No text, letters, digits, signs or watermarks.
```

### gye-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The star and the kite are higher and smaller in the upper right part of the sky, the star radiates golden rays. Along the palisade in the background a row of soldiers has appeared, they cheer with raised arms and point up. The general, still holding the cord, winks at the queen; the queen puts a finger to her smiling lips.
No text, letters, digits, signs or watermarks.
```

### gye-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The soldiers have gone. The star has come lower and is large again in the upper centre under the kite, it looks straight at the viewer and winks with a warm smile. The general and the queen stand side by side below, both hold the reel with the cord together and look at the viewer in a friendly way.
No text, letters, digits, signs or watermarks.
```

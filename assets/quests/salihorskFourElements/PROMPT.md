# Картинки для salihorsk-four-elements

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: акварель и гуашь с тонкой линией, 3:2, без надписей, букв и цифр. Равнина белорусского юга, пшеница, сосны, мягкий розовый и серо-голубой, один тёплый огонь. Важное не ставить в нижние 10%, запас под кадр 16:9.
Герой в 1928 году: 23 года, худощавый, тёмные зачёсанные волосы, рабочая куртка, сапоги, тетрадь. Портретного сходства не требовать.

**Обложка.** Раннее утро, бескрайнее пшеничное поле. Молодой человек со спины стоит у деревянной буровой вышки и смотрит в туман. В тумане над колосьями еле проступают силуэты будущего города, как мираж. Загадка: что связывает вышку и город.
Не видно лица, воды, соли и того, что подняли из скважины.

**Сцена 1, странная вода** (к шагу 2-mole). Минск, 1928 год, берег Свислочи. Деревянная вышка, трое буровиков в кепках. Дипломник держит на свету стеклянную банку с водой и хмурится, рабочие переглядываются.

**Сцена 2, море на месте города** (к шагу 4-wind). Больше трёхсот миллионов лет назад: мелкий бирюзовый залив, песчаные косы, белёсая корка по краю воды, огромное солнце, марево. Ни людей, ни зверей, ни растений.

**Финал.** Вечер, кабинет. Пожилой учёный в костюме сидит у окна и с улыбкой смотрит на полный стакан воды. Рядом солонка и кусок розовой породы, за окном огни молодого города. Только эта картинка показывает, чем он гордился.

**Не показывать на обложке и в сценах** (разгадка): стакан воды и солонку рядом, бутылку минеральной воды, каплю-памятник, пожилого учёного, розовую породу, имя героя.

**Не показывать нигде** (ответы шагов): газету у крота и самого крота; розы в шаре и стрекозу; одуванчики, живые и металлические; щит, рыцаря и короля; пекаря с поднятым большим пальцем; аистов и гнездо; рисунок с портретом на стене и надпись на нём.
Не показывать также терриконы, шахты, заводы, военных, мемориалы, современные вывески.

## Точные промпты

### salihorsk-four-elements-cover

```text
PROMPT:
Watercolour and gouache with a fine ink line, 3:2. Flat southern Belarusian plain, muted rose and grey-blue, one warm light.

Early morning over an endless ripe wheat field. In the middle distance stands a simple tall wooden drilling derrick of the first half of the 20th century. Beside it a slim young man seen from behind, in a work jacket and boots, a closed notebook under his arm, looks into the mist. In the mist above the wheat the faint pale outlines of a future town appear like a mirage: plain apartment blocks and pine tops. Quiet wonder and a riddle: what links the derrick and the town must stay unknown.

Do not show: the man's face, water, a glass, a bottle, salt, rock samples, birds, nests, dandelions, roses, insects, knights, shields, moles, bakers, newspapers, wall paintings, mine headframes, waste heaps, factories, soldiers, monuments. No text, letters, digits, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### salihorsk-four-elements-scene-strange-water

```text
PROMPT:
Watercolour and gouache with a fine ink line, 3:2. Muted grey-blue and ochre, one warm light.

Minsk, 1928, a low grassy bank of a small river, wooden houses far behind. A wooden drilling derrick and three drillers in flat caps. A slim dark-haired man of twenty-three in a work jacket holds a glass jar of slightly cloudy water up to the light and frowns, puzzled; the drillers exchange looks. Light humour.

Do not show: salt, a salt cellar, a bottle with a label, rock samples, newspapers, birds, dandelions, insects, wheat field with a town, soldiers, monuments. No text, letters, digits, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### salihorsk-four-elements-scene-ancient-sea

```text
PROMPT:
Watercolour and gouache with a fine ink line, 3:2. Turquoise, sand and hot white light.

More than three hundred million years ago: a shallow warm sea bay cut off by long sand spits. A whitish crystal crust glitters along the edge of the water, a huge sun, trembling hot air, faint vapour rising into the sky. Empty and silent.

Do not show: people, animals, birds, insects, plants, boats, buildings, a town. No text, letters, digits, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### salihorsk-four-elements-finale

```text
PROMPT:
Watercolour and gouache with a fine ink line, 3:2. Warm lamp light against a blue evening window.

A study in the 1970s. An elderly scientist in a plain dark suit, grey hair combed back, sits at a desk by the window and looks with a quiet proud smile at a full glass of clear water glowing in the lamp light. Next to it a small salt cellar and a piece of pale pink layered rock. Outside, the lights of a young town and pine tops.

Do not show: medals, portraits on walls, maps with writing, newspapers, birds, dandelions, mine headframes, waste heaps. No text, letters, digits, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-strange-water.png → шаг 2-mole
- art/scene-ancient-sea.png → шаг 4-wind
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### salihorsk-four-elements-cover

PROMPT:
Watercolour and gouache with a fine ink line, 3:2. Flat southern Belarusian plain, muted rose and grey-blue, one warm light.

Early morning over an endless ripe wheat field. In the middle distance stands a simple tall wooden drilling derrick of the first half of the 20th century. Beside it a slim young man seen from behind, in a work jacket and boots, a closed notebook under his arm, looks into the mist. In the mist above the wheat the faint pale outlines of a future town appear like a mirage: plain apartment blocks and pine tops. Quiet wonder and a riddle: what links the derrick and the town must stay unknown.

Do not show: the man's face, water, a glass, a bottle, salt, rock samples, birds, nests, dandelions, roses, insects, knights, shields, moles, bakers, newspapers, wall paintings, mine headframes, waste heaps, factories, soldiers, monuments. No text, letters, digits, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.

### salihorsk-four-elements-scene-strange-water

PROMPT:
Watercolour and gouache with a fine ink line, 3:2. Muted grey-blue and ochre, one warm light.

Minsk, 1928, a low grassy bank of a small river, wooden houses far behind. A wooden drilling derrick and three drillers in flat caps. A slim dark-haired man of twenty-three in a work jacket holds a glass jar of slightly cloudy water up to the light and frowns, puzzled; the drillers exchange looks. Light humour.

Do not show: salt, a salt cellar, a bottle with a label, rock samples, newspapers, birds, dandelions, insects, wheat field with a town, soldiers, monuments. No text, letters, digits, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.

### salihorsk-four-elements-scene-ancient-sea

PROMPT:
Watercolour and gouache with a fine ink line, 3:2. Turquoise, sand and hot white light.

More than three hundred million years ago: a shallow warm sea bay cut off by long sand spits. A whitish crystal crust glitters along the edge of the water, a huge sun, trembling hot air, faint vapour rising into the sky. Empty and silent.

Do not show: people, animals, birds, insects, plants, boats, buildings, a town. No text, letters, digits, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.

### slg-1

PROMPT:
Watercolour and gouache with a fine ink line. Warm lamp light against a blue evening window. A scientist's study in the 1970s, seen straight on, stage-like. A wide wooden desk runs across the whole picture. Behind the desk on the right sits an elderly scientist, large, waist up: broad kind face, grey hair combed back, plain dark suit, white shirt, dark tie, no medals; he looks down at the desk with an amused smile. On the desk in the centre stands a character: a pale pink layered salt crystal the size of a melon, with small arms and legs and a lively painterly face, chest out, hands on hips, very proud. On the left on the desk stands a big plain glass full of clear water, no face on it yet. A brass desk lamp on the far left gives warm light. In the window behind, between them, the evening lights of a young town with plain apartment blocks and pine tops.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.

### slg-2

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
A second character has appeared: a big round shining water drop, light blue, the size of a melon, with small arms and legs and a cheerful face, sits astride the rim of the glass on the left, laughing and pointing at the salt crystal with a sly squint; a few small splashes around, the water level in the glass is lower. The salt crystal has turned to the drop with its mouth open, taken aback.
No text, letters, digits, signs or watermarks.

### slg-3

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The scientist laughs heartily, head slightly thrown back, one palm on the desk. The water drop has jumped down from the glass and stands on the desk face to face with the salt crystal, hands on hips, both look up at the scientist in surprise.
No text, letters, digits, signs or watermarks.

### slg-4

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The water drop and the salt crystal hug each other tightly on the desk, cheek to cheek, eyes closed with happiness; tiny sparkling salt grains and small water splashes around them. The scientist looks at them with a warm smile, his chin resting on his hand.
No text, letters, digits, signs or watermarks.

### slg-5

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The water drop and the salt crystal stand side by side on the desk in the centre, holding hands, and look straight at the viewer: the drop winks and waves, the crystal smiles broadly. The scientist has raised the glass of water as a toast to the viewer and looks at the viewer kindly.
No text, letters, digits, signs or watermarks.

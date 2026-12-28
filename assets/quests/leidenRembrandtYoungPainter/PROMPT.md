# Картинки для leiden-rembrandt-young-painter

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: акварель и гуашь с тонкой линией, без надписей, букв и цифр. Лейден около 1630 года: кирпич, вода каналов, серое небо, один тёплый свет. Обложка 1536x1024, 3:2. Важное не ставить в нижние 10%, запас сверху 15%. Портретного сходства не требовать.
Художник: невысокий, кудри до плеч, тёмный плащ, без бороды.

**Обложка.** Раннее утро, набережная у городской стены. Молодой художник спешит к лодке с огромным свёртком в холсте и оглядывается; на стене деревянная мельница, у неё старый мельник машет платком в облаке муки. Лодочник притопывает, на лучшем месте уже сидит собака.

**Сцена 1, `scene-master.png`** (к шагу 4-langebrug). Учитель размахивает руками, рассказывая об Италии, и опрокидывает синюю краску; мальчик не слушает и рисует.

**Сцена 2, `scene-student.png`** (к шагу 8-academie). Май 1620 года. Мальчик с тяжёлой книгой на мостике засмотрелся на баржу с бочками, два профессора оборачиваются.

**Финал.** Живая сцена, `scene.json` рядом с этим файлом: художник хочет стереть буквы, а отец-мельник оживает на портрете.

Do not show:
- any letters, monograms, signatures, numbers or dates;
- easels or any stand under a painting;
- lions or shields with keys;
- ears of wheat, grain, crowned coat of arms;
- a church, chapel, convent or a bell tower;
- a birthday stone, a school door with an inscription, a wall with a poem;
- the modern statue of the boy.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-master.png → шаг 4-langebrug
- art/scene-student.png → шаг 8-academie
- финал: живая сцена, `scene.json` рядом с этим файлом

## Точные промпты

### leiden-rembrandt-young-painter-cover

```text
PROMPT:
Watercolour and gouache storybook illustration with a fine lively ink line, Dutch grey-blue sky, warm brick and one golden light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Leiden, Holland, 1631, early morning at the edge of the old town. A short sturdy young painter of about twenty-two with a wild cloud of reddish-brown curls, no beard, a round nose, a dark cloak with paint stains hurries along the quay to a waiting passenger barge, hugging a flat painting wrapped in cloth, larger than himself, and looks back over his shoulder. On the brick town rampart behind him stands a wooden post windmill, the first golden light on its sails; at its foot an old miller in a white floury cap waves a cloth and a puff of flour hangs in the air like a cloud. The boatman impatiently taps his foot, a dog already sits on the best seat. Water, wet cobbles, gulls. Do not show anywhere: letters, monograms, signatures, numbers, dates; an easel or any stand under a painting; lions, shields, crowned coats of arms, keys; ears of wheat or grain; a church, a chapel, a bell tower, a convent; a door with an inscription, a memorial stone, a wall with a poem. No text, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### leiden-rembrandt-young-painter-scene-master

```text
PROMPT:
Watercolour and gouache storybook illustration with a fine lively ink line, Dutch grey-blue sky, warm brick and one golden light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Leiden, about 1621, a painter's workshop with a tall window, pots of paint, plaster heads on a shelf. An elderly master in a velvet cap passionately tells about Italy, waving both arms, drawing a volcano and palms in the air; his sleeve has just knocked over a pot of blue paint. A boy of fourteen with a wild cloud of reddish-brown curls does not listen at all: on the floor, tongue between his teeth, he quickly sketches the master's face on a sheet. The sheet is turned away from us. Do not show anywhere: letters, monograms, signatures, numbers, dates; an easel or any stand under a painting; lions, shields, crowned coats of arms, keys; ears of wheat or grain; a church, a chapel, a bell tower, a convent; a door with an inscription, a memorial stone, a wall with a poem. No text, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### leiden-rembrandt-young-painter-scene-student

```text
PROMPT:
Watercolour and gouache storybook illustration with a fine lively ink line, Dutch grey-blue sky, warm brick and one golden light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Leiden, May 1620, a green canal with a small arched bridge. A boy of thirteen with a wild cloud of reddish-brown curls and a huge new book under his arm has stopped on the bridge and stares, not at the book, but at a barge with beer barrels passing below; a fat boatman sleeps on the barrels with his mouth open. Two solemn professors in black gowns pass behind the boy and turn round disapprovingly. Lime trees, ordinary gabled brick houses, sun spots on the water. Do not show anywhere: letters, monograms, signatures, numbers, dates; an easel or any stand under a painting; lions, shields, crowned coats of arms, keys; ears of wheat or grain; a church, a chapel, a bell tower, a convent; a door with an inscription, a memorial stone, a wall with a poem. No text, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### lei-1

```text
PROMPT:
Watercolour and gouache storybook illustration with a fine lively ink line, Dutch grey-blue sky, warm brick and one golden light, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Amsterdam, 1632, evening, a painter's room with a tall window over a canal, ship masts and golden light outside. On the left half a short sturdy young painter of about twenty-two with a wild cloud of reddish-brown curls, no beard, a round nose, a dark cloak with paint stains kneels with a wet rag in his hand, about to wipe a lower corner of a large unframed portrait; he hesitates, biting his lip. The portrait stands on the right half of the picture, directly on the floor, leaning against the wall and a chair. It shows, waist-up and nearly life-size, a kind old miller with a white floury cap, a short grey beard and big hands, painted in warm browns; behind him in the painting a small wooden windmill under a grey sky. The old man is only a painting, motionless. Brushes, rags, a sleeping ginger cat on the floor. No easel. No text, letters or digits.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### lei-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The painted old miller has come alive: he leans out of the canvas to the waist, solid and warm, in a cloud of flour, and with his big hand holds the young painter by the wrist with the rag, eyebrows raised, half stern, half amused. The painter has jumped back on his heels, mouth open, curls on end. The cat has leapt up with an arched back, all white with flour. The painted windmill stays on the canvas behind the miller.
No text, letters, digits, signs or watermarks.
```

### lei-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The sails of the little windmill on the canvas are now turning fast and a real wind blows out of the painting: sheets of paper, rags and flour fly around the room, the curtain at the window billows. The painter has dropped the rag and hugs the old miller, who leans out of the canvas, around the neck, his eyes closed, laughing and nearly crying. The miller pats his back with a big hand, leaving a white floury print on the dark cloak. The cat chases a flying sheet of blank paper.
No text, letters, digits, signs or watermarks.
```

### lei-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The wind has died down, sheets of blank paper lie on the floor. The miller, leaning out of the canvas, with great tenderness dabs the tip of the painter's nose with a floury finger, and the nose is white. The painter squints at his own nose and laughs, a brush in his hand instead of the rag. The cat rubs against the miller's sleeve.
No text, letters, digits, signs or watermarks.
```

### lei-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The miller is back inside the canvas, a painting again, but he winks at the viewer and one hand is still raised in a farewell wave, a little flour falling from it onto the floor in front of the canvas. The young painter with a white floury nose sits on the floor beside the portrait, leaning his shoulder against it, and looks warmly straight at the viewer with a big smile, brush raised in greeting. The cat sleeps in his lap. Behind the window the last golden light over the canal and the masts.
No text, letters, digits, signs or watermarks.
```

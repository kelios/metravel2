# Картинки для szeged-after-flood

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: акварель и гуашь с тонкой линией, 3:2, без надписей, букв и цифр. Кирпичный красный, охра, холодный свет реки. Важное не ставить в нижние 10%, запас под кадр 16:9.
Герой: музейщик лет пятидесяти, худощавый, с усами, тёмный костюм в кирпичной пыли, планшет с бумагой и складная линейка. Портретного сходства не требовать.

**Обложка.** 1925 год, раннее утро, чердак старой церкви без крыши. В толстой стене открылось узкое древнее окно, сквозь него бьёт солнце. Музейщик стоит на балке с планшетом и смотрит на окно, внизу просыпаются крыши Сегеда и блестит Тиса. Что скрыто дальше в стене, не видно.

**Сцена 1, выкупленные находки** (к шагу 1-castle). 1881 год, двор разбираемой крепости. Строитель в сюртуке протягивает монеты рабочему, тот бережно держит резную каменную розетку. Рядом телега с кирпичом. Проёмов и арок в стенах не рисовать.

**Сцена 2, дом и река** (к шагу 5-reok). 1907 год, вечер после дождя. Инженер с зонтом смотрит на свой новый волнистый белый дом, мокрая площадь отражает фасад, будто дом стоит в тихой воде.

**Финал.** Закат на просторной площади. Из рассыпающейся поздней кладки, как из скорлупы, выходит маленькая старая башня с восьмигранным верхом. Музейщик на лесах заканчивает рисунок, над башней летят ласточки, вокруг стоит новый нарядный город. Число рядов окон не показывать: верх частью закрыт лесами.

**Нельзя рисовать (ответы):** надпись на фронтоне музея; арочные проёмы крепостной стены; каменную глыбу и рабочих у памятника Тисе; год на мостике; табличку со стрелкой; колонну под эркером Чёрного дома; три ряда окон башни целиком; решётку двери с годами.

Наводнение не изображать как приключение: без тонущих людей и без разрушенных домов крупным планом.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-finds.png → шаг 1-castle
- art/scene-house.png → шаг 5-reok
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### szeged-after-flood-cover

```text
PROMPT:
Watercolour and gouache storybook illustration with a fine lively ink line, brick red, ochre and the cold light of a river, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Szeged, Hungary, 1925, early morning, the attic of an old church whose roof has been taken off. In a very thick brick wall a single narrow ancient window has been uncovered, and a strong ray of sunlight bursts through it. A slim museum man of about fifty with a moustache, in a dark suit covered with brick dust, a drawing board and a folding ruler in his hands balances on a beam and stares at the window with his mouth open; his hat is just falling off. Two workers with pickaxes behind him have frozen, one is still chewing his bread. Below, the roofs of the waking city and the shining river. What else is hidden in the wall is not visible. Do not show anywhere: inscriptions on a pediment, arched openings in a fortress wall, a boulder moved by workers, a year, a plaque with an arrow, a column under a bay window, three rows of tower windows, a wrought-iron door. No drowning people, no ruined houses close up. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### szeged-after-flood-scene-finds

```text
PROMPT:
Watercolour and gouache storybook illustration with a fine lively ink line, brick red, ochre and the cold light of a river, large clear shapes, expressive faces, a touch of gentle humour, 3:2. 1881, the yard of a brick fortress being taken apart, warm dusty light. A kind stout builder in a frock coat empties his own purse into the palm of a worker with one hand and with the other already hugs a carved stone rosette like a baby. Behind him a line of grinning workers waits, each with a carved stone in his arms. A cart full of old bricks, a dog asleep on a stone lion paw. The remaining walls are plain, without openings. Do not show anywhere: inscriptions on a pediment, arched openings in a fortress wall, a boulder moved by workers, a year, a plaque with an arrow, a column under a bay window, three rows of tower windows, a wrought-iron door. No drowning people, no ruined houses close up. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### szeged-after-flood-scene-house

```text
PROMPT:
Watercolour and gouache storybook illustration with a fine lively ink line, brick red, ochre and the cold light of a river, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Szeged, 1907, evening after rain. An engineer in a bowler hat under an umbrella admires his new wavy white Art Nouveau corner house with blue irises on the walls and flowing balconies. The wet square reflects the whole facade, so that the house seems to stand in quiet water. A passing elderly woman lifts the hem of her skirt over the reflection as if it were real water and looks at the engineer reproachfully; he smiles. Do not show anywhere: inscriptions on a pediment, arched openings in a fortress wall, a boulder moved by workers, a year, a plaque with an arrow, a column under a bay window, three rows of tower windows, a wrought-iron door. No drowning people, no ruined houses close up. No text, letters, digits, logos, frames or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop.
```

### sze-1

```text
PROMPT:
Watercolour and gouache storybook illustration with a fine lively ink line, brick red, ochre and the cold light of a river, large clear shapes, expressive faces, a touch of gentle humour, 3:2. Szeged, Hungary, 1925, a wide square. On the right half of the picture stands a stout square church bell tower with later thick yellowish plastered masonry, partly surrounded by wooden scaffolding. A big foreman with rolled-up sleeves swings a pickaxe at it, three workers with shovels behind him on the far left. Between them and the tower a slim museum man of about fifty with a moustache, in a dark suit covered with brick dust, a drawing board and a folding ruler in his hands rushes in with one arm raised to stop them, coat flying, terribly worried. In the far background two huge new twin church towers under construction. Morning light. No text, letters or digits.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### sze-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The late yellowish masonry of the bell tower has cracked and is falling off like an eggshell; from inside peeks a much smaller, slender, very old red-brick tower with an octagonal upper part and a pointed roof. It is alive: two narrow windows have become sleepy blinking eyes, a small arched opening a yawning mouth. Dust in the air. The foreman has frozen with the pickaxe over his head, jaw dropped; the workers grab each other. The museum man has turned round to the tower, hands clasped in delight.
No text, letters, digits, signs or watermarks.
```

### sze-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The old masonry lies at the foot of the tower. The small living red-brick tower is wide awake now and looks down at the pickaxe in fright, leaning back a little. The museum man stands in front of it with his arms spread wide, shielding it with his body, chin raised, stern and brave, brick dust on his moustache. The foreman has lowered the pickaxe behind his back like a guilty schoolboy, the workers have taken off their caps.
No text, letters, digits, signs or watermarks.
```

### sze-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Everyone is friends now. The workers and the foreman on the scaffolding carefully lay red bricks back on the top of the small living tower and brush the dust off it; it squints with pleasure as if it were tickled. In the background the two huge twin towers of the new church are finished; the little tower looks up at them sideways with amused surprise. The museum man sits on a pile of bricks and draws it on his board, tongue between his teeth.
No text, letters, digits, signs or watermarks.
```

### sze-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Golden sunset over the wide clean square, no scaffolding, no workers. The small old living red-brick tower, neat and proud, stands beside the two huge towers and smiles warmly straight at the viewer, swallows fly around its pointed roof. The museum man, tired and happy, sits leaning his back against it as against an old friend and holds up his finished drawing board with a simple sketch of the tower.
No text, letters, digits, signs or watermarks.
```

### правка szc-2 (поверх первой версии картинки)

```text
Edit of the previous version of this picture, landscape 1536x1024.

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Remove the big church with two towers on the far bank completely; there are only low roofs and trees along the river under the same sunrise. Everything else stays exactly the same.
No text, letters, digits, signs or watermarks.
```

### правка szf-2 (поверх первой версии картинки)

```text
Edit of the previous version of this picture, landscape 1536x1024.

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
On the horizon across the river remove the golden spire, the golden dome and every other building; only a low green line of willows and poplars remains there. Everything else stays exactly the same.
No text, letters, digits, signs or watermarks.
```

### правка szh-2 (поверх первой версии картинки)

```text
Edit of the previous version of this picture, landscape 1536x1024.

This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
Remove the church with two tall brick towers on the right completely; in its place there is only the evening sky above low town roofs and trees. Everything else stays exactly the same.
No text, letters, digits, signs or watermarks.
```

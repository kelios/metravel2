# Картинки и финал: Сент-Огастин, камень против огня

Ниже первоначальный замысел. Что нарисовано на самом деле, см. «Готовые файлы» в конце.

## Общий стиль

Акварель и гуашь с тонкой тушевой линией, формат 3:2 с запасом под 16:9. Тёплый песочный камень, выгоревшее небо, зелень пальм сабаль. Без надписей, букв и цифр. Важное не ставить в нижние 10 % кадра. Людей показывать с достоинством, труд не приукрашивать.

Герой: губернатор Хосе де Суньига-и-Серда, 1702 год. Портрета нет, внешность придумана: худой мужчина за пятьдесят, седая бородка, тёмный испанский камзол, простая перевязь.

## Обложка

Ночь осады. На первом плане низкая стена крепости из ракушечного камня, видны створки. За стеной тёмный силуэт губернатора и нескольких горожан, вдали зарево над деревянным городом.

```text
PROMPT: Watercolor and gouache illustration with fine ink line, 3:2. Night, 1702, Spanish Florida. Foreground: a low thick fortress wall of pale coquina stone, tiny seashell fragments clearly visible in its surface. Behind the wall stands a lean Spanish governor in his fifties, short grey beard, dark plain coat, with a few townspeople in shawls beside him, seen from behind and in profile. Far away a small wooden town glows orange under smoke. Calm, serious mood, warm sand and deep blue palette. Keep key content out of the bottom 10 percent and leave side margins for a 16:9 crop. No text, letters, digits, logos, frames or watermarks. No flags with emblems, no gore.
```

## Сцена 1 (шаг `1-castillo-de-san-marcos`)

Стадо бежит в сухой ров, солдаты гонят его к крепости.

```text
PROMPT: Watercolor and gouache illustration with fine ink line, 3:2. Dawn, November 1702. Spanish soldiers on foot drive a herd of brown cattle along the dry moat of a low star-shaped coquina stone fortress. Dust, palmetto shrubs, families watching from the top of the wall. Warm sand, olive and pale blue palette. Dynamic but not violent. Keep key content out of the bottom 10 percent. No text, letters, digits, logos, frames or watermarks.
```

## Сцена 2 (шаг `8-aviles-street`)

Разрез улицы: сверху современный кирпич, ниже слои песка, ракушки, глины и углей.

```text
PROMPT: Watercolor and gouache cutaway illustration with fine ink line, 3:2. Cross-section of an old narrow Florida street: red brick paving on top, below it many thin layers of sand, crushed oyster shell, clay and dark charcoal, with a few pottery shards. An archaeologist in a straw hat kneels at the edge of the trench with a small brush, face turned to the layers. Balconied houses soft in the background. Keep key content out of the bottom 10 percent. No street arch, no sign, no text, letters, digits, logos, frames or watermarks.
```

## Финал: живая легенда

Пять рисованных поз Суньиги, реплики титрами. Жесты и слова придуманы: это сказка поверх фактов.

| Поза | Что происходит | Титры |
|---|---|---|
| 1 | Стоит на стене, смотрит на зарево | «Мой город был из дерева. Я видел, как он горит» |
| 2 | Прикладывает ладонь к ракушечной стене | «А эта стена из ракушек. Мы не знали, выдержит ли она» |
| 3 | Наклоняется к застрявшему в камне ядру | «Ядра вязли в ней день за днём» |
| 4 | Открывает ворота, за ними пепел и утро, выходят люди | «Домов не было. Люди были» |
| 5 | Оборачивается к зрителю, протягивает маленькую створку | «Найди ракушку в стене. С неё начался второй город. Доброй дороги!» |

```text
PROMPT: Character sheet, watercolor and gouache with fine ink line, five separate full-body poses of the same man on a plain light background: lean Spanish governor, early 1700s, in his fifties, short grey beard, dark plain coat, simple baldric, no weapon in hand. Pose 1: standing, looking into the distance, orange light on his face. Pose 2: palm resting on a pale shell-stone wall. Pose 3: bending toward an iron ball stuck in the wall. Pose 4: pushing open a heavy wooden gate. Pose 5: facing the viewer, smiling slightly, offering a tiny seashell on his open palm. Same face, clothes and proportions in every pose. No text, letters, digits, logos, frames or watermarks.
```

## Не показывать нигде (ответы шагов)

- цепь и якорь на деревянной школе;
- таблички дома Аверо, греческие флаги и кресты;
- фасад собора с колоколами;
- циркуль и угольник, плиту обелиска;
- арку Авилес, герб, корабль;
- памятник Менендесу, шпагу или меч крупно;
- львов, львиные морды, ворота колледжа.

## Готовые файлы

Окончательные промпты лежат в `art/prompts/<имя>.txt`. Рисовал image_gen, 1536×1024.

- `art/cover.png`
- `art/f1.png`
- `art/f2.png`
- `art/f3.png`
- `art/f4.png`
- `art/f5.png`
- `art/scene-cattle.png`
- `art/scene-dig.png`

Финал: `finale/st-augustine-shell-stone-ru.mp4` (титры), `finale/st-augustine-shell-stone-clean.mp4` (без титров, для других языков), `finale/st-augustine-shell-stone-poster.jpg`. Такты: `finale.json`.

| Кадр | Кто | Титр |
| --- | --- | --- |
| f1 | Плотник, 1702 год | Крепость из ракушек? Серьёзно? |
| f1 | Губернатор | Тише. Она держится. |
| f2 | Солдат | Ядро застряло! |
| f2 | Губернатор | Оставь. Пригодится. |
| f3 | Пастух | Потерпи. Осада. |
| f3 | Корова | Му. |
| f4 | Плотник, 1703 год | Опять из дерева? Нет уж. Несите ракушки. |
| f5 | Губернатор | Найдёшь в стене ракушку – передавай привет. |

Жесты и реплики придуманы, это сказка поверх фактов из `research.md`.

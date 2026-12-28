# Картинки для lahojsk-lost-museum

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: акварель и гуашь с тонкой линией, 3:2, без надписей, букв и цифр. Белорусские холмы, вода, серо-зелёный и охра, один тёплый огонь. Важное не ставить в нижние 10%, запас под кадр 16:9.
Константин: граф за пятьдесят, худощавый, седеющий, тёмный сюртук, маленькие очки. Евстафий моложе, русые волосы. Портретного сходства не требовать.

**Обложка.** Раннее весеннее утро 1909 года. От белого классического дворца на холме уезжают подводы с закрытыми деревянными ящиками, ящиков ровно девять. Дорога спускается к реке, над водой туман. На крыльце маленькая фигура молодого графа со спины, в окнах первого этажа гаснет свет.
Ящики заколочены, содержимого не видно, ярлыков нет. Это загадка квеста.

**Сцена 1, графы с лопатами** (к шагу 0-rod). Лето 1837 года, опушка и пологий курган. Два молодых графа в рубашках с закатанными рукавами копают рядом с деревенскими помощниками, один бережно поднимает бронзовое украшение. Костей и черепов нет.

**Сцена 2, холодные залы** (к шагу 7-ruiny). Зима, запертый зал дворца: рыцарский доспех, витрина с монетами, портреты в тени, иней на окне. Хозяин в шубе уже ведёт гостей к выходу, пар от дыхания. На полу у стены стоит накрытая холстом стопка, что под ней, не видно.

**Финал.** Вечер, 1858 год, мастерская во дворце. Константин у лампы подносит к глазам свежий оттиск с простой фигурой святого, рядом мастер у печатного станка, на столе светится медная доска. За окном парк и дворцовый двор. Только эта картинка может показать доску, оттиск и станок: её видят после разгадки.

**Не показывать на обложке и в сценах** (разгадка): медные доски, резец, печатный станок, оттиски, краску, листы с картинками, зеркальные буквы.

**Не показывать нигде** (ответы шагов): свиток на граните; белый костёл с окном-крестом; табличку на глыбах у родника; белую колокольню с круглым окном; солнечные часы; горбатый арочный мостик и арки в парке; валунный низ стены дворца. Дворец рисовать целым, цоколь закрыт кустами или туманом.
Не показывать также могилы, военные памятники, современные вывески.

## Готовые файлы (27.12.2026)

- art/cover.png → обложка
- art/scene-kurgan.png → шаг 0-rod
- art/scene-cold-halls.png → шаг 7-ruiny
- финал: живая сцена, `scene.json` рядом с этим файлом; замысел финала выше заменён живой сценой

## Точные промпты

### lahojsk-lost-museum-cover

```text
PROMPT:
Watercolour and gouache with a fine ink line. Muted grey-green and ochre, one warm light. Belarusian lands in the 19th century, Lahojsk: low wooded hills, a small winding river, a white two-storey classical manor palace with a columned portico on a hill above an old park.

Early spring morning in 1909, last patches of snow, mist over the river. From the white palace on the hill three simple horse-drawn wooden carts go down a dirt road towards the viewer. On the carts stand nailed-up plain wooden crates of different sizes, exactly NINE crates in total, three on each cart, all closed, nothing on them. The drivers walk beside the horses in long grey coats. On the porch far behind stands the small figure of a young count seen from behind the columns, one lamp glows warmly in a ground-floor window. Quiet farewell and a riddle: what is in the crates must stay unknown.

Do not show: copper plates, engraving tools, a printing press, prints, ink, sheets with pictures, mirrored letters; a scroll carved in granite; a church or a bell tower; a round or cross-shaped window; a sundial; an arched bridge; boulders at the foot of a wall; graves; weapons in use; modern signs. No text, letters, digits, labels, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### lahojsk-lost-museum-scene-kurgan

```text
PROMPT:
Watercolour and gouache with a fine ink line. Muted grey-green and ochre, one warm light. Belarusian lands in the 19th century, Lahojsk: low wooded hills, a small winding river, a white two-storey classical manor palace with a columned portico on a hill above an old park.

Summer of 1837, edge of a pine wood and a low gently sloping ancient mound with a shallow, neat excavation trench. Two young noblemen, brothers, in white shirts with rolled-up sleeves dig with spades side by side with three village helpers in linen clothes. The elder, dark-haired, leans on his spade and wipes his forehead; the younger, fair-haired, kneels and carefully lifts a small bronze round brooch on his palm, everyone leans in with curiosity. Joy of discovery, warm sun, wild flowers. No bones, no skulls.

Do not show: copper plates, engraving tools, a printing press, prints, ink, sheets with pictures, mirrored letters; a scroll carved in granite; a church or a bell tower; a round or cross-shaped window; a sundial; an arched bridge; boulders at the foot of a wall; graves; weapons in use; modern signs. No text, letters, digits, labels, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### lahojsk-lost-museum-scene-cold-halls

```text
PROMPT:
Watercolour and gouache with a fine ink line. Muted grey-green and ochre, one warm light. Belarusian lands in the 19th century, Lahojsk: low wooded hills, a small winding river, a white two-storey classical manor palace with a columned portico on a hill above an old park.

Winter, a large unheated hall of a manor museum, blue cold daylight, frost on the tall rectangular windows. A knight's suit of armour, a glass case with coins, family portraits in shadow on the walls. The owner, a stout bored nobleman of forty in a heavy fur coat, already ushers two shivering visitors out of the hall towards a door with warm light, breath steams in the air. One visitor looks back with regret. By the wall on the floor stands a flat stack fully covered with a grey canvas; what is under it cannot be seen.

Do not show: copper plates, engraving tools, a printing press, prints, ink, sheets with pictures, mirrored letters; a scroll carved in granite; a church or a bell tower; a round or cross-shaped window; a sundial; an arched bridge; boulders at the foot of a wall; graves; weapons in use; modern signs. No text, letters, digits, labels, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.
```

### loh-1

```text
PROMPT:
Watercolour and gouache with a fine ink line. Muted grey-green and ochre, one warm light. Belarusian lands in the 19th century, Lahojsk: low wooded hills, a small winding river, a white two-storey classical manor palace with a columned portico on a hill above an old park.
Hero: Count Konstanty, a lean man a little over fifty, greying hair and short side whiskers, small round spectacles, a plain dark frock coat, a dark neck scarf; kind, slightly tired eyes.

Evening of 1858 in a small workshop inside the manor palace, seen straight on, stage-like. A long wooden workbench runs across the picture. In the centre on the bench stands upright a rectangular reddish copper engraving plate, portrait format, as tall as the count's torso, with an engraved ornamental frame of leaves and a gentle painterly human face engraved into the metal in its middle: it is alive, dull, scratched and sad, eyes lowered. To the left of it on the bench stands an ordinary round copper saucepan. On the right behind the bench stands the count, waist up, large, a cloth in his hand, looking at the plate with sympathy. On the far left in the background a wooden hand printing press with a big spoked wheel, and beside it a young craftsman in an apron, smaller. Behind them a tall window with the dark blue evening park. An oil lamp gives warm light.
This is the first frame of an animated scene with a locked camera: a clear stage-like composition, figures large and well separated from each other, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### loh-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The count has bent down to the plate and gently wipes its corner with the cloth. The plate has become clean and shines with warm copper light; its face has raised its eyes to him, surprised and hopeful. The craftsman has moved the saucepan away: there is no saucepan on the bench any more, he holds it behind his back with a guilty smile.
No text, letters, digits, signs or watermarks.
```

### loh-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The craftsman and the count together hold up by its upper corners a large fresh sheet of cream paper to the left of the plate. On the paper is printed in dark ink the very same face with the same frame of leaves, laughing. The plate on the bench has turned to the sheet and laughs in amazement, mouth open. The faces of the count and the craftsman are lit with joy.
No text, letters, digits, signs or watermarks.
```

### loh-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The tall window is wide open. A long flock of many cream paper sheets, like birds, flies from the workshop out of the window into the evening sky over the park, each sheet has the same small printed smiling face. The count stands beside the plate with one hand resting on its top edge, both look after the flying sheets; the plate is moved and a little wistful. The craftsman waves goodbye with his cap.
No text, letters, digits, signs or watermarks.
```

### loh-5

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The window is closed again, first stars outside, no flying sheets. The plate stands in the centre, shining warmly, looks straight at the viewer and winks with a kind smile. The count stands right beside it with one hand on its edge and also looks at the viewer in a friendly way over his spectacles. The craftsman has put flowers into the copper saucepan and set it on the left end of the bench.
No text, letters, digits, signs or watermarks.
```

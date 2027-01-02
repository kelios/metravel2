# Картинки для stavanger-harbour-time

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Общее: акварель и гуашь с тонкой линией, 3:2, без надписей, букв и цифр. Белые деревянные дома, черепичные крыши, серо-синяя гавань, после дождя выглянуло солнце. Важное не ставить в нижние 10 %, запас под кадр 16:9.

Александер Хьелланн: на обложке и в позе 3 крупный мужчина 42 лет, в сцене юбилея ему 40, в сцене побега 29, там он моложе и стройнее. Усы, живой насмешливый взгляд, сюртук конца XIX века, голова непокрыта. Портретного сходства не требовать. В последней позе он лёгкая полупрозрачная тень, весёлая.

**Обложка.** 1891 год, рыночная площадь у гавани. Новый бургомистр сидит за столом прямо среди рыбных прилавков, в одной руке гусиное перо, другой прижимает растущую гору бумаг. Купчиха с сельдью, учитель с указкой и пастор вытягивают шеи: про кого он пишет? Памятника и собора в кадре нет.

**Сцена 1, побег** (к шагу 1-iddis). Май 1878 года, двор кирпичного завода на рассвете. Хьелланн, молодой и стройный, ему 29 лет, на цыпочках тащит чемодан, из-под крышки торчат рукописи, рабочий у печи молча приподнимает кружку.

**Сцена 2, юбилей** (к шагу 10-lake-boy). 18 февраля 1889 года. Хьелланн с тортом ждёт у окна, почтальон проходит мимо с пустой сумкой. За окном тихое зимнее озеро. Скульптуры в парке нет: её тогда не было.

## Финал: живая легенда, пять поз

Рисованные позы, камера неподвижна, реплики идут титрами при монтаже, на самих рисунках букв нет.

| Поза | Что происходит | Реплики (титры) |
| --- | --- | --- |
| 1. 1883 год, книжная лавка | Торговец двумя пальцами отодвигает книгу, за его спиной покупатели читают её тайком | Торговец: «Мы такого не держим!» Покупатель: «А второй том когда?» |
| 2. 1885 год, парламент | Пастор-депутат гремит с трибуны, секретарь складывает шары в две кучки | Пастор: «Ни кроны!» Секретарь: «Шестьдесят против сорока девяти» |
| 3. 1891 год, кабинет | Хьелланн за столом бургомистра, курьер вносит третью стопку | Хьелланн: «Я просил жалованье». Курьер: «Это к нему прилагается» |
| 4. 6 мая 1928 года, площадь | Толпа вокруг фигуры, целиком укрытой флагом | Дама: «Он нас так ругал!» Господин: «Зато теперь молчит» |
| 5. Вечер, наши дни | Тень Хьелланна присела на ступени рядом с гостем, вокруг чайки | Хьелланн: «Долго здесь жить опасно. А в гости приезжай ещё» |

Напутствие: последняя реплика, титр держать дольше остальных.
Жесты и реплики придуманы, это сказка поверх фактов. Настоящие: отказ книготорговцев брать «Яд», счёт 60:49, флаг при открытии, шутка об опасности долгой жизни в Ставангере.

**Не показывать на обложке и в сценах** (разгадка): открытый памятник Хьелланну, кто назначил бургомистра, пустые телеграммы раньше шага 10.

**Не показывать нигде** (ответы шагов): буквы, шрифт и алфавит на стекле музея; уток и утят у бронзового мальчика и живых уток на озере; часы и циферблат на соборе; шест сторожа с шипастой звездой или шаром, булаву, моргенштерн; число 1850 и плиту над дверью башни; цилиндр и любую другую шляпу на Хьелланне.
Не показывать также фигуры Broken Column, вывески, машины, нефтяную платформу.

## Готовые файлы

Рисовал image_gen, 1536×1024. Точные тексты для генератора:

**Обложка, `art/cover.png`**

```text
Use case: обложка квеста, 3:2
Asset type: illustration
Watercolour and gouache storybook history illustration with a fine lively ink line, white wooden houses with tiled roofs, a grey-blue Norwegian harbour, sun after rain, large clear shapes, expressive faces, gentle humour, landscape 3:2. 1891, a fish market square by the harbour. The writer Kielland (a big stout man of about forty, bare-headed, thick wavy brown hair, a big moustache, a lively mocking look, a late 19th century dark frock coat, light waistcoat, bow tie) sits at an office desk placed right in the middle of the fish stalls and writes with a goose quill in one hand; with the other hand he presses down a huge growing pile of papers that is about to topple. Behind his shoulders a plump market woman holding a herring, a thin schoolteacher with a pointer and a stern pastor in a black gown and white ruff collar crane their necks to see whom he writes about. A seagull stands on the pile of papers. Do not show anywhere: a statue on a pedestal, letters or an alphabet on glass, ducks, any clock or dial, a pole with a spiked star or a ball, a spiked mace, a stone tower, any hat or headgear on the man with the moustache, cars, oil platforms, shop signs. No text, letters, digits, signs, logos, frames or watermarks; books have blank covers and written pages show only illegible faint lines.
```

**Сцена 1, `art/scene-escape.png`.** Правка первого варианта картинки, где Хьелланн вышел слишком старым. Сначала первый вариант, затем правка.

```text
REF: .codex-temp/s39-cities-next/stavanger-harbour-time/art/cover.png
Watercolour and gouache storybook history illustration with a fine lively ink line, white wooden houses with tiled roofs, a grey-blue Norwegian harbour, sun after rain, large clear shapes, expressive faces, gentle humour, landscape 3:2. May 1878, dawn in the yard of a brickworks with stacks of red bricks and a brick kiln. A younger, slimmer version of the writer Kielland (a big stout man of about forty, bare-headed, thick wavy brown hair, a big moustache, a lively mocking look, a late 19th century dark frock coat, light waistcoat, bow tie) tiptoes across the yard with a bulging suitcase, manuscript sheets stick out from under its lid, his finger on his lips. A workman sitting by the warm kiln silently raises his mug to him with an understanding smile. Do not show anywhere: a statue on a pedestal, letters or an alphabet on glass, ducks, any clock or dial, a pole with a spiked star or a ball, a spiked mace, a stone tower, any hat or headgear on the man with the moustache, cars, oil platforms, shop signs. No text, letters, digits, signs, logos, frames or watermarks; books have blank covers and written pages show only illegible faint lines.
```

```text
Use case: сцена к шагу 1-iddis
Asset type: illustration, edit
Edit this picture. Keep the composition, the pose, the suitcase, the workman, the kiln, painting technique, light, colours and everything else exactly the same. Change ONLY the tiptoeing man: he becomes clearly younger and slimmer, a slender man of twenty-nine with a smooth youthful face, the same thick wavy brown hair and a small neat young moustache, no double chin, the same dark coat now fitting a slim figure, bare-headed. No text, letters, digits, signs, logos or watermarks.
```

**Сцена 2, `art/scene-jubilee.png`.** Образец стиля и героя: `art/cover.png`.

```text
Use case: сцена к шагу 10-lake-boy
Asset type: illustration, reference cover.png
Watercolour and gouache storybook history illustration with a fine lively ink line, white wooden houses with tiled roofs, a grey-blue Norwegian harbour, sun after rain, large clear shapes, expressive faces, gentle humour, landscape 3:2. 18 February 1889, a cosy room. The writer Kielland (a big stout man of about forty, bare-headed, thick wavy brown hair, a big moustache, a lively mocking look, a late 19th century dark frock coat, light waistcoat, bow tie) stands at the window with a birthday cake on a plate and a hopeful face going sour; outside, a postman walks past in the snow, cheerfully showing his empty bag turned inside out. Beyond him a quiet frozen lake with bare trees and white houses, no birds and no sculptures. Do not show anywhere: a statue on a pedestal, letters or an alphabet on glass, ducks, any clock or dial, a pole with a spiked star or a ball, a spiked mace, a stone tower, any hat or headgear on the man with the moustache, cars, oil platforms, shop signs. No text, letters, digits, signs, logos, frames or watermarks; books have blank covers and written pages show only illegible faint lines.
```

- `art/cover.png`
- `art/f1.png`
- `art/f2.png`
- `art/f3.png`
- `art/f4.png`
- `art/f5.png`
- `art/scene-escape.png`
- `art/scene-jubilee.png`

Финал: `finale/stavanger-harbour-time-ru.mp4` (титры), `finale/stavanger-harbour-time-clean.mp4` (без титров, для других языков), `finale/stavanger-harbour-time-poster.jpg`. Такты: `finale.json`.

| Кадр | Кто | Титр |
| --- | --- | --- |
| f1 | Книготорговец, 1883 год | Мы такого не держим! |
| f1 | Покупатель | А второй том когда? |
| f2 | Пастор, 1885 год | Ни кроны! |
| f2 | Секретарь | Шестьдесят против сорока девяти. |
| f3 | Хьелланн, 1891 год | Я просил жалованье. |
| f3 | Курьер | Это к нему прилагается. |
| f4 | Дама, 1928 год | Он нас так ругал! |
| f4 | Господин | Зато теперь молчит. |
| f5 | Хьелланн | Долго здесь жить опасно. А в гости приезжай ещё. |

В сцене побега Хьелланну 29 лет, поэтому он моложе и стройнее, чем на обложке.

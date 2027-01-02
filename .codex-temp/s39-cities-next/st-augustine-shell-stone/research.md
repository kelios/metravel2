# Сент-Огастин, Флорида: исследование

Собрано 28.12.2026. Вердикт отсева: складывается. 7 проверяемых обязательных точек, у каждой два снимка разных авторов, один от 2020 года.

## quest_id и адрес города

- В задании `st-augustine-shell-stone`. По `utils/questCityAlias.js` он даёт адрес `/quests/st`, гейт alias красный.
- Утверждён координатором и стоит в данных `saint-augustine-shell-stone`: адрес `/quests/saint-augustine`, гейт зелёный. Имена файлов и папки оставлены как в задании.
- С продом и sitemap адрес не сверялся (гейты шли с `--offline`).

## Сюжет

Вопрос: город основан в 1565 году, почему от построенного до 1702 года осталась одна крепость и чему научился второй город. Реальное событие: осада 1702 года, губернатор Хосе де Суньига-и-Серда против Джеймса Мура. Сквозной герой: кокина, камень из ракушек.

| Шаг | Что меняет в ответе |
|---|---|
| 1 Крепость | город сгорел, люди пересидели за стенами |
| 2 Ворота | почему стены выдержали: камень сминается |
| 3 Школа | дерево без страховки не держится |
| 4 Дом Аверо | камень перешёл в жилые дома и пережил смену хозяев |
| 6 Собор | каменные стены прошли проверку пожаром 1887 года |
| 7 Обелиск | камень пережил и приказ о сносе |
| 8 Авилес | первый город лежит под мостовой |
| 9 Менендес | почему первый город строили не из камня |
| 10 Флаглер | ракушка в бетоне; «лев» договаривает имя отеля |

## Ответы и снимки

Все файлы с Wikimedia Commons, адрес: `https://commons.wikimedia.org/wiki/File:<имя>`.

| Шаг | Ответ | Снимок 1 | Снимок 2 |
|---|---|---|---|
| 3 | цепь | `Oldest_Wooden_Schoolhouse,_St._Augustine_02.jpg`, Kiran891, 14.03.2023 | `Oldest_Wooden_Schoolhouse_-_54030923484.png`, conboslice101, 29.09.2024 |
| 4 | греки | `Avero_House_plaque,_St._Augustine.jpg`, Kiran891, 14.03.2023 | `St_Aug_Avero_House_plaque01.jpg`, Ebyabe, 26.04.2008 |
| 6 | 4 (принимается 3–5) | `Cathedral_Basilica_of_St._Augustine_(2023).jpg`, Kiran891, 14.03.2023 | `St._Augustine_Cathedral_(St._Augustine,_Florida)_-_upper_facade.jpg`, Nheyob, 19.11.2017 |
| 7 | циркуль, угольник | `Constitution_of_1812_monument_plaque,_St._Augustine.jpg`, Kiran891, 14.03.2023 | `St_Aug_Plaza_DLC_const_mem_part01.jpg`, Ebyabe, 28.04.2012 |
| 8 | корабль (цепь тоже засчитана) | `Aviles_Street_gate_arch,_seen_from_the_north,_St._Augustine.jpg`, Kiran891, 14.03.2023 | `Aviles_St_entrance,_St._Augustine._FL.jpg`, Ebyabe, 2.04.2011 |
| 9 | шпага, меч | `Alcazar_Hotel,_St._Augustine,_FL,_US_(107).jpg`, Bubba73, 8.05.2022 | `Pedro_Menéndez_de_Avilés_Statue.jpg`, Upstateherd, 30.05.2019 |
| 10 | лев | `Henry_Flagler_statue_at_Ponce_de_León_Hotel.jpg`, Kiran891, 14.03.2023 | `Henry_M._Flagler_statue_(Flagler_College)_001.jpg`, Leonard J. DeFrancisci, 29.12.2008 |

Третий снимок собора: conboslice101, 22.09.2024. Имена, авторы и даты сверены с сохранёнными страницами файлов (`tmp/fp/`).

Шаги 1 и 2 — свободный ответ. Год 1808 на табличке ворот читается только на снимке Ebyabe 2.04.2011 (`St_Aug_City_Gates_plaque01.jpg`); на снимках w_lemay 29.12.2020 табличка на месте, но текст не разобрать. Поэтому вопроса о годе нет.

## Маршрут

Граф пеших линий по выгрузке OSM (база 21.12.2026), `tmp/route.py`. Всего 1,30 км.

| Перегон | Метры |
|---|---|
| крепость → ворота | 128 |
| ворота → школа | 31 |
| школа → дом Аверо | 121 |
| дом Аверо → Columbia | 185 |
| Columbia → собор | 297 |
| собор → обелиск | 57 |
| обелиск → арка Авилес | 75 |
| арка → Менендес | 301 |
| Менендес → Флаглер | 105 |

Без перекуса линия идёт по той же St George Street, крюк — угол квартала. Самый длинный перегон 301 м. Длину посчитал граф OSM; серверный маршрут сайта не вызывался, перед публикацией сверить число во вступлении.

Переходы: у крепости светофор с кнопкой (n100220234), King Street у St George Street — светофор (n13472639110, n13472639109), у Aviles — разметка без светофора (n13472645911), King и Cordova — светофор (n13472639149, n13472639150).

| Точка | OSM или источник координат |
|---|---|
| Крепость, вид с тротуара | восточный тротуар South Castillo Drive, n1554993168; сама крепость relation 1972715 |
| Ворота | геометка снимков w_lemay, 29.89777,-81.31361 |
| Школа | way 229082770 |
| Дом Аверо | way 653820308, часовня n6249981754 |
| Columbia | way 229078395 |
| Собор | way 364783908 |
| Обелиск | n3688278839 |
| Арка Авилес | угол Aviles и King, оценка ±15 м |
| Менендес | 29.8918,-81.3142 перед северным фасадом: Waymarking WM9WRD даёт N 29° 53.500 W 81° 18.848, https://www.waymarking.com/waymarks/WM9WRD_Don_Pedro_Menndez_de_Avils_St_Augustine_Florida_USA ; вторая отметка HM2FW9 (29° 53.509, 81° 18.853) взята из рецензии, на странице не нашлась |
| Флаглер | n3755277504 |

## Факты и источники

- Осада 1702 года, около 1500 жителей в форте, 163 головы скота, сожжённый город: NPS, https://www.nps.gov/casa/learn/historyculture/the-siege-of-1702.htm ; Wikipedia, Siege of St. Augustine (1702). Срок: 8 ноября – 30 декабря, 52 дня.
- Обе стороны жгли город: 25 ноября ради линий огня, остаток сожгли люди Дэниела при отходе. NPS, The Siege of 1702 (адрес выше). Солдаты смотрели, как горят их дома: NPS, https://www.nps.gov/places/000/engulfed-in-flames-wayside.htm (по выдаче).
- Суньига позже губернатор Картахены: Wikipedia, один источник. Слово «повысили» из финала убрано.
- Девять деревянных фортов, 1672–1695, гуале, тимукуа, апалачи, каторжники, порабощённые африканцы, каменотёс Андрес, 16 лет: NPS, https://www.nps.gov/casa/learn/historyculture/who-built-the-castillo.htm
- Кокина, стены в среднем 12 футов, ядра отскакивали или входили на несколько дюймов: NPS, https://home.nps.gov/casa/learn/historyculture/coquina-the-rock-that-saved-st-augustine.htm
- Из построек до 1702 года остался форт: NPS, St. Augustine Town Plan Historic District. На улице Авилес вывеска дома О'Рейли обещает «c1691»; это дата с вывески музея, подтверждения не найдено.
- Ворота 1739 и 1808: табличка (снимок Ebyabe 2011) и подпись w_lemay.
- Школа: 1716, цепь 1937, совместный класс с 1788 года, учитель на втором этаже, отдельная кухня от жара и пожара — Wikipedia, https://en.wikipedia.org/wiki/Oldest_Wooden_School_House . Усадьба менорканца Хуана Генополи и «конец XVIII века» — сайт музея, https://oldestwoodenschoolhouse.com/ .
- Дом Аверо: обе таблички на стене; Florida Museum, https://www.floridamuseum.ufl.edu/staugustine/timeline/criollas-soldiers/ . Тернбулл — шотландский врач: NPS, https://www.nps.gov/foma/learn/historyculture/menorcans.htm . Там же: среди переселенцев были менорканцы, итальянцы и греки. Табличка пишет «after ten difficult years», по датам 1768–1777 выходит девять, поэтому в тексте «почти десять».
- Собор: NPS, https://www.nps.gov/articles/000/cathedral-of-st-augustine-fl.htm ; Wikipedia; городская табличка (снимок Farragutful 10.01.2024). Год старшего колокола спорный: 1689 — https://historiccity.com/?p=35907 и https://ncregister.com/features/old-world-meets-new-world-a-visit-to-the-cathedral-basilica-of-st-augustine ; 1680 — https://fcit.usf.edu/FLorIDA/3d/staugbuild/staugbuild22.htm ; 1682 — Wikipedia; 1632 — Florida Memory по выдаче, страница ответила 403. NPS: «из прежней церкви», без года. Все чтения раньше 1702 года. Часовня больницы до 1763 года: NPS.
- Плиту сняли, спрятали и вернули: https://historiccity.com/?p=2027 (1818) и https://historiccity.com/?p=25434 (1820); номинация в Национальный реестр, https://npgallery.nps.gov/GetAsset/68758f80-8202-4bbc-98d9-2de514693061/ (1815 и 1820, по выдаче). Год возврата в тексте не назван.
- Обелиск: инфощит (снимки Jmelloni252 24.10.2020, Michael Rivera 3.07.2014). Знак на восточной стороне и запрет масонства: https://historiccity.com/?p=2027
- Памятник участникам протестов: Wikipedia, St. Augustine Foot Soldiers Monument, открыт 14.05.2011.
- Авилес, 13 поверхностей, план по указу 1573 года, раскопки 2010 года: https://historiccity.com/2010/staugustine/news/excavation-provides-clues-to-aviles-street-history-3583 . Герб Авилеса (корабль, цепь, башни): heraldry-wiki, amadisofgaul.blogspot.com, по поисковой выдаче.
- Менендес: Wikipedia (Менендес, St. Augustine). Дар Авилеса, 8.09.1972: hmdb и Historic City News по выдаче. Кокина в постаменте — по виду блоков на снимке Upstateherd, письменного источника нет.
- Отель: табличка штата «Ponce de Leon Hotel» (снимок Kiran891 2023), Wikipedia. Вилла Сорайда как образец: Wikipedia. Раковины в нишах над аркой: снимки Kiran891 2023 и DeFrancisci 2008.

## Главные места

В маршруте: Кастильо, ворота, St George Street, школа, собор, площадь, Авилес, Лайтнер, Флаглер. Названы попутно: Хименес-Фатио, вилла Сорайда, памятник участникам протестов. Не включены: мост со львами (львы увезены до декабря 2028), набережная (стройка), маяк и Fountain of Youth (далеко от линии), Дом правительства (нет пары снимков с 2020 года).

## Часы и стройки

- Крепость: https://www.nps.gov/casa/planyourvisit/hours.htm , 15 долларов. Стена у форта: с 27.07.2026 около 18 месяцев, вход сохраняется, часть лужайки закрыта: https://www.nps.gov/casa/learn/news/seawall-construction-project-begins-in-july.htm . Точка 1 стоит на тротуаре у дороги, к западу от крепости, вдали от стройки.
- Лайтнер: https://lightnermuseum.org/hours-admission/ , 9–17, вход до 16, 20 долларов (по выдаче официальной страницы).
- Columbia: https://columbiarestaurant.com/historic-district-st-augustine , ежедневно 11–22. Блюда: официальное меню сети и AAA; меню именно этого зала не открывалось. Отзывы Google поиск не показал; OpenTable: 4,6 при почти 15 тысячах отзывов (по выдаче), https://www.opentable.com/columbia-restaurant-st-augustine .
- The Bunnery из первых кандидатов закрылась навсегда (visitstaugustine.com).
- Ремонт Spanish Street отдельно не проверялся, маршрут по ней не идёт.

## Правки по quality-review-1

Внесены все обязательные правки текста и словарей и все желательные. Отличие от рецензии одно: год колокола не убран, а подан как спор (1632–1689), потому что рецензия допускает оба варианта, а любой год раньше осады. Отзывы Google добыть не удалось, взята OpenTable. PROMPT.md не менялся: колокола и плиты в сценах нет. Растры готовит координатор.

## Дополнение к источникам

Совместный класс и учитель наверху в деревянной школе известны только из статьи Wikipedia, второго независимого источника нет.

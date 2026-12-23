import { achievementCatalogLabel } from '@/utils/achievementCatalogLabel'
import { getActiveLocale } from '@/i18n'
import { achievementCatalog } from '@/i18n/achievementCatalog'

jest.mock('@/i18n', () => ({ getActiveLocale: jest.fn() }))

const activeLocale = jest.mocked(getActiveLocale)

describe('achievement catalog UI labels (#3712)', () => {
  it('localizes Polish stock titles, progression copy and character gear', () => {
    activeLocale.mockReturnValue('pl')
    expect(achievementCatalogLabel('Эксперт')).toBe('Ekspert')
    expect(achievementCatalogLabel('Читайте маршруты и сохраняйте понравившиеся путешествия.'))
      .toBe('Czytaj opisy tras i zapisuj podróże, które Ci się podobają.')
    expect(achievementCatalogLabel('Ошейник')).toBe('Obroża')
  })

  it('preserves every exact previously reviewed PL/EN/BE/UK label and fallback', () => {
    // Independent frozen fixture from the pre-consolidation two catalogs.
    const expected = [
      ["Новичок", ["Nowicjusz", "Beginner", "Пачатковец", "Новачок"]],
      ["Путешественник", ["Podróżnik", "Traveler", "Падарожнік", "Мандрівник"]],
      ["Исследователь", ["Odkrywca", "Explorer", "Даследчык", "Дослідник"]],
      ["Проводник", ["Przewodnik", "Guide", "Правадыр", "Провідник"]],
      ["Эксперт", ["Ekspert", "Expert", "Эксперт", "Експерт"]],
      ["Легенда", ["Legenda", "Legend", "Легенда", "Легенда"]],
      ["Участник", ["Uczestnik", "Participant", "Удзельнік", "Учасник"]],
      ["Автор", ["Autor", "Author", "Аўтар", "Автор"]],
      ["Читатель", ["Czytelnik", "Reader", "Чытач", "Читач"]],
      ["Собачья", ["Psia", "Dog", "Сабачая", "Собача"]],
      ["Кабанья", ["Dzików", "Boar", "Кабаніная", "Кабаняча"]],
      ["Лисья", ["Lisia", "Fox", "Лісіная", "Лисяча"]],
      ["Птичья", ["Ptasia", "Bird", "Птушыная", "Пташина"]],
      ["Щенок", ["Szczeniak", "Puppy", "Шчанюк", "Цуценя"]],
      ["Следопыт стаи", ["Tropiciel stada", "Pack tracker", "Следапыт зграі", "Слідопит зграї"]],
      ["Надёжный спутник", ["Niezawodny towarzysz", "Reliable companion", "Надзейны спадарожнік", "Надійний супутник"]],
      ["Вожак маршрута", ["Przewodnik stada", "Route leader", "Важак маршруту", "Ватажок маршруту"]],
      ["Легенда стаи", ["Legenda stada", "Pack legend", "Легенда зграі", "Легенда зграї"]],
      ["Кабанёнок", ["Warchlak", "Piglet", "Кабанчык", "Кабанчик"]],
      ["Тропоруб", ["Przecierający szlaki", "Trailblazer", "Пракладчык сцежак", "Торувач стежок"]],
      ["Маршрутный силач", ["Siłacz szlaków", "Trail strongman", "Асілак маршрутаў", "Силач маршрутів"]],
      ["Мастер троп", ["Mistrz ścieżek", "Trail master", "Майстар сцежак", "Майстер стежок"]],
      ["Лесной титан", ["Leśny tytan", "Forest titan", "Лясны тытан", "Лісовий титан"]],
      ["Лисёнок", ["Lisiątko", "Fox cub", "Лісяня", "Лисеня"]],
      ["Любопытный читатель", ["Ciekawy czytelnik", "Curious reader", "Дапытлівы чытач", "Допитливий читач"]],
      ["Знаток историй", ["Znawca opowieści", "Story expert", "Знаўца гісторый", "Знавець історій"]],
      ["Хранитель маршрутов", ["Strażnik szlaków", "Keeper of routes", "Захавальнік маршрутаў", "Хранитель маршрутів"]],
      ["Мудрая лиса", ["Mądry lis", "Wise fox", "Мудрая ліса", "Мудра лисиця"]],
      ["Птенец", ["Pisklę", "Chick", "Птушаня", "Пташеня"]],
      ["Наблюдатель", ["Obserwator", "Observer", "Назіральнік", "Спостерігач"]],
      ["Навигатор", ["Nawigator", "Navigator", "Навігатар", "Навігатор"]],
      ["Высокий разведчик", ["Zwiadowca przestworzy", "High-flying scout", "Выведнік вышынь", "Розвідник височінь"]],
      ["Небесный проводник", ["Podniebny przewodnik", "Sky guide", "Нябесны правадыр", "Небесний провідник"]],
      ["Ошейник", ["Obroża", "Collar", "Ашыйнік", "Нашийник"]],
      ["Рюкзак", ["Plecak", "Backpack", "Заплечнік", "Рюкзак"]],
      ["Компас", ["Kompas", "Compass", "Компас", "Компас"]],
      ["Карта", ["Mapa", "Map", "Карта", "Карта"]],
      ["Медали", ["Medale", "Medals", "Медалі", "Медалі"]],
      ["Плащ", ["Peleryna", "Cloak", "Плашч", "Плащ"]],
      ["Отмечайте посещённые маршруты, страны и первые открытия мест.", ["Oznaczaj odwiedzone szlaki i kraje oraz zapisuj pierwsze odkrycia miejsc.", "Mark visited routes, countries and your first discoveries of places.", "Адзначайце наведаныя маршруты, краіны і першыя адкрыцці мясцін.", "Позначайте відвідані маршрути, країни та перші відкриття місць."]],
      ["Читайте маршруты и сохраняйте понравившиеся путешествия.", ["Czytaj opisy tras i zapisuj podróże, które Ci się podobają.", "Read route descriptions and save trips you like.", "Чытайце апісанні маршрутаў і захоўвайце падарожжы, якія вам спадабаліся.", "Читайте описи маршрутів і зберігайте подорожі, які вам сподобалися."]],
      ["Публикуйте маршруты, добавляйте точки и собирайте реакции.", ["Publikuj trasy, dodawaj miejsca i zbieraj reakcje.", "Publish routes, add places and collect reactions.", "Публікуйце маршруты, дадавайце пункты і збірайце рэакцыі.", "Публікуйте маршрути, додавайте точки та збирайте реакції."]],
      ["Завершайте квесты, обменивайтесь бейджами и развивайте связи.", ["Kończ questy, wymieniaj się odznakami i nawiązuj kontakty.", "Complete quests, exchange badges and build connections.", "Завяршайце квэсты, абменьвайцеся значкамі і наладжвайце сувязі.", "Завершуйте квести, обмінюйтеся відзнаками та налагоджуйте зв'язки."]],
      ["Социальная ветка за участие, помощь другим и командные действия.", ["Ścieżka rozwoju za udział, pomoc innym i współpracę.", "Social progression for participation, helping others and teamwork.", "Сацыяльная галіна за ўдзел, дапамогу іншым і камандныя дзеянні.", "Соціальна гілка за участь, допомогу іншим і командні дії."]],
      ["Авторская ветка за опубликованные маршруты, места и реакции на контент.", ["Ścieżka autora za opublikowane trasy, miejsca i reakcje na treści.", "Author progression for published routes, places and reactions to content.", "Аўтарская галіна за апублікаваныя маршруты, мясціны і рэакцыі на кантэнт.", "Авторська гілка за опубліковані маршрути, місця та реакції на контент."]],
      ["Ветка внимательного читателя за просмотры, сохранения и изучение маршрутов.", ["Ścieżka uważnego czytelnika za przeglądanie, zapisywanie i poznawanie tras.", "Thoughtful reader progression for views, saves and exploring routes.", "Галіна ўважлівага чытача за прагляды, захаванні і вывучэнне маршрутаў.", "Гілка уважного читача за перегляди, збереження та вивчення маршрутів."]],
      ["Исследовательская ветка за посещённые страны и первые открытия мест.", ["Ścieżka odkrywcy za odwiedzone kraje i pierwsze odkrycia miejsc.", "Explorer progression for visited countries and first discoveries of places.", "Даследчая галіна за наведаныя краіны і першыя адкрыцці мясцін.", "Дослідницька гілка за відвідані країни та перші відкриття місць."]],
    ] as const
    expect([...achievementCatalog.entries()]).toEqual(expected)
    for (const [label, translations] of expected) {
      for (const [index, locale] of (['pl', 'en', 'be', 'uk'] as const).entries()) {
        expect(achievementCatalogLabel(label, locale)).toBe(translations[index])
        expect(achievementCatalogLabel(`  ${label}  `, locale)).toBe(translations[index])
      }
      expect(achievementCatalogLabel(label, 'ru')).toBe(label)
      expect(achievementCatalogLabel(`  ${label}  `, 'ru')).toBe(`  ${label}  `)
    }
  })

  it.each([['en', 'Expert', 'Backpack'], ['be', 'Эксперт', 'Заплечнік'], ['uk', 'Експерт', 'Рюкзак']] as const)
    ('localizes stock labels in %s without rewriting unknown or already localized values', (locale, title, gear) => {
      activeLocale.mockReturnValue(locale)
      expect(achievementCatalogLabel('Эксперт')).toBe(title)
      expect(achievementCatalogLabel('Рюкзак')).toBe(gear)
      expect(achievementCatalogLabel('  Краевед  ')).toBe('  Краевед  ')
      expect(achievementCatalogLabel('Custom route master')).toBe('Custom route master')
    })

  it('does not rewrite API-provided custom or already localized content', () => {
    activeLocale.mockReturnValue('pl')
    expect(achievementCatalogLabel('Краевед')).toBe('Краевед')
    expect(achievementCatalogLabel('Podróżnik')).toBe('Podróżnik')
    activeLocale.mockReturnValue('ru')
    expect(achievementCatalogLabel('Эксперт')).toBe('Эксперт')
  })
})

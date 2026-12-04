// #3620: правила под бонусными дверцами не должны говорить, что гостю недоступны задания.
// Гость играет сразу (#3519); вход нужен для зачёта. Задания с аккаунтом гостю не обещаем.

const RULES: Record<string, string> = {
  ru: 'Дверца открывается в полночь по вашему местному времени. В задания, доступные гостю, можно играть сразу, а вход нужен для зачёта и награды. Задания, которым нужен аккаунт, гостю недоступны.',
  be: 'Дзверцы адчыняюцца апоўначы па вашым мясцовым часе. У заданні, даступныя госцю, можна гуляць адразу, а ўваход патрэбны для заліку і ўзнагароды. Заданні, якім патрэбны акаўнт, госцю недаступныя.',
  uk: 'Дверцята відкриваються опівночі за вашим місцевим часом. У завдання, доступні гостю, можна грати одразу, а вхід потрібен для зарахування та нагороди. Завдання, яким потрібен акаунт, гостю недоступні.',
  pl: 'Okienko otwiera się o północy czasu lokalnego. Zadania dostępne dla gościa można rozwiązywać od razu, a logowanie jest potrzebne, żeby zaliczyć nagrodę. Zadania wymagające konta nie są dostępne dla gościa.',
  en: 'A door opens at midnight in your local time. Guest tasks can be played right away; signing in is needed to count the reward. Tasks that need an account are not available to guests.',
}

const STALE = [
  'Задания и награды доступны после входа',
  'Заданні і ўзнагароды даступныя пасля ўваходу',
  'Завдання та нагороди доступні після входу',
  'Zadania i nagrody są dostępne po zalogowaniu',
  'Tasks and rewards need an account',
]

it.each(Object.keys(RULES))('page.rules in %s lets a guest play and keeps account tasks behind sign-in (#3620)', (locale) => {
  const rules = require(`@/i18n/locales/${locale}/static/advent_static`).adventStaticResources['page.rules'] as string
  expect(rules).toBe(RULES[locale])
  for (const stale of STALE) expect(rules).not.toContain(stale)
})

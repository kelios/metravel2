'use strict';

/**
 * #3768: страна квеста обязана иметь имя в каталоге до заливки.
 *
 * Заголовок группы страны в каталоге берётся из `COUNTRY_NAME_KEYS`
 * (`screens/tabs/QuestsScreen.helpers.ts`); код без ключа показывается сырым
 * («LK», «MY»). Список пополнялся руками по факту появления квеста — трижды
 * после выкладки (D3, #2869, #3768). Проверка здесь ловит новую страну на
 * репетиции заливки: id страны города из data-файла → её ISO-код → есть ли код
 * во фронтовом списке.
 *
 * Код страны по id публичный API не отдаёт: `GET /api/countries/` несёт только
 * `country_id` и `title_ru`. Поэтому соответствие id → код лежит снимком таблицы
 * `countries` бэкенда (`backendCountries.json`, 234 строки, снят 06.12.2026;
 * id и названия сверены с `GET /api/countries/`, коды — с `country_code`
 * каталога `/api/quests/` 09.12.2026). Id, которого в снимке нет, — тоже отказ:
 * снимок обновляют, а не обходят.
 */

const fs = require('node:fs');
const path = require('node:path');

const BACKEND_COUNTRIES = require('./backendCountries.json');

const HELPERS_FILE = path.resolve(__dirname, '../../screens/tabs/QuestsScreen.helpers.ts');

/** Коды из `COUNTRY_NAME_KEYS` — разбором исходника: скрипт не грузит TS-модуль с `@/i18n`. */
function readCatalogCountryCodes(source = fs.readFileSync(HELPERS_FILE, 'utf8')) {
  const block = /export const COUNTRY_NAME_KEYS[^{]*\{([\s\S]*?)\n\};/.exec(source);
  if (!block) throw new Error(`COUNTRY_NAME_KEYS не найден в ${path.relative(process.cwd(), HELPERS_FILE)}`);
  const codes = [...block[1].matchAll(/^\s*([A-Z]{2}):\s*'quests:screens\.tabs\.QuestsScreen\.country\.\1',?\s*$/gm)]
    .map((match) => match[1]);
  if (!codes.length) throw new Error('COUNTRY_NAME_KEYS разобран пустым — формат строк изменился');
  return new Set(codes);
}

/**
 * Квесты data-файла, чья страна не подписана в каталоге.
 * Возвращает строки отказа; пустой массив — всё в порядке.
 */
function findQuestCountryCodeGaps(quests, catalogCodes = readCatalogCountryCodes()) {
  const problems = [];
  for (const quest of quests) {
    const countryId = quest?.city?.country;
    const label = `${quest?.quest_id ?? '?'} (${quest?.city?.name ?? 'город не указан'})`;
    const country = BACKEND_COUNTRIES[String(countryId)];
    if (!Number.isInteger(countryId) || !country) {
      problems.push(`${label}: id страны ${JSON.stringify(countryId ?? null)} нет в снимке scripts/lib/backendCountries.json — `
        + 'проверь city.country по GET /api/countries/ и обнови снимок из таблицы countries бэкенда');
      continue;
    }
    if (!catalogCodes.has(country.code)) {
      problems.push(`${label}: страна «${country.title_ru}» (id ${countryId}, код ${country.code}) без имени в каталоге — `
        + `добавь код страны на фронт: ${country.code} в COUNTRY_NAME_KEYS (screens/tabs/QuestsScreen.helpers.ts) `
        + `и ключ quests:screens.tabs.QuestsScreen.country.${country.code} во все пять локалей`);
    }
  }
  return problems;
}

module.exports = { BACKEND_COUNTRIES, readCatalogCountryCodes, findQuestCountryCodeGaps };

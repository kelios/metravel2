'use strict';

/**
 * #3768, #3928: страна квеста обязана иметь имя в каталоге и у ассистента до заливки.
 *
 * Заголовок группы страны в каталоге берётся из `COUNTRY_NAME_KEYS`
 * (`screens/tabs/QuestsScreen.helpers.ts`); код без ключа показывается сырым
 * («LK», «MY»). Список пополнялся руками по факту появления квеста — трижды
 * после выкладки (D3, #2869, #3768). Проверка здесь ловит новую страну на
 * репетиции заливки: id страны города из data-файла → её ISO-код → есть ли код
 * в каталоге, локалях и таблице ассистента.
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
const ts = require('typescript');

const BACKEND_COUNTRIES = require('./backendCountries.json');
const { getQuestContentLocales } = require('./questTranslation/locales');

const HELPERS_FILE = path.resolve(__dirname, '../../screens/tabs/QuestsScreen.helpers.ts');
const ASSISTANT_FILE = 'api/aiAssist/placeCountries.ts';
const COUNTRY_PREFIX = 'screens.tabs.QuestsScreen.country.';

/** Читаем свойства экспортированного объекта без запуска TS-модулей и их импортов. */
function tableEntries(file, name, source = fs.readFileSync(file, 'utf8')) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  for (const statement of tree.statements) {
    if (!ts.isVariableStatement(statement) || !statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.name.text !== name || !declaration.initializer) continue;
      const table = ts.skipOuterExpressions(declaration.initializer);
      if (ts.isObjectLiteralExpression(table)) {
        return table.properties.filter(ts.isPropertyAssignment)
          .map((entry) => [entry.name.text, ts.skipOuterExpressions(entry.initializer)]);
      }
    }
  }
  throw new Error(`${name} не найден в ${path.relative(process.cwd(), file)}`);
}

function readCatalogCountryCodes(source = fs.readFileSync(HELPERS_FILE, 'utf8')) {
  const codes = tableEntries(HELPERS_FILE, 'COUNTRY_NAME_KEYS', source)
    .filter(([code, value]) => /^[A-Z]{2}$/.test(code) && value.text === `quests:${COUNTRY_PREFIX}${code}`)
    .map(([code]) => code);
  if (!codes.length) throw new Error('COUNTRY_NAME_KEYS разобран пустым — формат строк изменился');
  return new Set(codes);
}

function readAssistantCountryCodes() {
  const entries = tableEntries(path.resolve(__dirname, '../..', ASSISTANT_FILE), 'COUNTRY_NAMES');
  const codes = entries
    .filter(([, names]) => ts.isArrayLiteralExpression(names)
      && names.elements.some((name) => ts.isStringLiteral(name) && name.text.trim()))
    .map(([code]) => code);
  return new Set(codes);
}

function readLocaleCountryCodes(locale) {
  const dir = path.resolve(__dirname, '../../i18n/locales', locale, 'generated');
  const codes = new Set();
  for (const file of fs.readdirSync(dir)) {
    const chunk = /^quests_(\d+)\.ts$/.exec(file);
    if (!chunk) continue;
    for (const [key, value] of tableEntries(path.join(dir, file), `questsGenerated${Number(chunk[1])}`)) {
      if (key?.startsWith(COUNTRY_PREFIX) && ts.isStringLiteral(value) && value.text.trim()) {
        codes.add(key.slice(COUNTRY_PREFIX.length));
      }
    }
  }
  return codes;
}

/**
 * Квесты data-файла, чья страна не подписана в каталоге или у ассистента.
 * Возвращает строки отказа; пустой массив — всё в порядке.
 */
function findQuestCountryCodeGaps(quests, catalogCodes = readCatalogCountryCodes()) {
  const problems = [];
  const assistantCodes = readAssistantCountryCodes();
  const locales = getQuestContentLocales().supported.map((locale) => [locale, readLocaleCountryCodes(locale)]);
  for (const quest of quests) {
    const countryId = quest?.city?.country;
    const label = `${quest?.quest_id ?? '?'} (${quest?.city?.name ?? 'город не указан'})`;
    const country = BACKEND_COUNTRIES[String(countryId)];
    if (!Number.isInteger(countryId) || !country) {
      problems.push(`${label}: id страны ${JSON.stringify(countryId ?? null)} нет в снимке scripts/lib/backendCountries.json — `
        + 'проверь city.country по GET /api/countries/ и обнови снимок из таблицы countries бэкенда');
      continue;
    }
    const missing = [];
    if (!catalogCodes.has(country.code)) {
      missing.push('без имени в каталоге — '
        + `добавь код страны на фронт: ${country.code} в COUNTRY_NAME_KEYS (screens/tabs/QuestsScreen.helpers.ts) `
        + `и ключ quests:${COUNTRY_PREFIX}${country.code} во все локали`);
    } else {
      for (const [locale, codes] of locales) {
        if (!codes.has(country.code)) {
          missing.push(`добавь ${COUNTRY_PREFIX}${country.code} в i18n/locales/${locale}/generated/quests_*.ts`);
        }
      }
    }
    if (!assistantCodes.has(country.code)) {
      missing.push(`добавь ${country.code} с названиями на всех языках в COUNTRY_NAMES (${ASSISTANT_FILE})`);
    }
    if (missing.length) {
      problems.push(`${label}: страна «${country.title_ru}» (id ${countryId}, код ${country.code}) — ${missing.join('; ')}`);
    }
  }
  return problems;
}

module.exports = { BACKEND_COUNTRIES, readCatalogCountryCodes, readAssistantCountryCodes, findQuestCountryCodeGaps };

/* global module */

// Единственный форматтер длительности в минутах (#3525): «45 мин», «1 ч»,
// «1 ч 30 мин». Чистый JS без `@/i18n`, поэтому его зовут и приложение
// (`formatTravelTime` и `formatQuestDuration` в `utils/travelTime.ts`, экран выбора
// квеста через `fmt.duration`), и
// серверная проекция страниц квестов (`scripts/lib/questWebProjection.js`).
// Переводчик и формат числа передаёт вызывающий: приложение — `translate` и
// `formatInteger` из `@/i18n`, проекция — свой SSG-переводчик и `Intl` локали.
//
// Ключи пишутся целым литералом: веб-сборка заменяет на перевод только литерал
// (`i18n/babel-inline-plugin.js`), склеенный ключ там пуст.

/**
 * Измеренная длительность: меньше минуты (и ноль) — «< 1 мин»; дробные минуты
 * округляются до целой ДО разбивки на часы, иначе 59,6 мин печатались бы как
 * «60 мин», а не «1 ч». Не число или отрицательное значение — пустая строка.
 */
function formatDurationMinutes(minutes, fmt) {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value < 0) return '';
  if (value < 1) return fmt.t('shared:utils.distanceCalculator.lessThanOneMinute');
  const total = Math.round(value);
  if (total < 60) return fmt.t('shared:utils.distanceCalculator.value1_min_fe6f791a', { value1: fmt.formatInteger(total) });
  const hours = Math.floor(total / 60), mins = total % 60;
  return mins === 0
    ? fmt.t('shared:utils.distanceCalculator.value1_ch_3f6ab619', { value1: fmt.formatInteger(hours) })
    : fmt.t('shared:utils.distanceCalculator.value1_ch_value2_min_d6e2cc67', {
      value1: fmt.formatInteger(hours), value2: fmt.formatInteger(mins) });
}

/**
 * Длительность квеста из `duration_min`: ноль, пусто и не число значат «длина не
 * указана», и квест её не показывает, а не печатает «< 1 мин».
 */
function formatQuestDurationMinutes(minutes, fmt) {
  const value = Number(minutes);
  return value > 0 ? formatDurationMinutes(value, fmt) : '';
}

module.exports = { formatDurationMinutes, formatQuestDurationMinutes };

const path = require('path');
const { loadSsgCatalogs } = require('../../i18n/babel-inline-plugin');

let catalog;

function readRequiredRuTranslation(key) {
  catalog ??= loadSsgCatalogs(path.resolve(__dirname, '../..')).catalogs.get('ru');
  const value = catalog?.get(key);
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing required RU translation: ${key}`);
  }
  return value;
}

module.exports = { readRequiredRuTranslation };

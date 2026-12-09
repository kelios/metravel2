/** @jest-environment node */
import path from 'path';

import { COUNTRY_NAME_KEYS } from '@/screens/tabs/QuestsScreen.helpers';
import { makeTempDir, removeDir, runNodeCli, writeTextFile } from './cli-test-utils';

const { BACKEND_COUNTRIES, findQuestCountryCodeGaps, readCatalogCountryCodes } = require('../../scripts/lib/questCountryCodes');

const MIGRATE = path.resolve(process.cwd(), 'scripts/migrate-quest-from-file.js');

const quest = (questId: string, country: unknown) => ({
  quest_id: questId,
  title: questId,
  city: { name: 'Город', lat: 1, lng: 1, country },
  meta: { lat: 1, lng: 1, duration_min: 60, difficulty: 'easy', tags: [], pet_friendly: true },
  storage_key: questId,
  steps: [],
});

describe('quest country code check before upload (#3768)', () => {
  // Скрипт читает список разбором исходника; разбор обязан видеть ровно то, что экспортирует модуль.
  it('parses the same codes the catalog exports', () => {
    expect([...readCatalogCountryCodes()].sort()).toEqual(Object.keys(COUNTRY_NAME_KEYS).sort());
  });

  it('resolves the five new countries by their backend ids', () => {
    expect([220, 199, 16, 28, 119].map((id) => BACKEND_COUNTRIES[String(id)].code)).toEqual(['LK', 'TN', 'TJ', 'AR', 'MY']);
    expect(findQuestCountryCodeGaps([quest('galle', 220), quest('dubai', 145)])).toEqual([]);
  });

  it('fails a country without a catalog name and an id outside the snapshot', () => {
    const [noName, unknown] = findQuestCountryCodeGaps([quest('guatemala', 62), quest('nowhere', 9999)]);
    expect(noName).toContain('добавь код страны на фронт: GT');
    expect(noName).toContain('quests:screens.tabs.QuestsScreen.country.GT');
    expect(unknown).toContain('нет в снимке scripts/lib/backendCountries.json');
  });

  it('turns the dry-run red before any write', () => {
    const dir = makeTempDir('quest-country-code-');
    try {
      const file = path.join(dir, 'stub-quest-data.js');
      writeTextFile(file, `module.exports = ${JSON.stringify([quest('guatemala-stub', 62)])}\n`);
      const result = runNodeCli([MIGRATE, `--source-file=${file}`, '--dry-run']);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('добавь код страны на фронт: GT');
      expect(result.stdout).not.toContain('[DRY] POST');
    } finally {
      removeDir(dir);
    }
  });
});

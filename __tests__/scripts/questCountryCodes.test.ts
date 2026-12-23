/** @jest-environment node */
import path from 'path';

import { CONTINENT_COUNTRIES, COUNTRY_NAMES } from '@/api/aiAssist/placeCountries';
import { COUNTRY_NAME_KEYS } from '@/screens/tabs/QuestsScreen.helpers';
import { makeTempDir, removeDir, runNodeCli, writeJsonFile, writeTextFile } from './cli-test-utils';

const {
  BACKEND_COUNTRIES, findQuestCountryCodeGaps, readCatalogCountryCodes, readAssistantCountryCodes,
} = require('../../scripts/lib/questCountryCodes');

const MIGRATE = path.resolve(process.cwd(), 'scripts/migrate-quest-from-file.js');

const quest = (questId: string, country: unknown) => ({
  quest_id: questId,
  title: questId,
  city: { name: questId, lat: 1, lng: 1, country },
  meta: { lat: 1, lng: 1, duration_min: 60, difficulty: 'easy', tags: [], pet_friendly: true },
  storage_key: questId,
  steps: [],
});

function dryRun(ids: number[], missing?: { file: string; key: string }) {
  const dir = makeTempDir('quest-country-code-', { root: path.resolve('.codex-temp') });
  try {
    const file = path.join(dir, 'quests.json');
    writeJsonFile(file, ids.map((id) => quest(`quest-${id}`, id)));
    const args = [MIGRATE, `--source-file=${file}`, '--dry-run'];
    if (missing) {
      // Пропуск только при чтении одной таблицы дочерним процессом. Файлы проекта не меняются.
      const preload = path.join(dir, 'missing-country.cjs');
      writeTextFile(preload, `
        const fs = require('node:fs');
        const read = fs.readFileSync;
        fs.readFileSync = (file, ...args) => {
          const value = read(file, ...args);
          if (file !== ${JSON.stringify(path.resolve(missing.file))}) return value;
          return value.split('\\n').filter(line => !line.trimStart().startsWith(${JSON.stringify(missing.key)})).join('\\n');
        };
      `);
      args.unshift('--require', preload);
    }
    return runNodeCli(args);
  } finally {
    removeDir(dir);
  }
}

describe('quest country code check before upload (#3768, #3928)', () => {
  // Скрипт читает список разбором исходника; разбор обязан видеть ровно то, что экспортирует модуль.
  it('parses the same codes the catalog exports', () => {
    expect([...readCatalogCountryCodes()].sort()).toEqual(Object.keys(COUNTRY_NAME_KEYS).sort());
  });

  it('parses the same codes the assistant exports', () => {
    expect([...readAssistantCountryCodes()].sort()).toEqual(Object.keys(COUNTRY_NAMES).sort());
  });

  it('resolves the five new countries by their backend ids', () => {
    expect([220, 199, 16, 28, 119].map((id) => BACKEND_COUNTRIES[String(id)].code)).toEqual(['LK', 'TN', 'TJ', 'AR', 'MY']);
    expect(findQuestCountryCodeGaps([quest('galle', 220), quest('dubai', 145)])).toEqual([]);
  });

  it('fails a country without a catalog name and an id outside the snapshot', () => {
    const catalogWithoutGT = readCatalogCountryCodes();
    catalogWithoutGT.delete('GT');
    const [noName, unknown] = findQuestCountryCodeGaps([quest('guatemala', 62), quest('nowhere', 9999)], catalogWithoutGT);
    expect(noName).toContain('добавь код страны на фронт: GT');
    expect(noName).toContain('quests:screens.tabs.QuestsScreen.country.GT');
    expect(unknown).toContain('нет в снимке scripts/lib/backendCountries.json');
  });

  it('accepts all five new countries in a dry-run', () => {
    const result = dryRun([220, 199, 16, 28, 119]);
    expect(result.status).toBe(0);
    expect(result.stdout.match(/\[DRY\] POST \/api\/quests\//g)).toHaveLength(5);
  });

  it('accepts all 21 missing Sprint 39 countries using their backend ids', () => {
    const pairs = [
      [34, 'BH'], [62, 'GT'], [75, 'DO'], [91, 'KH'], [93, 'QA'], [94, 'KE'], [98, 'CO'],
      [102, 'CR'], [106, 'LA'], [135, 'NP'], [142, 'NZ'], [155, 'PA'], [158, 'PE'], [162, 'PR'],
      [182, 'SG'], [192, 'TW'], [193, 'TZ'], [203, 'UY'], [206, 'PH'], [221, 'EC'], [227, 'ZA'],
    ] as const;
    expect(pairs.map(([id]) => BACKEND_COUNTRIES[String(id)].code)).toEqual(pairs.map(([, code]) => code));
    expect(findQuestCountryCodeGaps(pairs.map(([id, code]) => quest(`s39-country-${code}`, id)))).toEqual([]);
    for (const [, code] of pairs) {
      expect(Object.values(CONTINENT_COUNTRIES).filter((continent) => continent.includes(code))).toHaveLength(1);
    }
    const result = dryRun(pairs.map(([id]) => id));
    expect(result.status).toBe(0);
    expect(result.stdout.match(/\[DRY\] POST \/api\/quests\//g)).toHaveLength(pairs.length);
  });

  it('turns the dry-run red before any write', () => {
    const result = dryRun([62], { file: 'screens/tabs/QuestsScreen.helpers.ts', key: 'GT:' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('добавь код страны на фронт: GT');
    expect(result.stdout).not.toContain('[DRY] POST');
  });

  it('rejects the whole batch when LK is in the catalog but missing from the assistant', () => {
    const file = 'api/aiAssist/placeCountries.ts';
    const result = dryRun([199, 220], { file, key: 'LK:' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('LK');
    expect(result.stderr).toContain('COUNTRY_NAMES');
    expect(result.stderr).toContain(file);
    expect(result.stdout).not.toContain('[DRY] POST');
  });

  it('rejects a missing Polish translation even when the Russian name exists', () => {
    const key = 'screens.tabs.QuestsScreen.country.LK';
    const result = dryRun([220], { file: 'i18n/locales/pl/generated/quests_02.ts', key: JSON.stringify(key) });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(key);
    expect(result.stderr).toContain('pl');
    expect(result.stdout).not.toContain('[DRY] POST');
  });
});

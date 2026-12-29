'use strict';

// #5523 partial checkpoint: deterministic identity validation only. Callers
// must supply their own read adapter; this module has no network/session,
// credentials, mutation or CLI entrypoint. The existing importer is NOT wired
// to this capability and remains unaccepted until its separate activation gate.
const BACKEND_COUNTRIES = require('./backendCountries.json');

// The required read contract must expose numeric country_id and canonical
// name; the write DTO retains country. No old DTO/code-only fallback.
function canonicalCountryCode(code) {
    if (typeof code !== 'string' || code.length !== 2 || !/^[A-Za-z]{2}$/.test(code)) {
        throw new Error('Некорректный код страны');
    }
    return code.toUpperCase();
}
const positiveId = id => Number.isSafeInteger(id) && id > 0;
const cityKey = (name, countryId) => {
    if (!positiveId(countryId) || typeof name !== 'string' || !name.trim()) {
        throw new Error('Некорректная идентичность города');
    }
    return JSON.stringify([countryId, name]);
};
// The snapshot includes duplicate codes (GP). A code-only read cannot prove
// which numeric FK was returned. Refuse any selected non-unique country code.
const countryIdsByCode = new Map();
for (const [id, { code: raw }] of Object.entries(BACKEND_COUNTRIES)) {
    const code = canonicalCountryCode(raw);
    if (!countryIdsByCode.has(code)) countryIdsByCode.set(code, []);
    countryIdsByCode.get(code).push(Number(id));
}
const sourceCityKey = city => {
    const code = Number.isSafeInteger(city?.country) && BACKEND_COUNTRIES[String(city.country)]?.code;
    const key = cityKey(city?.name, city?.country);
    const ids = countryIdsByCode.get(canonicalCountryCode(code));
    if (ids?.length !== 1 || ids[0] !== city.country) throw new Error('Неоднозначный код страны в снимке');
    if (city.name !== city.name.trim()) throw new Error('Неоднозначное имя города в источнике');
    return key;
};
// An approximate JS fold is only a reason to REFUSE, never evidence to reuse
// or create a city. It is not PostgreSQL Lower(Trim()) or its collation.
// Unknown database equivalences still encounter the existing unique trigger;
// do not retry or select another row on conflict.
function potentialCityKey(key) {
    const [countryId, name] = JSON.parse(key);
    return JSON.stringify([countryId, name.normalize('NFKC').trim().toLowerCase()]);
}
function readCityIdentity(row, countries) {
    if (!positiveId(row?.id)) throw new Error('Некорректный id города');
    if (!positiveId(row.country_id) || !countries.has(row.country_id)) {
        throw new Error('Справочник не подтверждает числовой country_id города');
    }
    if (!Object.hasOwn(row, 'country_code')) throw new Error('Некорректный код страны');
    const code = row.country_code === null ? null : canonicalCountryCode(row.country_code);
    if (countries.get(row.country_id) !== code) throw new Error('Код страны города не совпадает со справочником');
    return cityKey(row.name_canonical, row.country_id);
}

// The staff-authenticated country reference is a full unpaginated array.
// A pinned local snapshot alone cannot establish today's code → numeric FK.
// This read is not a transactional lock: cache freshness and concurrent edits
// still require coordinated editorial authority before applying any batch.
async function prepareCountryIdentities(quests, get, dryRun) {
    const selected = new Map();
    for (const quest of quests) {
        sourceCityKey(quest.city);
        selected.set(quest.city.country, canonicalCountryCode(BACKEND_COUNTRIES[String(quest.city.country)].code));
    }
    if (dryRun) return;
    const response = await get('/api/countries/');
    if (!Array.isArray(response) || response.length === 0 || response.length > 10000) {
        throw new Error('Некорректный справочник стран');
    }
    const seenIds = new Map(), byCode = new Map();
    for (const row of response) {
        if (!positiveId(row?.country_id) || seenIds.has(row.country_id)
            || !Object.hasOwn(row, 'country_code') || !Object.hasOwn(row, 'title_ru')
            || (row.title_ru !== null && typeof row.title_ru !== 'string')) {
            throw new Error('Некорректная строка справочника стран');
        }
        const code = row.country_code === null ? null : canonicalCountryCode(row.country_code);
        seenIds.set(row.country_id, code);
        if (code !== null) {
            if (!byCode.has(code)) byCode.set(code, []);
            byCode.get(code).push(row.country_id);
        }
    }
    for (const [id, code] of selected) {
        const ids = byCode.get(code) || [];
        if (seenIds.get(id) !== code || ids.length !== 1 || ids[0] !== id) {
            throw new Error(`Справочник стран не подтверждает id ${id} и код ${code}`);
        }
    }
    return seenIds;
}

// Current server uses Paginator results/count/next. Read all pages once before
// any mutation; an incomplete or inconsistent catalogue is not evidence of absence.
const CITY_PAGE_LIMIT = 100;
async function readCityCatalogue(get, origin, countries) {
    const rows = new Map(), ids = new Set();
    const first = new URL('/api/quest-cities/', origin);
    let count;
    for (let pageNumber = 1; pageNumber <= CITY_PAGE_LIMIT; pageNumber++) {
        const endpoint = pageNumber === 1 ? first.pathname : `${first.pathname}?page=${pageNumber}`;
        const page = await get(endpoint);
        if (!page || !Array.isArray(page.results) || page.results.length > 100
            || !Number.isSafeInteger(page.count) || page.count < 0 || page.count > CITY_PAGE_LIMIT * 100
            || !Object.hasOwn(page, 'next') || (page.next !== null && typeof page.next !== 'string')) {
            throw new Error('Некорректная страница каталога городов');
        }
        if (count === undefined) count = page.count;
        if (count !== page.count) throw new Error('Каталог городов изменился при чтении');
        for (const row of page.results) {
            const key = readCityIdentity(row, countries);
            if (ids.has(row.id)) throw new Error('Повторяющийся id в каталоге городов');
            ids.add(row.id);
            if (!rows.has(key)) rows.set(key, []);
            rows.get(key).push(row.id);
        }
        if (ids.size > count) throw new Error('Число городов не соответствует каталогу');
        if (page.next === null) {
            if (ids.size !== count) throw new Error('Неполный каталог городов');
            return rows;
        }
        const next = new URL(page.next, first);
        if (!page.results.length || ids.size >= count || next.origin !== first.origin || next.username || next.password
            || next.pathname !== first.pathname || next.hash || next.searchParams.size !== 1
            || next.searchParams.get('page') !== String(pageNumber + 1)) {
            throw new Error('Некорректная пагинация каталога городов');
        }
    }
    throw new Error('Превышен предел страниц каталога городов');
}

async function prepareCityIdentities(prepared, get, origin, dryRun, countries) {
    if (!dryRun && !(countries instanceof Map)) throw new Error('Справочник стран не подтверждён');
    const desired = new Map(), existing = new Map(), potential = new Map();
    for (const { quest, bundle } of prepared) {
        const key = sourceCityKey(quest.city);
        if (!dryRun && countries.get(quest.city.country) !== canonicalCountryCode(BACKEND_COUNTRIES[String(quest.city.country)].code)) {
            throw new Error('Справочник стран не подтверждает источник города');
        }
        const approximate = potentialCityKey(key);
        if (potential.has(approximate) && potential.get(approximate) !== key) {
            throw new Error('Неоднозначное имя города в партии');
        }
        potential.set(approximate, key);
        if (!dryRun && bundle?.id) {
            if (!positiveId(bundle.id) || readCityIdentity(bundle.city, countries) !== key) {
                throw new Error(`Город существующего квеста не совпадает с источником: ${quest.quest_id}`);
            }
            if (existing.has(key) && existing.get(key) !== bundle.city.id) {
                throw new Error(`Неоднозначный город существующих квестов: ${key}`);
            }
            existing.set(key, bundle.city.id);
        } else {
            desired.set(key, null);
        }
    }
    if (!dryRun && desired.size) {
        const rows = await readCityCatalogue(get, origin, countries);
        for (const key of rows.keys()) {
            const approximate = potentialCityKey(key);
            if (potential.has(approximate) && potential.get(approximate) !== key) {
                throw new Error('Неоднозначное каноническое имя города в каталоге');
            }
        }
        for (const key of desired.keys()) {
            const matches = rows.get(key) || [];
            if (matches.length > 1) throw new Error(`Неоднозначный город в каталоге: ${key}`);
            if (existing.has(key) && (matches.length !== 1 || matches[0] !== existing.get(key))) {
                throw new Error(`Каталог не подтверждает город существующего квеста: ${key}`);
            }
            if (matches.length === 1) desired.set(key, matches[0]);
        }
    }
    return desired;
}

function assertCreatedCity(city, requested) {
    if (!positiveId(city?.id) || city.country !== requested.country
        || cityKey(city.name, city.country) !== sourceCityKey(requested)) {
        throw new Error('Некорректная идентичность созданного города');
    }
    return city.id;
}

module.exports = { prepareCountryIdentities, prepareCityIdentities, assertCreatedCity };

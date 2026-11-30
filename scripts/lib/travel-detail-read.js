/**
 * Чтение детали статьи `/api/travels/<id>/` для ops-скриптов статей автора 1.
 *
 * Опубликованная статья читается публично. Черновик (подборка до «да» владельца,
 * `.claude/skills/metravel-travel-article/references/compilation.md` → «Приёмка подборки»)
 * публично отдаёт 404 — тогда та же деталь читается сессией автора, только GET.
 * Другие статусы — ошибка без обращения к сессии.
 *
 * fetchPublic(url) → Response-подобный объект ({ ok, status, json }).
 * authorSession() → сессия с request(url, init); null/undefined — без отката к сессии.
 * makeError(status, { url, viaAuthor }) → Error, который бросает вызывающий скрипт.
 */
async function readTravelDetail({ url, fetchPublic, authorSession, makeError }) {
    const response = await fetchPublic(url);
    if (response.ok) return response.json();
    if (response.status !== 404 || !authorSession) throw makeError(response.status, { url, viaAuthor: false });
    const authored = await authorSession().request(url, { method: 'GET' });
    if (!authored.ok) throw makeError(authored.status, { url, viaAuthor: true });
    return authored.json();
}

module.exports = { readTravelDetail };

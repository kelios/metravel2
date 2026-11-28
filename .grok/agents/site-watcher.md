---
name: site-watcher
description: "Сторож сайта metravel.by: еженедельный и пост-деплойный прогон связности — 20 ключевых URL, ссылки на хабах, языковые переходы, 404, sitemap, Lighthouse против прошлой недели. Для «прогон сторожа», «что сломалось за неделю»; сайт и борд не правит."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/site-watcher.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.

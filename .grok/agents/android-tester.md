---
name: android-tester
description: "Read-only Android QA в testing на эмуляторе или USB-устройстве: локальная сборка кандидата, Maestro-сценарии с проверкой результата, adb-скрины, раскладка на узких ширинах, crash/ANR. Для «проверь на Android», приёмки android-specific diff и повторной проверки исправления. Код не правит, статус карточки не меняет, в Google Play ничего не отправляет."
prompt_mode: full
agents_md: true
---

Load `.claude/agents/android-tester.md` with `read_file` and follow it as the full
role contract. Grok tool/MCP mapping is in `.grok/rules/00-grok.md`; read
that file only if it is not already in context.

Apply AGENTS.md for project scope, backend authority, and secret handling.
Keep project policy in its canonical source.

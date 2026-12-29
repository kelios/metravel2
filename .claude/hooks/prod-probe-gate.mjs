#!/usr/bin/env node
/**
 * prod-probe-gate — не даёт запустить временную пробу, которая открывает прод
 * собственным браузером (#5278). Такая проба заново качает статику, пишет просмотры
 * статей и не попадает в бюджет запросов. Файлы репозитория проверяет
 * `npm run guard:prod-load-gate`, а `.codex-temp/` и scratchpad он не видит.
 *
 * Сбой самого хука команду не останавливает: это страж от забывчивости, а не песочница.
 */

import { readFileSync } from 'node:fs';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();

try {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const command = String(input.tool_input?.command || '');
  if (command) {
    const { default: lib } = await import('../../scripts/lib/rawBrowserLaunch.js');
    const probe = lib.findRawProdProbe({ command, cwd: input.cwd || root });
    if (probe) {
      const reason = `Проба открывает metravel.by собственным браузером (${probe}): она заново скачает статику, `
        + 'запишет просмотры статей и не попадёт в бюджет запросов. Возьми openProdProbe из '
        + 'e2e/prod-probe/prodProbe.js (docs/WORKFLOW_OPERATIONS.md §3.3.2). Если браузер до прода не доходит '
        + '(все запросы подменены), добавь в пробу комментарий «browser-local: <причина>».';
      process.stdout.write(`${JSON.stringify({
        hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
      })}\n`);
    }
  }
} catch (error) {
  process.stderr.write(`prod-probe-gate: проверка не выполнена — ${error.message}\n`);
}

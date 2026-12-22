"""Шлюз к проду для Python-скриптов (#5229).

Достаточно импортировать модуль: каждый запрос `urllib` к metravel.by сначала
берёт место в общем бюджете машины. Правила живут в scripts/lib/prodLoadLedger.js,
здесь только вызов scripts/prod-load-gate-cli.js. Отказ бюджета выката завершает
скрипт с кодом 75: «не проверено», а не «чисто».
"""
import json
import os
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

PRODUCTION_HOSTS = {"metravel.by", "www.metravel.by"}
BUDGET_EXIT_CODE = 75
_CLI = Path(__file__).resolve().parents[1] / "prod-load-gate-cli.js"
_NODES = ("node", "/opt/homebrew/opt/node@22/bin/node", "/usr/local/opt/node@22/bin/node")
_count = 0


def is_production(url):
    return (urllib.parse.urlsplit(url).hostname or "").lower() in PRODUCTION_HOSTS


def _run(*args):
    node = next((found for found in map(shutil.which, _NODES) if found), None)
    if not node:
        raise RuntimeError("Бюджет прода: node не найден, запрос к проду не отправлен")
    # stderr не перехватывается: сообщение «кого ждём» должно быть видно сразу.
    result = subprocess.run([node, str(_CLI), *args], stdout=subprocess.PIPE, encoding="utf-8")
    if result.returncode == BUDGET_EXIT_CODE:
        # Не Exception: повторы скриптов ловят Exception и продолжили бы обход.
        raise SystemExit(BUDGET_EXIT_CODE)
    if result.returncode:
        raise RuntimeError("Бюджет прода: место не получено, запрос к проду не отправлен")
    return result.stdout


def reserve(url, method="GET"):
    global _count
    name = os.path.basename(sys.argv[0]) or "python"
    out = _run("--reserve", "--url", url, "--method", method, "--pid", str(os.getpid()),
               "--name", name, "--count", str(_count))
    _count += 1
    return json.loads(out)["ticket"]


def release(ticket):
    if not ticket:
        return
    try:
        _run("--release", "--ticket", ticket)
    except (RuntimeError, OSError) as error:
        # Ответ уже получен: ошибка здесь заставила бы скрипт повторить запрос.
        # Место вернётся само по сроку аренды.
        print(f"Бюджет прода: место картинки не возвращено — {error}", file=sys.stderr)


def install():
    opener = urllib.request.OpenerDirector
    if getattr(opener, "_metravel_prod_gate", False):
        return
    original = opener.open

    def gated_open(self, fullurl, *args, **kwargs):
        is_request = isinstance(fullurl, urllib.request.Request)
        url = fullurl.full_url if is_request else fullurl
        if not is_production(url):
            return original(self, fullurl, *args, **kwargs)
        data = args[0] if args else kwargs.get("data")
        method = fullurl.get_method() if is_request else ("POST" if data is not None else "GET")
        ticket = reserve(url, method)
        try:
            return original(self, fullurl, *args, **kwargs)
        finally:
            release(ticket)

    opener.open = gated_open
    opener._metravel_prod_gate = True


install()

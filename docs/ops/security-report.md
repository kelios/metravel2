# Ежедневный security-отчёт прод-хоста (#2721)

Каждое утро в 09:00 по Варшаве (Europe/Warsaw) cron пользователя `sx3`
собирает сводку безопасности за последние 24 часа и шлёт письмом на адрес из
конфига (по умолчанию тот же, что у SEO-отчёта). Тема письма:
`Security report metravel.by DD.MM.YYYY: OK` либо `N ⚠` — число отклонений.

Расписание — умолчание `CRON_SCHEDULE` в `scripts/enable-prod-security-report.sh`:

```cron
0 10,11 * * * test "$(TZ=Europe/Warsaw /bin/date +\%H)" = 09 && ~/.local/bin/metravel-security-report # metravel-security-report
```

Хост живёт по Europe/Minsk (UTC+3 без перевода часов), а Варшава часы переводит:
её 09:00 приходится на 10:00 хоста летом и на 11:00 зимой. Cron будит обёртку в
оба часа, условие пропускает только тот, где в Варшаве ровно 09. В crontab
вместо `~` стоит полный путь, `\%` — экранирование знака процента (#3266).

## Что в письме

| раздел | источник на хосте | что считается |
| --- | --- | --- |
| SSH | `/var/log/auth.log*`, `/var/log/fail2ban.log*` | неудачные попытки (одно соединение sshd — одна попытка) и адреса, `Found`, баны по jail `sshd` / `sshd-slow` / `recidive`, восстановленные баны, топ атакующих, успешные входы (⚠ если адрес не из своих) |
| Web | `docker logs metravel-nginx-1` за окно (JSON access + stderr) | внешние запросы без своих адресов, статусы, сканеры (`.env`, `.git`, `wp-*`, `*.php`), `POST /admin/login/` с разбивкой «отказ 403/429» и «дошли до проверки пароля» (⚠ от 10 дошедших), срабатывания `limit_req` по чужим адресам и зонам (⚠ от 20 вне зоны `login`), 5xx по путям, топ сетей `/24` / `/48`, адреса с последним сегментом `null`/`undefined`: краулеры Meta отдельной цифрой без тревоги (они собирают такой адрес сами, `QUEST-CRAWLER-NULL-001` в `docs/PROBLEM_MEMORY.md`), остальные клиенты — с `Referer` сайта (⚠ от первого запроса: пустое значение попало в ссылку) и без него |
| Роботы | `user_agent` против `https://metravel.by/robots.txt` | запросов по каждому роботу, разделы сайта, пометка «закрыт в robots.txt, отдано N», где N — ответы не 403, не редирект и не сам `/robots.txt`; ⚠ если закрытому роботу отдано ≥50 — nginx его не режет |
| Почта приложения | `~/.local/state/metravel/moderation-reminders.log`, `~/metravel-monitor/relay-queue.cron.log` | ошибки SMTP рассылки модерации (⚠ при любой), отложенные письма в очереди Postfix |
| Бэкап базы | `~/db-backups`, листинг `s3://…/postgres/` ключом бэкапа (раскладка — из `~/.metravel-backup.env`) | возраст последней копии в каталоге и в S3 по UTC-метке в имени архива; старше 26 часов, нет архивов или листинг не удался — `ПРОСРОЧЕНО` и ⚠ (#3208). Порог и правило — в `scripts/db-backup-freshness.py`, общие с `npm run db:backup:prod:verify` |
| Хост | `df`, `free`, `/proc/loadavg`, `/var/run/reboot-required`, `/var/tmp/system_monitor.state`, `docker ps -a` | диск (⚠ от 85 %), память, нагрузка, состояние `monitor.sh`, нездоровые контейнеры |
| Итог | файл состояния прошлого прогона | дельты «ко вчера» по ключевым числам и список ⚠ |

Root-логи (`syslog:adm 640`) читаются одноразовым контейнером `alpine` с
`-v /var/log:/hostlog:ro --network none` — только чтение, без sudo. Персональные
данные посетителей в письмо не попадают: только IP атакующих и UA роботов, а
общий топ трафика — сетями `/24` (IPv4) и `/48` (IPv6), без адреса посетителя.
Access-лог nginx разбирается потоком, не читается в память целиком.

## Где что лежит

| что | путь |
| --- | --- |
| источник скрипта (в git) | `scripts/security-report.py` |
| установщик (в git) | `scripts/enable-prod-security-report.sh` |
| копия скрипта на хосте | `~/.local/bin/metravel-security-report.py` |
| модуль свежести бэкапа (в git) | `scripts/db-backup-freshness.py` |
| копия модуля на хосте | `~/.local/bin/metravel-db-backup-freshness.py` — отчёт импортирует её по тому же префиксу имени, что у него самого; без неё в письме ⚠ «возраст не проверен» |
| обёртка cron | `~/.local/bin/metravel-security-report` (`--dry-run` печатает без письма) |
| конфиг | `~/.metravel-security-report.env` (`SECURITY_REPORT_EMAIL`, `SECURITY_REPORT_HOST`, `SECURITY_REPORT_IGNORE_IPS`) |
| лог | `~/logs/metravel-security-report.log` (ротация 4×1 МБ) |
| состояние для дельт | `~/.local/state/metravel/security-report-state.json` |
| cron | строка user crontab с маркером `# metravel-security-report` |

## Команды

```bash
bash scripts/enable-prod-security-report.sh            # установить/обновить (идемпотентно)
bash scripts/enable-prod-security-report.sh --update-script  # обновить только две копии скриптов
bash scripts/enable-prod-security-report.sh --preview  # собрать и показать, не отправляя
bash scripts/enable-prod-security-report.sh --run-now  # собрать и отправить сейчас (состояние дельт не трогает)
bash scripts/enable-prod-security-report.sh --verify   # cron, файлы, последний прогон
```

Свой публичный IPv4 установщик берёт через `ifconfig.me` в момент установки и
добавляет к IPv6 монитора ротаций; при смене адреса — переустановить или задать
`IGNORE_IPS="1.2.3.4 2a0a:7d80:3:2::186"`. После правки `scripts/security-report.py`
или `scripts/db-backup-freshness.py` копии на хосте нужно обновить: там лежат
файлы, не симлинки. Для этого хватает `--update-script`: он пишет только два
файла в `~/.local/bin` (сначала рядом как `*.new`, после разбора — заменой) и не
трогает конфиг со своими адресами, обёртку и crontab. Полная установка без
аргументов перезаписывает и их: строка расписания пересоздаётся, а свои адреса
берутся заново от машины, с которой она запущена. `--verify` сравнивает обе
копии на хосте с репозиторием и краснеет при расхождении. Так же он сверяет
cron-строку хоста с той, что записала бы установка: строка, поправленная на
хосте руками, даёт `❌` и ненулевой код, а не молчит до следующей установки.

## Проверка без прода

`__tests__/scripts/security-report.test.ts` кормит скрипт фикстурами через флаги
`--nginx-log/--nginx-err/--fail2ban-log/--auth-log/--moderation-log/--relay-log/--robots`
с `--now` и `--log-utc-offset` (метки fail2ban наивные, в зоне хоста; лог модерации
пишет Django с `TIME_ZONE = 'UTC'`, его метки всегда читаются в UTC),
`--no-host --dry-run`. Тест держит окно, исключение своих адресов, пороги ⚠ и дельты.
Раздел «Бэкап базы» при `--no-host` включается флагами `--backup-dir` и
`--backup-s3-listing` (файл с выводом `aws s3 ls`); доставку обеих копий
установщиком проверяет `__tests__/scripts/db-backup-freshness.test.ts`.

## Принуждение на nginx (#2823)

С 27.10.2026 два предупреждения отчёта закрыты на nginx бэка
(`../metravel-backend/deploy/prod/nginx/nginx.conf`):

- `location = /admin/login/` использует ту же зону `login`, что и вход API:
  5 запросов в минуту с адреса, `burst=3`, отказ — 429 с `Retry-After: 12`.
  Бюджет общий: подбор к админке исчерпывает и вход API с того же адреса.
  Отказы в зоне `login` — штатная защита, на порог ⚠ `limit_req` не влияют.
  ⚠ поднимают только POST, дошедшие до проверки пароля (не 403 CSRF и не 429).
- `map $http_user_agent $closed_crawler` — те же роботы, что закрыты целиком
  (`Disallow: /`) в `public/robots.txt`. Они получают 403 до маршрутизации,
  кроме `/robots.txt`. Список один: закрыли робота в robots.txt — добавить его
  в map бэка тем же релизом nginx. Расхождение ловит отчёт: закрытому роботу
  «отдано» ≥50 → ⚠ со ссылкой на map.

**fail2ban для `/admin/login/` не заводим.** nginx пишет только в поток
контейнера (`docker logs`), файла для jail на хосте нет; jail и его
`logpath` на журнал Docker требуют root, а `sudo` у `sx3` с паролем. Зона
`login` уже ограничивает адрес пятью попытками в минуту, и до Django доходят
лишь они. Пересмотреть, если отчёт несколько дней подряд показывает ⚠
«дошли до проверки пароля» с одних и тех же адресов.

## Что отчёт не делает

Не блокирует адреса и роботов сам (это делают fail2ban и nginx бэка, см. выше),
не шлёт алерты чаще раза в сутки — для почты приложения это #2717, для CPU/памяти/
диска — `monitor.sh`. Связанные разборы: #1996/#2038 (fail2ban), #2189/#2720/#2823 (роботы, вход в админку).

## Автобан веб-сканеров (#3502)

С 28.11.2026 на хосте работает jail `metravel-nginx-scanner`: адрес, который за
сутки трижды запросил путь, существующий только у чужих стеков (файлы `.env*`,
`id_rsa`, `*.php`, `wp-*`, дампы `*.sql`/`*.bak`, `docker-compose.yml`,
`settings.py`; любой путь внутри `.git/`, `.svn/`, `.aws/`, `.ssh/`, `.idea/`,
`.vscode/`, `cgi-bin/`, `actuator/` и т.п.), банится навсегда на всех портах
(nftables, цепочки input и forward — forward закрывает опубликованные docker-порты
80/443). Роботы поисковиков по User-Agent не банятся. Свои адреса jail берёт из
`[DEFAULT] ignoreip` в `jail.local` и добавляет docker-подсети и IPv6 хоста.
В отчёте баны видны строкой «Другие jail».

- Источник: `scripts/ops/fail2ban/` (фильтр, jail, синхронизатор пути лога,
  таймер systemd, drop-in `fail2ban.service.d`, `install.sh`).
- Залить и проверить фильтр на живом логе без root:
  `bash scripts/enable-prod-nginx-scanner-ban.sh --test`.
- Установить или обновить: `bash scripts/enable-prod-nginx-scanner-ban.sh` заливает
  файлы и печатает команду `ssh -t <host> 'sudo bash ~/metravel-f2b-install/install.sh <адрес>'`,
  её владелец выполняет сам (root, пароль sudo). `<адрес>` — тот, с которого хост
  видит машину владельца; в репозитории его нет. Установщик собирает конфиг в
  копии `/etc/fail2ban`: дописывает адрес в `[DEFAULT] ignoreip` (бэкап
  `jail.local.bak-3502-*`, только если строка изменилась), кладёт файлы,
  проверяет фильтр `fail2ban-regex` и конфиг `fail2ban-client -c <копия> -t`.
  Только после этого переносит файлы в `/etc`, перезагружает fail2ban и банит
  адреса с ≥3 запросами сканера в текущем логе, кроме действующего `ignoreip`
  jail'а (`banip` сам `ignoreip` не проверяет).
- Лог nginx — json-file Docker; при пересоздании контейнера путь меняется.
  Таймер `metravel-f2b-nginx-logpath.timer` раз в 5 минут переписывает
  `jail.d/metravel-nginx-scanner.local` и перезагружает jail. Jail включает
  только этот `.local` и только при существующем файле лога: logpath без файла
  в fail2ban 1.0.2 валит разбор всего конфига, и при старте не поднялись бы
  sshd-jail'ы. Лог исчез — jail выключается до появления контейнера; тот же
  синхронизатор в режиме `--offline` стоит `ExecStartPre` у `fail2ban.service`.
- Снять ложный бан: `sudo fail2ban-client set metravel-nginx-scanner unbanip <ip>`.
  При смене домашнего адреса владельца — переустановка с машины владельца:
  новый адрес допишется в `[DEFAULT] ignoreip`.
- Новый путь сканера добавлять в `_dir` или `_file` фильтра и проверять `--test`
  на прод-логе: ноль совпадений у наших адресов и у настоящих посетителей.

# systemd: сервисы, таймеры, журнал

> Основы Linux и процесс загрузки — [Linux: основы](linux.md). Где разместить свой сервис и полный юнит с защитой — [Linux: каталоги](linux-filesystem.md). Диагностика сервера — [Linux: диагностика](linux-troubleshooting.md). Прокси для сервисов — [Прокси](proxy.md).

**systemd** — система инициализации и управления сервисами почти во всех современных дистрибутивах (Ubuntu, Debian, RHEL/Rocky/Alma, Fedora, Arch). Это процесс с **PID 1**: ядро запускает его первым, а он поднимает всё остальное и следит за этим до выключения.

Для DevOps systemd — это:

* запуск своих приложений как сервисов с автоперезапуском;
* `docker`, `containerd`, `kubelet`, `nginx`, `postgresql` — всё это systemd-сервисы, их нужно уметь чинить;
* журнал (`journalctl`) — первое место, где искать ошибку;
* таймеры вместо cron;
* ограничения ресурсов и изоляция сервисов через cgroups.

## Чем systemd лучше старого init

| | SysV init (старый) | systemd |
|---|---|---|
| Описание сервиса | shell-скрипт в `/etc/init.d/` на сотни строк | декларативный юнит-файл на 10–20 строк |
| Запуск при загрузке | последовательно, по номерам | **параллельно**, по зависимостям |
| Перезапуск при падении | нет, нужен отдельный супервизор | `Restart=on-failure` |
| Логи | каждый пишет куда хочет | единый журнал `journald` с метаданными |
| Учёт процессов | PID-файлы, процессы теряются | каждый сервис в своей **cgroup** — systemd видит все его процессы |
| Ограничение ресурсов | вручную | `MemoryMax=`, `CPUQuota=` в юните |

## Юниты

Всё, чем управляет systemd, — **юниты** (units). Тип юнита — по расширению файла:

| Тип | Что описывает | Пример |
|---|---|---|
| `.service` | процесс/демон | `nginx.service`, `docker.service` |
| `.timer` | запуск по расписанию (замена cron) | `logrotate.timer`, `certbot.timer` |
| `.target` | группа юнитов, «точка» загрузки (аналог runlevel) | `multi-user.target`, `network-online.target` |
| `.socket` | слушать сокет и запускать сервис при первом подключении | `docker.socket`, `ssh.socket` |
| `.mount`, `.automount` | точки монтирования (генерируются из `/etc/fstab`) | `var-lib-docker.mount` |
| `.path` | запуск сервиса при изменении файла/каталога | |
| `.slice`, `.scope` | группы процессов для ограничения ресурсов (cgroups) | `system.slice`, `user.slice` |
| `.device` | устройства (генерируются из udev) | |

Имя юнита можно писать без `.service`: `systemctl status nginx` = `systemctl status nginx.service`.

### Где лежат юниты

| Каталог | Кто пишет | Приоритет |
|---|---|---|
| `/etc/systemd/system/` | **администратор** — свои юниты и переопределения | **высший** |
| `/run/systemd/system/` | создаются во время работы, исчезают при перезагрузке | средний |
| `/usr/lib/systemd/system/` (на Debian/Ubuntu ещё `/lib/systemd/system/`) | **пакеты** | низший |
| `~/.config/systemd/user/` | пользовательские сервисы (`systemctl --user`) | — |

> **Не правь файлы в `/usr/lib/systemd/system/`** — обновление пакета их перезапишет. Свои юниты — в `/etc/systemd/system/`, изменения чужих — через drop-in (ниже).

```bash
systemctl cat nginx                  # итоговый юнит + все drop-in, с путями к файлам
systemctl show nginx -p FragmentPath -p DropInPaths
systemctl list-unit-files --type=service
```

## systemctl

| Команда | Что делает |
|---|---|
| `start` / `stop` | запустить / остановить сейчас |
| `restart` | остановить и запустить (обрыв соединений) |
| `reload` | перечитать конфиг **без остановки** (если сервис умеет, `ExecReload=`) |
| `reload-or-restart` | reload, если поддерживается, иначе restart |
| `enable` / `disable` | включить / выключить **автозапуск при загрузке** (не запускает сейчас!) |
| `enable --now` | автозапуск + запустить сейчас |
| `status` | состояние, PID, память, последние строки лога |
| `is-active` / `is-enabled` / `is-failed` | короткая проверка для скриптов (код выхода 0/не 0) |
| `mask` / `unmask` | **запретить** запуск совсем (даже вручную и как зависимость) |
| `daemon-reload` | перечитать юнит-файлы после изменений |
| `edit <unit>` | создать drop-in в редакторе (сам сделает daemon-reload) |
| `cat <unit>` | показать итоговый юнит со всеми drop-in |
| `show <unit> -p Prop` | значение свойства (`MainPID`, `Environment`, `ActiveState`, `NRestarts`) |
| `list-units --failed` (= `--failed`) | упавшие юниты |
| `list-units --type=service --state=running` | работающие сервисы |
| `list-dependencies <unit>` | дерево зависимостей |
| `kill -s HUP <unit>` | отправить сигнал процессам сервиса |
| `reset-failed` | сбросить состояние `failed` и счётчик перезапусков |

```bash
sudo systemctl enable --now nginx
systemctl is-active --quiet nginx && echo running
systemctl show nginx -p MainPID -p ActiveState -p SubState -p NRestarts
systemctl --failed
```

> **`enable` ≠ `start`.** `enable` только создаёт симлинк для автозапуска при следующей загрузке. Сервис после `enable` **не работает**, пока его не запустить (`start` или `enable --now`). И наоборот: `start` без `enable` — после перезагрузки сервис не поднимется.

### Читаем systemctl status

```
● myapp.service - My App
     Loaded: loaded (/etc/systemd/system/myapp.service; enabled; preset: enabled)
    Drop-In: /etc/systemd/system/myapp.service.d
             └─override.conf
     Active: active (running) since Fri 2026-12-05 10:12:01 MSK; 2h 3min ago
   Main PID: 1234 (python3)
      Tasks: 5 (limit: 4613)
     Memory: 48.2M (max: 512.0M available: 463.8M)
        CPU: 12.345s
     CGroup: /system.slice/myapp.service
             └─1234 /opt/myapp/venv/bin/python3 /opt/myapp/app.py

Dec 05 10:12:01 web1 systemd[1]: Started myapp.service - My App.
Dec 05 10:12:02 web1 python3[1234]: INFO listening on 0.0.0.0:8000
```

| Строка | Что смотреть |
|---|---|
| `Loaded:` | откуда юнит, **enabled/disabled** (автозапуск), `masked`, `not-found` |
| `Drop-In:` | какие переопределения применены |
| `Active:` | **`active (running)`** — работает; `inactive (dead)` — остановлен; **`failed`** — упал; `activating (auto-restart)` — падает и перезапускается |
| `Main PID:` | главный процесс; при ошибке тут код выхода (`code=exited, status=1/FAILURE`) |
| `Memory: ... (max: ...)` | потребление и лимит из `MemoryMax=` |
| `CGroup:` | **все** процессы сервиса |
| последние строки | хвост журнала — часто там уже видна причина |

## Юнит-файл сервиса

### Минимальный

```ini
# /etc/systemd/system/myapp.service
[Unit]
Description=My App
After=network-online.target
Wants=network-online.target

[Service]
User=myapp
ExecStart=/opt/myapp/venv/bin/python3 /opt/myapp/app.py
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload                # после создания или правки юнита
sudo systemctl enable --now myapp
systemctl status myapp
journalctl -u myapp -f
```

### Полный, с разбором

```ini
[Unit]
Description=My App API
Documentation=https://git.example.com/team/myapp
After=network-online.target postgresql.service   # запускать ПОСЛЕ (порядок)
Wants=network-online.target                      # желательно, чтобы сеть была поднята (мягкая зависимость)
Requires=postgresql.service                      # без БД не стартовать; упала БД — остановится и myapp
StartLimitIntervalSec=60                         # не больше 5 перезапусков за 60 секунд,
StartLimitBurst=5                                #   иначе — failed (start-limit-hit)

[Service]
Type=exec                                        # как systemd понимает, что сервис запустился (ниже)
User=myapp
Group=myapp
WorkingDirectory=/opt/myapp/current
Environment=PYTHONUNBUFFERED=1                   # иначе логи Python копятся в буфере и не видны в journal
EnvironmentFile=/etc/myapp/myapp.env             # KEY=value построчно; "-" перед путём — файл необязателен
ExecStartPre=/opt/myapp/current/bin/check-config /etc/myapp/config.yaml
ExecStart=/opt/myapp/current/bin/myapp --config /etc/myapp/config.yaml
ExecReload=/bin/kill -HUP $MAINPID               # как сделать reload
Restart=on-failure
RestartSec=5                                     # пауза перед перезапуском
TimeoutStartSec=60
TimeoutStopSec=30                                # после SIGTERM ждать 30 с, потом SIGKILL
KillSignal=SIGTERM
LimitNOFILE=65535                                # лимит открытых файлов (вместо ulimit)

[Install]
WantedBy=multi-user.target                       # enable = «запускать при обычной загрузке»
```

Расширенный вариант с каталогами `StateDirectory=`, `LogsDirectory=` и `ProtectSystem=strict` — в [Linux: каталоги](linux-filesystem.md), раздел «Пример: правильный деплой своего сервиса».

### Порядок и зависимости — это разное

Самая частая путаница: **`After=` задаёт только порядок, а `Requires=`/`Wants=` — только зависимость.** Обычно нужны оба.

| Директива | Что делает |
|---|---|
| `Wants=B` | при запуске A запустить и B; если B упал — A **продолжит** работу (мягкая зависимость) |
| `Requires=B` | при запуске A запустить B; если B не запустился или **остановлен** — остановить и A |
| `BindsTo=B` | как `Requires`, но A остановится, даже если B просто исчез (устройство, mount) |
| `PartOf=B` | `restart`/`stop` B распространяется на A (группа связанных сервисов) |
| `After=B` | если оба запускаются, A стартует **после** того, как B запустился |
| `Before=B` | наоборот |
| `Conflicts=B` | A и B не могут работать одновременно |

```ini
Requires=postgresql.service     # без After= оба запустятся ПАРАЛЛЕЛЬНО — app может стартовать раньше БД
After=postgresql.service        # вот теперь — по порядку
```

### network.target и network-online.target

* `network.target` — сетевой стек **начал** настраиваться. Адреса ещё может не быть.
* `network-online.target` — сеть **настроена** (есть адрес, маршрут).

Если приложение при старте подключается к базе, API или DNS — нужно:

```ini
After=network-online.target
Wants=network-online.target
```

Иначе после перезагрузки сервера сервис падает с `Name or service not known`/`Network is unreachable`, а после ручного `restart` — работает.

### Type= — как systemd понимает, что сервис запустился

| Type | Когда «запущен» | Для чего |
|---|---|---|
| `simple` (по умолчанию) | сразу после `fork()` | процесс работает на переднем плане |
| `exec` | после успешного `exec()` бинарника | то же, но опечатка в пути к бинарнику сразу даст ошибку `start` — **рекомендуется для своих сервисов** |
| `notify` | процесс сам сообщит `READY=1` через `sd_notify` | nginx (в новых версиях), PostgreSQL, сервисы, которые умеют уведомлять |
| `forking` | родительский процесс завершился, остался демон | старые демоны, которые сами уходят в фон; нужен `PIDFile=` |
| `oneshot` | процесс **завершился** успешно | скрипты: миграции, настройка при загрузке, задачи таймеров |
| `idle` | как `simple`, но после остальных задач загрузки | редко |

> Свой сервис **не должен сам уходить в фон** (daemonize, `&`, `nohup`). Пусть работает на переднем плане и пишет в stdout — systemd сам сделает его демоном, соберёт логи и перезапустит.

### Restart=

| Значение | Перезапускать, когда процесс |
|---|---|
| `no` (по умолчанию) | никогда |
| `on-failure` | завершился с ненулевым кодом, убит сигналом, таймаут, watchdog — **основной выбор** |
| `on-abnormal` | убит сигналом, таймаут (но не при обычном ненулевом коде) |
| `always` | завершился как угодно, даже с кодом 0 |

Защита от бесконечного цикла перезапусков: если сервис падает чаще, чем `StartLimitBurst` раз за `StartLimitIntervalSec` (по умолчанию 5 раз за 10 секунд), systemd прекращает попытки — статус `failed` с причиной **`start-limit-hit`**. После исправления:

```bash
sudo systemctl reset-failed myapp
sudo systemctl start myapp
```

### ExecStart — не shell

`ExecStart=` выполняется **без shell**: не работают `|`, `>`, `&&`, `*`, `~`, а переменные — только в виде `$VAR`/`${VAR}` из `Environment`.

```ini
ExecStart=/usr/bin/myapp --port 8000                         # путь — абсолютный
ExecStart=/bin/sh -c 'exec /usr/bin/myapp >> /var/log/x 2>&1' # если shell действительно нужен
ExecStartPre=-/usr/bin/rm -f /run/myapp/old.sock             # "-" — ошибку игнорировать
```

Полезные подстановки: `$MAINPID` (PID главного процесса), `%i` (параметр шаблона), `%n` (имя юнита), `%h` (домашний каталог пользователя).

### Шаблоны: несколько экземпляров одного сервиса

```ini
# /etc/systemd/system/worker@.service
[Unit]
Description=Worker %i

[Service]
User=myapp
ExecStart=/opt/myapp/current/bin/worker --queue %i
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now worker@emails worker@reports
systemctl status 'worker@*'
```

### oneshot: задача при загрузке

```ini
# /etc/systemd/system/sysctl-tuning.service
[Unit]
Description=Apply custom kernel tuning
After=local-fs.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/tune-kernel.sh
RemainAfterExit=yes          # после завершения считать сервис active (иначе будет inactive)

[Install]
WantedBy=multi-user.target
```

## Drop-in: изменить чужой сервис

Нужно поменять юнит из пакета (nginx, docker, kubelet) — **не копируй и не правь файл**, а создай drop-in, который переопределит только нужные строки:

```bash
sudo systemctl edit nginx
```

```ini
# /etc/systemd/system/nginx.service.d/override.conf
[Service]
LimitNOFILE=65535
Restart=on-failure
RestartSec=3
```

```bash
systemctl cat nginx            # видно и оригинал, и override.conf
sudo systemctl restart nginx
sudo systemctl revert nginx    # удалить все drop-in и вернуть как было
```

**Ловушка со списками.** `ExecStart=`, `Environment=` и некоторые другие директивы **накапливаются**. Чтобы заменить `ExecStart`, его нужно сначала очистить пустым значением:

```ini
[Service]
ExecStart=
ExecStart=/usr/sbin/nginx -g 'daemon on; master_process on; worker_rlimit_nofile 65535;'
```

Без пустой строки получится два `ExecStart` и ошибка `Service has more than one ExecStart= setting`.

`systemctl edit --full nginx` копирует **весь** юнит в `/etc/systemd/system/` — тогда обновления пакета для него перестанут применяться. Обычно лучше drop-in.

## Таймеры вместо cron

Таймер — пара юнитов: **`.service`** (что делать, обычно `Type=oneshot`) и **`.timer`** (когда). Имена совпадают.

```ini
# /etc/systemd/system/db-backup.service
[Unit]
Description=PostgreSQL backup

[Service]
Type=oneshot
User=backup
ExecStart=/usr/local/bin/pg-backup.sh
```

```ini
# /etc/systemd/system/db-backup.timer
[Unit]
Description=Daily PostgreSQL backup

[Timer]
OnCalendar=*-*-* 03:00:00      # каждый день в 03:00
RandomizedDelaySec=15min       # случайная задержка — чтобы 100 серверов не били по хранилищу одновременно
Persistent=true                # если сервер был выключен в 03:00 — выполнить сразу после включения

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now db-backup.timer     # включается ТАЙМЕР, не сервис
systemctl list-timers                           # когда следующий и предыдущий запуск
sudo systemctl start db-backup.service          # выполнить прямо сейчас (проверка)
journalctl -u db-backup.service                 # результат прошлых запусков
```

### Расписание

| Запись | Когда |
|---|---|
| `OnCalendar=hourly` / `daily` / `weekly` / `monthly` | в начале часа / в 00:00 / в понедельник 00:00 / 1-го числа |
| `OnCalendar=*-*-* 03:00:00` | каждый день в 03:00 |
| `OnCalendar=Mon..Fri 09:30` | по будням в 09:30 |
| `OnCalendar=*:0/15` | каждые 15 минут |
| `OnCalendar=*-*-01 04:00` | 1-го числа каждого месяца в 04:00 |
| `OnBootSec=5min` | через 5 минут после загрузки |
| `OnUnitActiveSec=1h` | через час после предыдущего запуска (вместе с `OnBootSec`) |

```bash
systemd-analyze calendar 'Mon..Fri 09:30'         # проверить выражение: покажет следующее срабатывание
systemd-analyze calendar --iterations=3 '*:0/15'
```

### cron или таймер

| | cron | systemd timer |
|---|---|---|
| Логи | надо самому перенаправлять, иначе письмо на почту | автоматически в journal (`journalctl -u name`) |
| Пропущенный запуск (сервер был выключен) | теряется | `Persistent=true` — выполнится после включения |
| Параллельные запуски | могут наложиться друг на друга | не запустится, пока предыдущий не закончился |
| Окружение, лимиты, пользователь | минимальное окружение cron | всё из юнита: `User=`, `Environment=`, `MemoryMax=`, защита |
| Ручной запуск «как по расписанию» | нет | `systemctl start name.service` |
| Простота | одна строка | два файла |

Разовая задача без файлов:

```bash
sudo systemd-run --on-calendar='*-*-* 23:00' --unit=one-off-cleanup /usr/local/bin/cleanup.sh
sudo systemd-run --on-active=30m /usr/bin/systemctl restart myapp     # через 30 минут
```

## Targets и загрузка

**Target** — группа юнитов, «состояние системы». Аналог runlevel из старого init.

| Target | Что значит | Старый runlevel |
|---|---|---|
| `poweroff.target` | выключение | 0 |
| `rescue.target` | однопользовательский режим, базовые сервисы | 1 |
| `multi-user.target` | обычный сервер без графики | 3 |
| `graphical.target` | с графическим интерфейсом | 5 |
| `reboot.target` | перезагрузка | 6 |
| `emergency.target` | минимум: только корень в read-only, shell | — |
| `network-online.target` | сеть настроена | — |
| `timers.target` | все включённые таймеры | — |

```bash
systemctl get-default                        # во что грузится система
sudo systemctl set-default multi-user.target
sudo systemctl isolate rescue.target         # перейти в режим сейчас (осторожно по SSH — оборвёт сеть)
```

`WantedBy=multi-user.target` в `[Install]` значит: «`enable` — добавить этот сервис в состав `multi-user.target`», то есть запускать при обычной загрузке.

## journald и journalctl

Всё, что сервис пишет в stdout/stderr, systemd собирает в **журнал** вместе с метаданными (юнит, PID, пользователь, приоритет, время).

| Команда | Что показывает |
|---|---|
| `journalctl -u nginx` | логи юнита |
| `journalctl -u nginx -f` | в реальном времени |
| `journalctl -u nginx -n 100 --no-pager` | последние 100 строк (для скриптов и копирования) |
| `journalctl -u nginx -e` | открыть сразу в конце |
| `journalctl -u nginx --since "10 min ago"` | за последние 10 минут |
| `journalctl --since "2026-12-05 10:00" --until "2026-12-05 11:00"` | за интервал |
| `journalctl -b` / `-b -1` | с текущей загрузки / с **предыдущей** (почему упал сервер) |
| `journalctl --list-boots` | список загрузок |
| `journalctl -p err -b` | только ошибки и серьёзнее с момента загрузки |
| `journalctl -k` | сообщения ядра (как `dmesg`): OOM killer, диски, сеть |
| `journalctl -u nginx -u php-fpm` | несколько юнитов сразу |
| `journalctl _PID=1234` / `_UID=1001` / `_COMM=sshd` | по полям |
| `journalctl -t myscript` | по идентификатору (`logger -t myscript ...`) |
| `journalctl -g 'timeout|refused'` | поиск по regex (`--grep`) |
| `journalctl -u nginx -o json-pretty` | все поля записи |
| `journalctl -u nginx -o cat` | только текст сообщений, без даты и хоста |
| `journalctl -x` | с пояснениями к сообщениям systemd |
| `journalctl --user -u myjob` | пользовательские сервисы |

### Приоритеты

| Номер | Имя | `-p` |
|---|---|---|
| 0 | emerg | |
| 1 | alert | |
| 2 | crit | |
| 3 | **err** | `-p err` → 0–3 |
| 4 | warning | `-p warning` → 0–4 |
| 5 | notice | |
| 6 | info | |
| 7 | debug | |

### Место и хранение

```bash
journalctl --disk-usage                      # сколько занимает журнал
sudo journalctl --vacuum-size=500M           # оставить не больше 500 МБ
sudo journalctl --vacuum-time=14d            # удалить старше 14 дней
```

```ini
# /etc/systemd/journald.conf.d/size.conf
[Journal]
Storage=persistent        # хранить на диске (/var/log/journal), а не только в памяти (/run/log/journal)
SystemMaxUse=1G           # не больше 1 ГБ
MaxRetentionSec=30day
```

```bash
sudo systemctl restart systemd-journald
```

> Если `journalctl -b -1` пишет `Specifier '-1' out of range` — журнал хранится только в памяти и пропадает при перезагрузке. Включи `Storage=persistent` (или создай каталог `/var/log/journal`).

### Писать в журнал из скриптов

```bash
logger -t backup "backup finished: 2.1G"        # syslog-совместимо, попадёт в журнал
echo "hello" | systemd-cat -t myscript -p warning
journalctl -t backup -n 5
```

## Ресурсы: cgroups

Каждый сервис живёт в своей cgroup, поэтому лимиты задаются прямо в юните:

```ini
[Service]
MemoryHigh=400M        # «мягкий» лимит: выше — ядро начинает активно отбирать память
MemoryMax=512M         # жёсткий: выше — OOM killer внутри cgroup сервиса
CPUQuota=150%          # не больше 1.5 ядра
CPUWeight=50           # приоритет CPU относительно других (по умолчанию 100)
TasksMax=256           # максимум процессов/потоков (защита от fork-бомбы)
IOWeight=50
```

```bash
sudo systemctl set-property myapp MemoryMax=1G     # поменять на лету (и сохранить в drop-in)
systemd-cgtop                                      # top по cgroups: кто ест CPU/память
systemd-cgls                                       # дерево cgroups и процессов
```

Если сервис убит по лимиту памяти, в `systemctl status` будет `Failed with result 'oom-kill'`.

> **Kubernetes и cgroups.** kubelet и containerd должны использовать один **cgroup-драйвер** — на системах с systemd это `systemd` (`SystemdCgroup = true` в `/etc/containerd/config.toml`, `cgroupDriver: systemd` в конфиге kubelet). Несовпадение — частая причина нестабильных нод.

## Изоляция и защита сервиса

```ini
[Service]
NoNewPrivileges=yes             # нельзя повысить права (setuid, sudo)
ProtectSystem=strict            # вся ФС только для чтения...
ReadWritePaths=/var/lib/myapp   # ...кроме перечисленных
ProtectHome=yes                 # /home, /root недоступны
PrivateTmp=yes                  # свой /tmp
PrivateDevices=yes              # нет доступа к устройствам
ProtectKernelTunables=yes
ProtectControlGroups=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
AmbientCapabilities=CAP_NET_BIND_SERVICE   # слушать порт 80/443 без root
```

```bash
systemd-analyze security myapp      # оценка «незащищённости» от 0 до 10 и что можно включить
```

`DynamicUser=yes` — systemd сам создаёт временного пользователя на время работы сервиса: не нужно `useradd`.

## Пользовательские сервисы

Сервис от своего пользователя, без root:

```bash
mkdir -p ~/.config/systemd/user
# ~/.config/systemd/user/devserver.service — тот же формат, WantedBy=default.target
systemctl --user daemon-reload
systemctl --user enable --now devserver
journalctl --user -u devserver -f

sudo loginctl enable-linger $USER    # иначе пользовательские сервисы останавливаются при выходе из SSH
```

## systemd-analyze

| Команда | Что делает |
|---|---|
| `systemd-analyze` | сколько заняла загрузка |
| `systemd-analyze blame` | какие юниты грузились дольше всего |
| `systemd-analyze critical-chain` | цепочка, которая задержала загрузку |
| `systemd-analyze plot > boot.svg` | диаграмма загрузки |
| `systemd-analyze verify /etc/systemd/system/myapp.service` | **проверить юнит на ошибки** до запуска |
| `systemd-analyze calendar '...'` | проверить выражение `OnCalendar` |
| `systemd-analyze security <unit>` | оценка защищённости |
| `systemd-analyze cat-config systemd/journald.conf` | итоговый конфиг со всеми drop-in |

## Другие компоненты systemd

| Утилита | Для чего |
|---|---|
| `hostnamectl` | имя хоста: `hostnamectl set-hostname web1` |
| `timedatectl` | время, часовой пояс, NTP: `timedatectl set-timezone Europe/Moscow` |
| `localectl` | локаль и раскладка |
| `resolvectl` | DNS через `systemd-resolved`: `resolvectl status`, `resolvectl query example.com` |
| `networkctl` | сеть через `systemd-networkd` |
| `loginctl` | сессии пользователей |
| `systemd-tmpfiles` | создание и очистка временных файлов и каталогов (`/etc/tmpfiles.d/`) |
| `systemd-run` | запустить команду как временный юнит: `systemd-run --scope -p MemoryMax=1G ./heavy.sh` |

> **DNS и systemd-resolved.** На Ubuntu в `/etc/resolv.conf` стоит `nameserver 127.0.0.53` — это локальный stub-резолвер systemd. Настоящие DNS-серверы смотри в `resolvectl status`. Контейнеры и CoreDNS не могут обращаться к `127.0.0.53` хоста — поэтому kubelet и Docker используют `/run/systemd/resolve/resolv.conf`.

## Диагностика: сервис не запускается

```bash
systemctl status myapp                       # 1. статус и код выхода
journalctl -u myapp -n 50 --no-pager         # 2. что писал сервис
journalctl -xeu myapp                        # 3. с пояснениями systemd
systemctl cat myapp                          # 4. какой юнит реально применяется
systemd-analyze verify /etc/systemd/system/myapp.service    # 5. ошибки в юните
sudo -u myapp /opt/myapp/current/bin/myapp --config /etc/myapp/config.yaml   # 6. запустить руками от того же пользователя
```

| Что в status / journal | Причина | Решение |
|---|---|---|
| `status=203/EXEC` | бинарник не найден, нет прав на выполнение, у скрипта нет shebang | абсолютный путь, `chmod +x`, `#!/bin/bash` в первой строке |
| `status=217/USER` | пользователя из `User=` не существует | `useradd --system ...` или `DynamicUser=yes` |
| `status=200/CHDIR` | нет `WorkingDirectory` | создать каталог / поправить путь |
| `status=226/NAMESPACE` | каталог из `ReadWritePaths=` не существует (при `ProtectSystem`) | создать каталог или `StateDirectory=` |
| `code=exited, status=1/FAILURE` | ошибка самого приложения | смотреть его логи в `journalctl -u` |
| `Failed with result 'oom-kill'` | превышен `MemoryMax=` | поднять лимит или искать утечку |
| `start-limit-hit` / `Start request repeated too quickly` | слишком частые падения | исправить причину, `systemctl reset-failed` |
| `Unit myapp.service not found` | опечатка в имени или юнит не в `/etc/systemd/system` | `systemctl list-unit-files | grep myapp`, `daemon-reload` |
| `Unit myapp.service is masked` | сервис запрещён | `systemctl unmask` |
| `Warning: The unit file ... changed on disk` | правили юнит без `daemon-reload` | `systemctl daemon-reload` |
| `Job for myapp.service failed because a timeout was exceeded` | `Type=notify`/`forking` не сообщил о готовности за `TimeoutStartSec` | правильный `Type=`; для своих сервисов — `exec` |
| Работает после `restart`, но не после перезагрузки | старт раньше сети или БД | `After=` + `Wants=network-online.target`, зависимость от БД |
| Переменные окружения не видны сервису | заданы в `/etc/environment` / `.bashrc` | `Environment=` / `EnvironmentFile=` в юните |
| Логов Python не видно в journal | буферизация stdout | `Environment=PYTHONUNBUFFERED=1` |

## Частые ошибки

| Ошибка | Последствие | Как правильно |
|---|---|---|
| Правка юнита в `/usr/lib/systemd/system/` | изменения пропадут при обновлении пакета | drop-in через `systemctl edit` |
| Забыли `daemon-reload` | работает старая версия юнита | `daemon-reload` после каждой правки файла |
| `enable` без `start` (или наоборот) | сервис не работает сейчас / не поднимется после перезагрузки | `enable --now` |
| `After=` без `Requires=`/`Wants=` (или наоборот) | нет зависимости / нет порядка | обычно оба |
| Сервис сам уходит в фон (`&`, `daemon`) при `Type=simple` | systemd считает его упавшим | процесс на переднем плане, `Type=exec` |
| shell-конструкции в `ExecStart` | `|`, `>`, `&&` передаются как аргументы | `/bin/sh -c '...'` или скрипт |
| Нет `Restart=` | упал ночью — лежит до утра | `Restart=on-failure` |
| Сервис от root без причины | взлом сервиса = root на сервере | `User=`, защита из раздела выше |
| Журнал только в памяти | после падения сервера логов нет | `Storage=persistent` |
| `systemctl edit --full` для мелкой правки | юнит «отрывается» от обновлений пакета | обычный `systemctl edit` |

## Best Practices

* **Свои юниты — в `/etc/systemd/system/`, изменения чужих — через drop-in.**
* **Процесс на переднем плане, логи в stdout**, `Type=exec`, `Restart=on-failure`.
* **Отдельный пользователь** и защита (`NoNewPrivileges`, `ProtectSystem`, `PrivateTmp`); проверка — `systemd-analyze security`.
* **Лимиты ресурсов** (`MemoryMax`, `TasksMax`) для всего, что может разрастись.
* **Таймеры вместо cron** для серверных задач: логи, `Persistent`, без наложений.
* **Постоянный журнал с лимитом размера.**
* **`systemd-analyze verify` перед деплоем**, юниты — в git и через Ansible.

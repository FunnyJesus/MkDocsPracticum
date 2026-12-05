# Прокси: настройка и инструменты

> Сети — [Сети](networking.md). Reverse proxy — [Nginx](nginx.md). Прокси в curl — [curl](curl.md). SOCKS через SSH — [SSH](ssh.md). Кеширующий registry — [Registry](registry.md).

**Прокси** — посредник между клиентом и сервером: клиент отправляет запрос прокси, а тот — дальше от своего имени. В DevOps прокси встречается в двух ролях:

* **на выход (egress)** — корпоративная сеть или закрытый контур, где серверы ходят в интернет только через прокси. Отсюда половина проблем «apt/pip/docker pull не работает»;
* **на вход** — reverse proxy перед приложениями (Nginx, HAProxy, Envoy, Ingress). Это отдельная тема — см. [Nginx](nginx.md).

Эта страница — в основном про первую роль: как заставить все инструменты ходить через прокси и как это диагностировать.

## Виды прокси

| Вид | Где стоит | Кто о нём знает | Примеры |
|---|---|---|---|
| **Forward proxy** | перед **клиентами** | клиент явно настроен на прокси | Squid, корпоративный прокси, tinyproxy |
| **Reverse proxy** | перед **серверами** | клиент не знает, думает, что говорит с сервером | Nginx, HAProxy, Envoy, Traefik, Ingress |
| **Transparent proxy** | на маршруте трафика | клиент **не настроен** — трафик перехватывается сетью (iptables, роутер) | Squid в intercept-режиме, корпоративный шлюз |
| **TLS-inspecting (MITM)** | forward/transparent, который **расшифровывает HTTPS** | клиент видит сертификат, выпущенный корпоративным CA | корпоративные шлюзы безопасности |

### Протоколы прокси

| Протокол | Как работает | Схема в URL |
|---|---|---|
| **HTTP proxy** для `http://` | клиент шлёт прокси обычный запрос с полным URL (`GET http://site/path`), прокси видит всё | `http://proxy:3128` |
| **HTTP proxy для `https://`** (метод `CONNECT`) | клиент просит `CONNECT site:443`, прокси открывает TCP-туннель, дальше идёт зашифрованный TLS — прокси видит только домен | `http://proxy:3128` (да, `http://` — это протокол **до прокси**) |
| **HTTPS proxy** | соединение **до самого прокси** тоже в TLS | `https://proxy:3129` |
| **SOCKS5** | универсальный TCP-туннель, не только HTTP (SSH, базы данных) | `socks5://host:1080` |
| **SOCKS5h** | то же, но **DNS тоже резолвит прокси** (важно для внутренних имён) | `socks5h://host:1080` |

```bash
curl -v -x http://proxy.corp:3128 https://example.com 2>&1 | grep -E "CONNECT|Proxy|HTTP/"
# > CONNECT example.com:443 HTTP/1.1
# < HTTP/1.1 200 Connection established        ← туннель открыт, дальше TLS с example.com
```

## Переменные окружения

Большинство консольных инструментов (curl, wget, pip, git, apt, Docker CLI, kubectl, helm, terraform, Go- и Python-программы) берут прокси из переменных:

```bash
export http_proxy=http://proxy.corp:3128
export https_proxy=http://proxy.corp:3128        # для https:// — обычно тот же http:// прокси (CONNECT)
export no_proxy=localhost,127.0.0.1,::1,.corp,.svc,.cluster.local,10.0.0.0/8,192.168.0.0/16
export HTTP_PROXY=$http_proxy HTTPS_PROXY=$https_proxy NO_PROXY=$no_proxy   # и в верхнем регистре
# export all_proxy=socks5h://127.0.0.1:1080      # для всех протоколов (curl)
```

> **`sudo` по умолчанию сбрасывает переменные окружения** (`env_reset` в sudoers). Поэтому `curl` у тебя работает через прокси, а `sudo apt update` — идёт напрямую и висит. Варианты: `sudo -E apt update` (сохранить окружение), `Defaults env_keep += "http_proxy https_proxy no_proxy HTTP_PROXY HTTPS_PROXY NO_PROXY"` в `/etc/sudoers.d/proxy` (через `visudo -f`), а для apt надёжнее всего — его собственный конфиг (ниже).

**Задавай обе формы — строчную и прописную.** Инструменты читают разное:

| Инструмент | Что читает |
|---|---|
| curl | `http_proxy` — **только строчными** (прописную `HTTP_PROXY` игнорирует из соображений безопасности); `https_proxy`/`HTTPS_PROXY`, `no_proxy`/`NO_PROXY` — обе |
| wget | строчные |
| Go-программы (Docker CLI, kubectl, helm, terraform) | обе, приоритет у прописных |
| Python `requests`, `pip` | обе |
| Node.js | сам **не читает**; npm — свой конфиг, библиотеки — по-разному |
| Java | **не читает**, нужны `-Dhttps.proxyHost=...` |

> Проверено на curl 8.7.1: с одной лишь `HTTP_PROXY=...` curl идёт напрямую, с `http_proxy=...` — через прокси.

### no_proxy — что идёт мимо прокси

Самая частая причина проблем: **внутренние адреса отправляются на внешний прокси**, а он о них ничего не знает → таймауты, 403, 503.

```bash
no_proxy=localhost,127.0.0.1,::1,.corp.example.com,.svc,.cluster.local,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.169.254
```

| Запись | Что исключает |
|---|---|
| `localhost`, `127.0.0.1`, `::1` | локальные сервисы |
| `.corp.example.com` или `corp.example.com` | домен и все поддомены (у большинства инструментов ведущая точка необязательна) |
| `10.0.0.0/8` | подсеть — **CIDR понимают** curl ≥ 7.86, Go, Python requests; **не понимают** wget и многие старые утилиты — там перечисляй хосты |
| `.svc`, `.cluster.local` | сервисы Kubernetes |
| `169.254.169.254` | metadata service облака (иначе cloud-init и агенты облака сломаются) |
| `*` | вообще без прокси |

Правила разбора `no_proxy` **не стандартизированы**: wildcard `*.corp` понимают не все, порты в записи — тоже. Самый совместимый вариант — домены с точкой в начале и отдельные IP.

### Логин и пароль прокси

```bash
export https_proxy=http://user:p%40ssw0rd@proxy.corp:3128     # спецсимволы в пароле — URL-кодировать (@ → %40)
curl -x http://proxy.corp:3128 -U user:password https://example.com
```

Пароль в переменной окружения виден в `/proc/<pid>/environ`, в `docker inspect`, в логах CI при `env`. Для прокси с авторизацией лучше выдавать сервисным учёткам отдельные логины или использовать прокси с авторизацией по IP.

## Где задавать прокси

### Для всей системы и пользователей

```bash
# /etc/environment — читается при входе (PAM); без export, просто KEY=value
http_proxy=http://proxy.corp:3128
https_proxy=http://proxy.corp:3128
no_proxy=localhost,127.0.0.1,.corp
HTTP_PROXY=http://proxy.corp:3128
HTTPS_PROXY=http://proxy.corp:3128
NO_PROXY=localhost,127.0.0.1,.corp
```

```bash
# /etc/profile.d/proxy.sh — для login-shell
export http_proxy=http://proxy.corp:3128 https_proxy=http://proxy.corp:3128 no_proxy=localhost,127.0.0.1,.corp
export HTTP_PROXY=$http_proxy HTTPS_PROXY=$https_proxy NO_PROXY=$no_proxy
```

> **systemd-сервисы эти файлы не читают.** Переменные из `/etc/environment` и `profile.d` видны в твоём shell, но не в dockerd, containerd, kubelet или своём сервисе. Для них — `Environment=` в юните (ниже).

### systemd-сервисы

```bash
sudo systemctl edit myapp       # создаст drop-in /etc/systemd/system/myapp.service.d/override.conf
```

```ini
[Service]
Environment="HTTP_PROXY=http://proxy.corp:3128"
Environment="HTTPS_PROXY=http://proxy.corp:3128"
Environment="NO_PROXY=localhost,127.0.0.1,.corp,10.0.0.0/8"
```

```bash
sudo systemctl daemon-reload && sudo systemctl restart myapp
systemctl show myapp --property=Environment      # проверить, что переменные попали в сервис
```

Для всех сервисов сразу — `DefaultEnvironment=` в `/etc/systemd/system.conf.d/proxy.conf` (применится после `systemctl daemon-reexec`), но точечные drop-in-ы понятнее.

### Пакетные менеджеры

```bash
# apt — /etc/apt/apt.conf.d/95proxy
Acquire::http::Proxy "http://proxy.corp:3128";
Acquire::https::Proxy "http://proxy.corp:3128";
Acquire::http::Proxy::apt.corp.example.com "DIRECT";     # внутреннее зеркало — напрямую

# dnf / yum — /etc/dnf/dnf.conf (или /etc/yum.conf), секция [main]
proxy=http://proxy.corp:3128

# snap
sudo snap set system proxy.http=http://proxy.corp:3128 proxy.https=http://proxy.corp:3128
```

```bash
# pip — разово или в ~/.config/pip/pip.conf / /etc/pip.conf
pip install --proxy http://proxy.corp:3128 requests
```

```ini
# pip.conf
[global]
proxy = http://proxy.corp:3128
```

```bash
# npm
npm config set proxy http://proxy.corp:3128
npm config set https-proxy http://proxy.corp:3128
npm config set noproxy "localhost,.corp"
```

### git

```bash
git config --global http.proxy http://proxy.corp:3128
git config --global http.https://gitlab.corp.example.com.proxy ""     # внутренний GitLab — без прокси
git config --global --get-regexp 'http.*proxy'                        # что настроено
git config --global --unset http.proxy
```

Это для git по **HTTPS**. Git по **SSH** прокси из `http.proxy` не использует — см. «SSH через прокси».

### Docker: три разных места

Самая запутанная часть: у Docker **три независимых** настройки прокси.

| Что ходит в сеть | Где настраивается |
|---|---|
| **dockerd** — `docker pull`, `docker push`, скачивание образов | systemd drop-in для `docker.service` или `"proxies"` в `/etc/docker/daemon.json` (Docker 23+) |
| **сборка** — `RUN apt-get install` внутри `docker build` | `~/.docker/config.json` (`proxies`) или `--build-arg HTTP_PROXY=...` |
| **контейнеры** при работе | `~/.docker/config.json` (подставляется в новые контейнеры) или `-e HTTPS_PROXY=...` / `environment:` в compose |

```bash
# 1. dockerd — /etc/systemd/system/docker.service.d/http-proxy.conf
[Service]
Environment="HTTP_PROXY=http://proxy.corp:3128"
Environment="HTTPS_PROXY=http://proxy.corp:3128"
Environment="NO_PROXY=localhost,127.0.0.1,registry.corp.example.com"
```

```bash
sudo systemctl daemon-reload && sudo systemctl restart docker
docker info | grep -i proxy          # HTTP Proxy / HTTPS Proxy / No Proxy — то, что видит dockerd
```

```json
// или /etc/docker/daemon.json (Docker 23+) — вместо systemd drop-in
{
  "proxies": {
    "http-proxy": "http://proxy.corp:3128",
    "https-proxy": "http://proxy.corp:3128",
    "no-proxy": "localhost,127.0.0.1,registry.corp.example.com"
  }
}
```

```json
// 2 и 3. ~/.docker/config.json — клиент подставит переменные в сборку и в новые контейнеры
{
  "proxies": {
    "default": {
      "httpProxy": "http://proxy.corp:3128",
      "httpsProxy": "http://proxy.corp:3128",
      "noProxy": "localhost,127.0.0.1,.corp"
    }
  }
}
```

```bash
# или разово при сборке (HTTP_PROXY и т.п. — предопределённые build-arg, их не нужно объявлять через ARG)
docker build --build-arg HTTPS_PROXY=http://proxy.corp:3128 --build-arg NO_PROXY=.corp -t app .
```

> **Не прописывай прокси через `ENV` в Dockerfile** — он «запечётся» в образ и будет мешать в любом другом окружении. Передавай через `--build-arg` или `config.json`.

### Kubernetes

| Что | Где |
|---|---|
| **Скачивание образов** (containerd / CRI-O на каждой ноде) | systemd drop-in для `containerd.service` / `crio.service` — как для Docker |
| **kubelet** | обычно прокси не нужен; если нужен — drop-in `kubelet.service` |
| **Поды**, которым нужен интернет | переменные в манифесте (`env`) или через values чарта |
| **kubectl / helm** на твоей машине | переменные окружения или `proxy-url` в kubeconfig |

```ini
# /etc/systemd/system/containerd.service.d/http-proxy.conf
[Service]
Environment="HTTP_PROXY=http://proxy.corp:3128"
Environment="HTTPS_PROXY=http://proxy.corp:3128"
Environment="NO_PROXY=localhost,127.0.0.1,10.96.0.0/12,10.244.0.0/16,.svc,.cluster.local,192.168.0.0/16,registry.corp.example.com"
```

**`NO_PROXY` в кластере обязательно включает:** CIDR сервисов (по умолчанию `10.96.0.0/12`), CIDR подов (зависит от CNI, например `10.244.0.0/16`), сеть нод, `.svc`, `.cluster.local`, адрес API-сервера, внутренний registry. Иначе запросы к другим сервисам кластера уйдут на корпоративный прокси.

```yaml
# под, которому нужен интернет через прокси
env:
  - name: HTTPS_PROXY
    value: http://proxy.corp:3128
  - name: NO_PROXY
    value: localhost,127.0.0.1,.svc,.cluster.local,10.96.0.0/12,10.244.0.0/16
```

```yaml
# kubeconfig: доступ к API-серверу через прокси (kubectl, helm и client-go)
clusters:
  - name: prod
    cluster:
      server: https://k8s-api.example.com:6443
      proxy-url: socks5://127.0.0.1:1080      # или http://proxy.corp:3128
```

> `kubectl proxy` и `kubectl port-forward` — **другое**: это локальный проброс к API-серверу и к поду, а не прокси для исходящего трафика.

### Ansible

```yaml
- hosts: all
  environment:                           # для всех задач плейбука
    http_proxy: http://proxy.corp:3128
    https_proxy: http://proxy.corp:3128
    no_proxy: localhost,127.0.0.1,.corp
  tasks:
    - ansible.builtin.apt:
        name: nginx
        update_cache: true
```

### Java

```bash
java -Dhttp.proxyHost=proxy.corp -Dhttp.proxyPort=3128 \
     -Dhttps.proxyHost=proxy.corp -Dhttps.proxyPort=3128 \
     -Dhttp.nonProxyHosts="localhost|127.0.0.1|*.corp" -jar app.jar
# или JAVA_TOOL_OPTIONS="-Dhttps.proxyHost=... ..." — подхватит любой java-процесс
```

## SSH через прокси

SSH не использует `http_proxy`. Варианты:

```sshconfig
# ~/.ssh/config

# через HTTP-прокси (метод CONNECT) — нужен netcat из OpenBSD (nc -X)
Host github.com
    ProxyCommand nc -X connect -x proxy.corp:3128 %h %p

# через SOCKS5
Host *.internal
    ProxyCommand nc -X 5 -x 127.0.0.1:1080 %h %p

# через бастион — это не прокси, а ProxyJump (см. раздел SSH)
Host 10.0.1.*
    ProxyJump bastion
```

> Корпоративные прокси часто разрешают `CONNECT` только на порт 443. Тогда для GitHub по SSH используй `Host github.com` → `HostName ssh.github.com`, `Port 443`.

## Корпоративный прокси с подменой сертификатов (TLS inspection)

Такой прокси расшифровывает HTTPS: клиент получает сертификат не `github.com`, а выпущенный **корпоративным CA**. Пока этот CA не добавлен в доверенные, всё падает с ошибками сертификата:

```
curl: (60) SSL certificate problem: unable to get local issuer certificate
pip: SSLError(SSLCertVerificationError('certificate verify failed: unable to get local issuer certificate'))
x509: certificate signed by unknown authority        ← Go: docker, kubectl, helm, terraform
```

```bash
# посмотреть, кто на самом деле выдал сертификат
curl -vI https://github.com 2>&1 | grep -E "issuer:|subject:"
#  issuer: CN=Corp TLS Inspection CA   ← не DigiCert/Let's Encrypt — значит, прокси подменяет
```

**Правильно — добавить корпоративный CA**, а не отключать проверку (`-k`, `verify=False`, `--trusted-host`):

| Где | Как |
|---|---|
| Система (Debian/Ubuntu) | `cp corp-ca.crt /usr/local/share/ca-certificates/ && update-ca-certificates` |
| Система (RHEL) | `cp corp-ca.crt /etc/pki/ca-trust/source/anchors/ && update-ca-trust` |
| Docker daemon | системный CA + `systemctl restart docker` |
| Python `requests` | у него свой набор CA (`certifi`) — `export REQUESTS_CA_BUNDLE=/etc/ssl/certs/ca-certificates.crt` |
| pip | `pip config set global.cert /etc/ssl/certs/ca-certificates.crt` |
| Node.js | `export NODE_EXTRA_CA_CERTS=/path/corp-ca.crt` |
| git | использует системный CA; иначе `git config --global http.sslCAInfo /path/corp-ca.crt` |
| Java | `keytool -importcert -cacerts -alias corp -file corp-ca.crt` |
| Контейнеры | CA нужно положить **в образ** (или смонтировать) и выполнить `update-ca-certificates` |

```dockerfile
# Dockerfile на Debian-базе
COPY corp-ca.crt /usr/local/share/ca-certificates/corp-ca.crt
RUN update-ca-certificates
```

## Инструменты

### Прокси-серверы

| Инструмент | Для чего |
|---|---|
| **Squid** | классический forward proxy: ACL, кеширование, авторизация, логи. Стандарт корпоративных и лабораторных прокси |
| **tinyproxy** | минимальный HTTP-прокси, конфиг в несколько строк — для тестов и маленьких контуров |
| **Dante**, **microsocks** | SOCKS5-серверы |
| `ssh -D` | SOCKS5-прокси «на коленке» через любой SSH-доступ — см. [SSH](ssh.md) |
| **Nginx**, **HAProxy**, **Envoy**, **Traefik** | reverse proxy и балансировщики — см. [Nginx](nginx.md) |

### Кеширующие прокси для артефактов

Вместо общего прокси в интернет закрытые контуры часто используют **прокси-репозитории**: сервер скачивает пакеты из интернета один раз и раздаёт их внутри.

| Инструмент | Что проксирует |
|---|---|
| **Nexus Repository**, **JFrog Artifactory** | всё сразу: apt, yum, pip, npm, Maven, Docker, Helm |
| **Harbor** (proxy cache), `registry:2` (pull-through) | Docker-образы — см. [Registry](registry.md) |
| **apt-cacher-ng** | пакеты apt |
| **devpi** | пакеты pip |
| **Verdaccio** | пакеты npm |

### Отладка и перехват трафика

| Инструмент | Для чего |
|---|---|
| **mitmproxy** (`mitmproxy`, `mitmweb`, `mitmdump`) | перехват и просмотр HTTP(S)-запросов приложения: заголовки, тела, тайминги; можно менять запросы на лету |
| Charles, Fiddler, Burp Suite | то же с GUI (Burp — для тестирования безопасности) |
| **proxychains-ng** | заставить **любую** программу ходить через SOCKS/HTTP-прокси, даже если она не умеет |
| `curl -v -x ...` | проверить сам прокси |

```bash
# посмотреть, какие запросы делает утилита
mitmweb --listen-port 8080          # веб-интерфейс на http://127.0.0.1:8081
HTTPS_PROXY=http://127.0.0.1:8080 SSL_CERT_FILE=~/.mitmproxy/mitmproxy-ca-cert.pem \
  python3 script.py
```

```bash
# proxychains: всё через SOCKS-туннель на бастион
ssh -D 1080 -N -f bastion
# /etc/proxychains.conf (или ~/.proxychains/proxychains.conf): socks5 127.0.0.1 1080
proxychains4 psql -h db.internal -U app appdb
```

### Squid: минимальный прокси для лаборатории

```bash
docker run -d --name squid -p 3128:3128 -v $(pwd)/squid.conf:/etc/squid/squid.conf:ro ubuntu/squid
```

```
# squid.conf — разрешить только своей сети и только нужные домены
http_port 3128

acl localnet src 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16
acl SSL_ports port 443
acl Safe_ports port 80 443
acl CONNECT method CONNECT
acl allowed_sites dstdomain .ubuntu.com .docker.io .docker.com .pypi.org .pythonhosted.org .github.com .githubusercontent.com

http_access deny !Safe_ports
http_access deny CONNECT !SSL_ports
http_access allow localnet allowed_sites
http_access deny all

access_log stdio:/var/log/squid/access.log
```

```bash
curl -x http://127.0.0.1:3128 -sSI https://pypi.org | head -1      # разрешено
curl -x http://127.0.0.1:3128 -sSI https://example.com | head -1   # 403 Forbidden от squid
docker exec squid tail -f /var/log/squid/access.log                # кто куда ходит
```

Это и есть **egress-контроль**: серверы ходят в интернет только по белому списку доменов, а каждый запрос виден в логе.

## Диагностика

```bash
env | grep -i proxy                                    # что задано в текущем shell
cat /proc/$(pidof dockerd)/environ | tr '\0' '\n' | grep -i proxy    # что видит конкретный процесс
systemctl show docker containerd --property=Environment
docker info | grep -i proxy
git config --get-regexp 'http.*proxy'
apt-config dump | grep -i proxy

curl -v https://example.com 2>&1 | grep -iE "proxy|CONNECT"   # «Uses proxy env variable ...» — через что пошёл
curl -v --noproxy '*' https://example.com                       # тот же запрос мимо прокси — сравнить
```

| Симптом | Причина | Решение |
|---|---|---|
| `407 Proxy Authentication Required` | прокси требует логин | `user:pass@` в URL прокси (спецсимволы URL-кодировать) или `-U` |
| `403 Forbidden` / `Access Denied` от прокси | домен или порт не разрешён ACL прокси | запросить доступ; посмотреть access.log прокси |
| `curl: (60)`, `x509: certificate signed by unknown authority` | TLS-inspection, корпоративный CA не установлен | установить CA (таблица выше), **не** `-k` |
| `curl` работает, а `sudo apt update` висит | `sudo` сбросил переменные окружения | `sudo -E`, `env_keep` в sudoers или `/etc/apt/apt.conf.d/95proxy` |
| В shell `curl` работает, а `docker pull` — нет | dockerd не видит переменные shell | systemd drop-in / `daemon.json` → `docker info` |
| `docker pull` работает, а `apt-get` в `docker build` — нет | прокси не передан в сборку | `~/.docker/config.json` или `--build-arg` |
| Внутренние сервисы стали недоступны после включения прокси | они не в `no_proxy` → запросы ушли наружу | дописать домены и подсети в `no_proxy`/`NO_PROXY` |
| Под не может достучаться до другого сервиса кластера | `.svc`, `.cluster.local`, CIDR сервисов/подов не в `NO_PROXY` | дописать |
| cloud-init / агенты облака не работают | `169.254.169.254` идёт в прокси | добавить в `no_proxy` |
| В `no_proxy` есть `10.0.0.0/8`, но wget всё равно идёт в прокси | wget не понимает CIDR | перечислить адреса, или wget `--no-proxy` |
| `HTTP_PROXY` задан, а curl идёт напрямую | curl читает только строчную `http_proxy` | задавать обе формы |
| git clone по SSH висит | SSH не использует `http_proxy`, прокси пускает только 443 | `ProxyCommand` в `~/.ssh/config`, `ssh.github.com:443` |
| Внутренние имена не резолвятся через SOCKS | DNS выполняется локально | `socks5h://` вместо `socks5://` |

## Частые ошибки

| Ошибка | Последствие | Как правильно |
|---|---|---|
| `ENV HTTP_PROXY=...` в Dockerfile | прокси «запечён» в образ, ломается в других окружениях, может утечь пароль | `--build-arg` / `config.json` |
| Пустой или неполный `no_proxy` | весь внутренний трафик идёт через прокси: медленно, 403, утечка внутренних имён в логи прокси | localhost, внутренние домены, подсети, `.svc`, metadata |
| `-k`, `verify=False`, `--trusted-host` из-за TLS-inspection | любая подмена сертификата проходит незаметно | установить корпоративный CA |
| Прокси прописан только в `/etc/environment` | systemd-сервисы (docker, containerd, свои) его не видят | drop-in с `Environment=` |
| Пароль прокси в общих переменных и в CI-логах | утечка учётки | отдельные учётки, авторизация по IP, masked-переменные |
| Задана только одна форма (`HTTP_PROXY` или `http_proxy`) | часть инструментов идёт напрямую | обе формы |

## Best Practices

* **Задавай обе формы переменных** и **всегда — `no_proxy`** с localhost, внутренними доменами, подсетями и `169.254.169.254`.
* **Каждому демону — свой drop-in**: docker, containerd, свои сервисы. Проверяй через `systemctl show` / `docker info`.
* **В образы прокси не запекай.**
* **TLS-inspection — через установку CA**, а не отключение проверки.
* **В закрытых контурах вместо прокси в интернет — прокси-репозитории** (Nexus, Harbor, apt-cacher-ng): быстрее, воспроизводимо, контроль версий.
* **Настройка прокси — через Ansible/cloud-init**, а не руками на каждом сервере.
* **Egress — по белому списку** (Squid ACL), с логами, кто куда ходит.

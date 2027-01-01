# Мои конспекты DevOps

Это моя личная шпаргалка для учёбы и смены профессии на DevOps-инженера.

[**План Focus**](focus.md) — от Linux к сетям, Bash и контейнерам. Выбери одно занятие по доступному времени.

**Шпаргалки на пару минут** · [Сети](networking-cheatsheet.md) · [Linux](linux-cheatsheet.md)

## Быстрый поиск по вопросу

| Что нужно объяснить | Куда перейти |
|---|---|
| Удалил лог, а место занято. Кто держит файл? | [PID, inode, FD и два опыта в Bash](linux-fd.md) |
| На сервере заканчивается место | [Диагностика Linux](linux-troubleshooting.md) и [инциденты](incidents-practice.md) |
| Из контейнера не подключается SSH | [Сеть и TCP](networking.md#mac) и [запуск контейнера](docker.md#docker-run) |
| Мониторинг присылает одно и то же каждую минуту | [Проверки, события и уведомления](monitoring.md#vpn) |
| Есть пять минут перед собеседованием | [Короткие ответы](interview-mantra.md) и [самопроверка](interview.md) |

## Разделы

- [**Что такое DevOps**](devops.md) — зачем нужен DevOps, CALMS, жизненный цикл, метрики DORA, роли DevOps/SRE/Platform, карта навыков и порядок изучения
- [**Собеседование**](interview-mantra.md) — тренажёр на 216 вопросов с сериями по 3, 5 или 10; [подробные ответы со ссылками](interview.md)
- [**Linux**](linux.md) — основы ОС: дистрибутивы, ядро и загрузка, процессы и сигналы, пользователи и права (umask, SUID, ACL, capabilities), inode и ссылки, пакеты, namespaces и cgroups; [команды](linux-commands.md); [структура каталогов и куда что деплоить](linux-filesystem.md); [systemd: сервисы, таймеры, журнал](systemd.md); [диагностика и производительность](linux-troubleshooting.md), [обработка текста: grep, sed, awk, jq, yq](text-processing.md), [SSH: config, бастион, туннели](ssh.md), [tmux и vim](tmux-vim.md)
- [**Bash Script**](bash-scripts.md) — написание скриптов: переменные, массивы, операторы `|`, `||`, `&&`, циклы, функции, if-else, case; [первые полезные скрипты](bash-first-scripts.md) — лестница из 10 заданий: от сводки о сервере до сбора диагностики пода для баг-репорта
- [**Makefile**](makefile.md) — автоматизация команд проекта: цели, зависимости, `.PHONY`, переменные, `make help`, Makefile для Docker/Terraform/Helm
- [**Git**](git.md) — контроль версий: коммиты, ветки, слияния, работа с удалённым репозиторием
- [**CI**](ci.md) — непрерывная интеграция: Pipeline, Stage, Jobs, GitLab CI / GitHub Actions
- [**IaC (Terraform)**](iac.md) — инфраструктура как код: блоки (resource, provider, variable), команды terraform; [продвинутый Terraform](terraform-advanced.md) — remote state, модули, for_each, импорт, CI
- [**Docker**](docker.md) — контейнеризация: команды, Dockerfile, тома, сети, встроенный DNS; [Container Registry](registry.md) — путь образа от кода до пода, теги, retention, доступ из K8s, чарты в OCI, корпоративный registry, подпись образов
- [**Kubernetes**](k8s.md) — оркестрация контейнеров: кластер, pods, deployments, services, ingress, k9s; [Gateway API](gateway-api.md) — замена Ingress и ingress-nginx; [Kustomize](kustomize.md) — base/overlays без шаблонов
- [**Helm**](helm.md) — пакетный менеджер K8s: чарты, шаблоны, values по окружениям, релизы и откаты; [production-ready чарт podinfo](helm-podinfo.md) — helpers, HPA, PDB, Redis, хуки и тесты; [карта: где какой параметр в манифесте и в Helm](k8s-yaml-map.md); [практикум на своём чарте](helm-practice.md)
- [**GitOps / Argo CD**](gitops.md) — pull-деплой из git, Application, drift и selfHeal, app-of-apps, ApplicationSet
- [**Nginx**](nginx.md) — веб-сервер и reverse proxy: location, upstream, HTTPS и certbot, лимиты, разбор 502/504
- [**Сети**](networking.md) — OSI/TCP-IP, TCP vs UDP, DNS, HTTP/HTTPS, TLS, firewall, диагностика; [curl: главные флаги и приёмы](curl.md); [прокси: настройка и инструменты](proxy.md)
- [**Базы данных**](databases.md) — PostgreSQL для DevOps: доступы, бэкапы и PITR, репликация, PgBouncer, диагностика, миграции; [очереди сообщений: Kafka и RabbitMQ](message-queues.md)
- [**Мониторинг и логи**](monitoring.md) — обзор стека, ELK/Loki, SLI/SLO/SLA, учебный стенд в Docker Compose; настройка: [Prometheus и Alertmanager](prometheus.md), [Grafana](grafana.md), [Vector](vector.md), [трейсинг и OpenTelemetry](tracing.md)
- [**SRE и надёжность**](sre.md) — error budget, burn rate, инциденты, on-call, runbook, blameless postmortem; [бэкапы и DR](backup-dr.md); [10 типовых инцидентов](incidents-practice.md)
- [**Облака**](cloud.md) — IaaS/PaaS/SaaS, IAM, VPC, object storage, managed vs self-hosted, PaaS на практике (Railway); [cloud-init](cloud-init.md) — первичная настройка VM и проверка его работы; [OpenStack](openstack.md) — Horizon UI и CLI: сети, VM, диски, floating IP, Octavia, Terraform
- [**Безопасность**](security.md) — секреты, сканирование уязвимостей, SSH-хардening, RBAC, NetworkPolicy; [секреты: Vault, External Secrets, Sealed Secrets, SOPS](secrets.md)
- [**Архив. План на 12 недель**](study-plan.md) — по неделям: что читать, какие задания делать, как проверить себя; 3 контрольные точки, ~6 часов в неделю
- [**Памятка: от нуля до работающего сервиса**](start-checklist.md) — с чего начать: 11 слоёв от разведки до уборки, чек-листы и проверка готовности каждого слоя, где искать, если не работает
- [**Практика**](project-e2e.md) — сквозной проект для портфолио через весь стек; [23 практических задания](practice-tasks.md) — Docker, kind, Helm, Terraform, CI, мониторинг, Bash, Ansible, безопасность, SRE, GitOps (локально и бесплатно, с подсказками и решениями)
- [**Диплом: Momo Store**](diploma-momo-store.md) — выполнение итогового проекта: Terraform в Yandex Cloud, Managed Kubernetes на прерываемых узлах, Helm, GitLab CI (build → test → release → deploy), R.E.D.-дашборд; [Terraform и облако](diploma-terraform.md), [образы, Helm и кластер](diploma-k8s.md), [CI/CD](diploma-cicd.md), [мониторинг](diploma-monitoring.md), [журнал проблем](diploma-troubleshooting.md), [вопросы для защиты](diploma-defense.md)

## Подход

- Пользуйтесь, но если хотите больше — создавайте и заполняйте свою
- Конспекты растут по мере изучения новых тем

Всем удачи ദ്ദി(｡•̀ᴗ-)✧

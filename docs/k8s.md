# Kubernetes

Kubernetes (k8s) — платформа для оркестрации контейнеров. Автоматизирует развёртывание, масштабирование и управление контейнеризованными приложениями, позволяя описывать «желаемое состояние» кластера декларативно: вы говорите, что хотите, а Kubernetes приводит систему к этому состоянию.

`кластер` — набор машин (нод), на которых работает Kubernetes: control plane (плоскость управления) + рабочие ноды.

`нода (node)` — физическая или виртуальная машина в кластере.

`плоскость управления (control plane)` — компоненты, которые управляют кластером (kube-apiserver, etcd, scheduler, controller-manager).

`под (pod)` — минимальная неделимая единица Kubernetes: один или несколько контейнеров, которые делят сеть, IPC и том. Обычно под = один контейнер.

`манифест` — YAML-файл с декларативным описанием желаемого состояния ресурса.

`kubectl` — CLI для общения с API-сервером кластера.

> Этот конспект построен по курсу из 7 уроков:
> 1. Системы оркестрации контейнеров
> 2. Получение доступа к Kubernetes
> 3. Первый деплой в Kubernetes
> 4. Модель ответственности Kubernetes
> 5. Типовые задачи деплоя. Часть 1
> 6. Типовые задачи деплоя. Часть 2
> 7. Надёжность и автоматизация

---

## Урок 1. Системы оркестрации контейнеров

Зачем вообще нужна оркестрация? Docker управляет одним контейнером на одной машине. Когда приложений много, их нужно масштабировать, перезапускать при сбоях, распределять по машинам, обновлять без даунтайма — это и делает оркестратор.

### Что умеет оркестратор
- **Деплой**: запустить N реплик приложения раскидав их по нодам
- **Масштабирование**: увеличить/уменьшить число реплик (вручную или автоматически)
- **Самовосстановление**: перезапустить под, если он упал или нода вышла из строя
- **Обновление**: выкатить новую версию без простоя (rolling update), с возможностью отката
- **Балансировка**: распределять трафик между репликами и давать стабильную точку входа
- **Хранение**: монтировать тома, привязывать их к подам

### Кто есть на рынке
| Система | Кто развивает | Особенности |
|---|---|---|
| **Kubernetes** | CNCF | стандарт де-факто, огромная экосистема |
| **Docker Swarm** | Docker | простой, встроен в Docker, но почти вымер |
| **Nomad** | HashiCorp | простой и быстрый, поддерживает не только контейнеры |
| **OpenShift** | Red Hat | Kubernetes + доп. инструменты для корпораций |

> Kubernetes победил как стандарт: он не привязан к конкретному вендору, работает во всех облаках и on-premise, у него самая большая экосистема.

---

## Урок 2. Получение доступа к Kubernetes

Чтобы работать с кластером, нужны:
1. **kubectl** — клиент на вашей машине
2. **kubeconfig** — файл с параметрами подключения (адрес API-сервера, контекст, учётные данные)

### kubectl
```bash
# установка (macOS)
brew install kubectl

# проверить версию клиента и сервера
kubectl version --client
kubectl version
```

### kubeconfig
По умолчанию `kubectl` берёт конфиг из `~/.kube/config`. В нём описываются:
- **clusters** — адреса API-серверов
- **contexts** — связка «кластер + пользователь + namespace» (текущая рабочая точка)
- **users** — учётные данные

```bash
# посмотреть текущий контекст
kubectl config current-context

# переключение контекста
kubectl config use-context <имя>

# список всех контекстов
kubectl config get-contexts
```

> На практике для облака (Yandex Cloud, Salt Cloud) kubeconfig часто скачивается готовым через CLI облака:
> ```bash
> # например для Yandex Cloud
> yc managed-kubernetes cluster get-credentials <cluster-id> --external
> ```
> либо выгружается из интерфейса облака и кладётся в `~/.kube/config`.

### Базовая проверка доступа
```bash
# какие ноды в кластере (главная проверка, что доступ работает)
kubectl get nodes

# какой API-сервер отвечает
kubectl cluster-info
```

> `kubectl get nodes` видит ноды — значит, доступ настроен корректно и API-сервер отвечает.

---

## Урок 3. От контейнера к кластеру: первый деплой

Первый деплой — это ключевой сценарий: вы берёте образ из Dockerfile и «поднимаете» его в кластере.

### Декларативный подход
Вместо длинной команды (как `docker run`) вы пишете **манифест** — YAML с описанием того, что должно быть. Kubernetes сам создаёт и поддерживает это состояние.

```yaml
# manifest.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: my-app
spec:
  replicas: 3
  selector:
    matchLabels:
      app: my-app
  template:
    metadata:
      labels:
        app: my-app
    spec:
      containers:
        - name: app
          image: nginx:1.27
          ports:
            - containerPort: 80
```

Этот манифест говорит: «хочу, чтобы 3 реплики nginx работали, с меткой app:my-app».

### Применить манифест
```bash
kubectl apply -f manifest.yaml
kubectl get deployments
kubectl get pods
```

> `kubectl apply` — декларативно: сравнивает желаемое состояние из манифеста с фактическим и приводит к желаемому. `kubectl create` — проще/императивно, применяет манифест как есть.

### Промежуточные структуры
Между манифестом и подом есть прослойки:
- **Deployment** — управляет ReplicaSet
- **ReplicaSet** — управляет количеством подов (реплик)
- **Pod** — фактически запущенный контейнер(ы)

```
Deployment -> ReplicaSet -> Pod(s)
```

> На практике вы работаете в основном с Deployment, а ReplicaSet и Pod управляются автоматически.

### Service

При пересоздании Pod его IP может измениться. Для стабильной точки входа нужен **Service** — абстракция с постоянным адресом (ClusterIP/DNS), которая балансирует трафик по подам с нужной меткой.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: my-app
spec:
  selector:
    app: my-app
  ports:
    - port: 80
      targetPort: 80
```

```bash
kubectl apply -f service.yaml
kubectl get svc
```

> Service «цепляется» к подам через `selector` (по меткам). У Service стабильное DNS-имя внутри кластера: `<service>.<namespace>.svc`.

### Порты Service и Pod

**Кто открывает порт?** Процесс приложения. Например, `uvicorn main:app --host 0.0.0.0 --port 8000` создаёт слушающий TCP-сокет на порту 8000 на всех локальных IPv4-адресах. Проверить можно через `ss -lnt` в сетевом пространстве Pod.

| Настройка | На какой вопрос отвечает |
|---|---|
| `selector` в Service | Какие Pod подходят по меткам в этом namespace? |
| `port: 80` | К какому порту Service обращается клиент? |
| `targetPort: 8000` | На какой порт выбранного Pod направить соединение? |
| `containerPort: 8000` | Какой порт объявлен в описании контейнера? Ему можно дать имя для Service и проб |
| `--host` и `--port` у Uvicorn | К какому адресу и порту привяжется процесс? |

**Если targetPort пропущен, он равен port.** Kubernetes не ищет работающий сокет и не подставляет первый containerPort.

#### Как работает имя порта

Фрагмент шаблона Pod в Deployment. Предположим, приложение уже настроено слушать TCP 8000.

```yaml
# spec.template.spec.containers[0]
ports:
  - name: http
    containerPort: 8000
readinessProbe:
  httpGet:
    path: /health
    port: http
```

Фрагмент Service для Pod с меткой `app: backend` на шаблоне.

```yaml
spec:
  selector:
    app: backend
  ports:
    - port: 80
      protocol: TCP
      targetPort: http
```

Здесь `http` — имя порта. Для каждого подходящего Pod Kubernetes находит объявленный TCP-порт с этим именем. В EndpointSlice попадает его номер. Разные версии приложения могут использовать разные номера под одним именем.

```text
Клиент → Service:80 → Pod 10.244.1.15:8000 → Uvicorn
```

#### Что изменится, если убрать одно поле

Во всех строках приложение слушает `0.0.0.0:8000`, Service принимает TCP на 80, метки совпадают, Pod готов и трафик разрешён. Сравниваем только выбор порта Service.

| Объявление в Pod | targetPort | Куда попадёт запрос |
|---|---|---|
| Нет containerPort | `8000` | На 8000, работает |
| Объявлен 8080 | `8000` | На 8000, работает, хотя описание вводит в заблуждение |
| Объявлен 8000 | Пропущен | На 80, там никто не слушает |
| Имя http у 8000 | `http` | На 8000, работает |
| Имя http у 8080 | `http` | На 8080, там никто не слушает |
| Нет порта с именем http | `http` | Для этого Pod имя не разрешится в номер |

**А если указан правильный порт, но слушается только 127.0.0.1?** Контейнеры одного обычного Pod разделяют loopback. Локальная проверка может пройти, хотя подключения по IP Pod получат отказ. Для проверки сравни обращения к 127.0.0.1 и IP Pod на одном порту. При привязке к 0.0.0.0 процесс принимает соединения на обоих адресах.

[Разобрать инцидент с 502](incidents-practice.md#kubernetes-pod-ingress-502) · [Документация Kubernetes о Service](https://kubernetes.io/docs/concepts/services-networking/service/#defining-a-service)

---

## Урок 4. Как работает Kubernetes: модель ответственности

Ключевая идея — **декларативное желаемое состояние** и **control loop** (петля управления).

### Кто за что отвечает (control plane)
| Компонент | Ответственность |
|---|---|
| **kube-apiserver** | единственная точка входа в кластер, вся работа через него (kubectl = клиент apiserver) |
| **etcd** | хранилище состояния кластера (единый источник истины) |
| **kube-scheduler** | решает, на какую ноду поставить новый под |
| **kube-controller-manager** | запускает контроллеры, которые поддерживают желаемое состояние |
| **kubelet** (на нодах) | агент на каждой ноде: запускает/останавливает контейнеры, докладывает о состоянии |
| **kube-proxy** (на нодах) | сети/балансировка Service |

### Как это работает (желаемое состояние -> факт)
1. Вы пишете манифест (`kubectl apply`).
2. apiserver сохраняет желаемое состояние в etcd.
3. Контроллеры (в controller-manager) видят разницу между желаемым и фактическим.
4. Scheduler назначает поды на ноды.
5. kubelet каждой ноды запускает контейнеры и сообщает статус обратно.
6. Если под упал — контроллер создаёт новый (самовосстановление).

```
kubectl apply -> apiserver -> etcd -> controllers -> scheduler -> kubelet -> pod
```

> Модель ответственности в том, что каждый компонент делает только свою работу. Вы описываете ЧТО должно быть, а Kubernetes сам решает КАК это обеспечить.

### Namespace — изоляция внутри кластера
Namespace логически разделяют кластер на части (dev, prod, команды).

```bash
kubectl get namespaces
kubectl create namespace dev
kubectl get pods -n dev
```

---

## Урок 5. Решение типовых задач деплоя. Часть 1

### Масштабирование
```bash
# изменить число реплик
kubectl scale deployment my-app --replicas=5
# или отредактировать манифест (replicas: 5) и apply
```

> Предпочтительнее править манифест и делать `apply` — так желаемое состояние зафиксировано в коде (GitOps), а не только в рантайме.

### Обновление (rolling update) и откат
```bash
# сменить образ и сохранить историю (для отката)
kubectl set image deployment/my-app app=nginx:1.28 --record
# или через apply нового манифеста

# следить за выкатом
kubectl rollout status deployment/my-app

# история версий
kubectl rollout history deployment/my-app

# откат к предыдущей
kubectl rollout undo deployment/my-app
```

> Rolling update обновляет поды постепенно, не останавливая сервис. `--record` сохраняет причину в истории.

### Конфигурация: ConfigMap и Secret
Настройки и секреты выносят из кода в отдельные ресурсы.

```yaml
# configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
data:
  APP_COLOR: blue
  LOG_LEVEL: info
```
```bash
kubectl apply -f configmap.yaml
```

```yaml
# secret.yaml (значения в base64)
apiVersion: v1
kind: Secret
metadata:
  name: app-secret
type: Opaque
data:
  DB_PASSWORD: cGFzc3dvcmQ=
```
```bash
kubectl apply -f secret.yaml
```

Подключаются в манифест через `env` или `volume`:
```yaml
env:
  - name: APP_COLOR
    valueFrom:
      configMapKeyRef:
        name: app-config
        key: APP_COLOR
```

> Секреты хранятся в base64 — это не шифрование, просто кодирование. Для серьёзных секретов используй внешние хранилища или шифрование etcd.

### Логи и отладка
```bash
kubectl logs deployment/my-app
kubectl logs -l app=my-app --tail=50 -f
kubectl describe pod <pod>
kubectl get events
```

---

## Урок 6. Решение типовых задач деплоя. Часть 2

### HTTP-доступ: Ingress
Service работает внутри кластера. Чтобы во внешний мир отдавать HTTP-трафик по доменам/путям и с TLS — нужен **Ingress**.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: my-app-ingress
spec:
  rules:
    - host: app.example.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: my-app
                port:
                  number: 80
```
```bash
kubectl apply -f ingress.yaml
kubectl get ingress
```

> Ingress требует установленного ingress-controller (nginx, traefik и т.п.). Это «внешний» роутер, который берёт правила из Ingress-объектов.

### Постоянное хранилище: PVC / PV
Для данных, которые должны пережить перезапуск пода, используют PersistentVolume (PV) и PersistentVolumeClaim (PVC).

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: app-data
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
```
```bash
kubectl apply -f pvc.yaml
```

PVC подключается в под через `volumes`:
```yaml
volumes:
  - name: data
    persistentVolumeClaim:
      claimName: app-data
```

> Pod -> PVC -> PV -> реальное хранилище (диск облака, NFS). PVC — это «заявка» на диск.

### Healthcheck: пробы (probes)
Kubernetes проверяет здоровье подов тремя видами проб (probe):
- **livenessProbe** — жив ли процесс; если нет, контейнер перезапускают
- **readinessProbe** — готов ли принимать трафик; если нет, под убирают из Service
- **startupProbe** — успешно ли запустился контейнер; нужен приложениям с долгим стартом

```yaml
livenessProbe:
  httpGet:
    path: /healthz
    port: 8080
readinessProbe:
  httpGet:
    path: /ready
    port: 8080
startupProbe:
  httpGet:
    path: /health
    port: 8080
  initialDelaySeconds: 10
```

> Разница между пробами критична: под может быть **жив**, но ещё **не готов** (грузит данные) — тогда его не надо нагружать трафиком. **startupProbe** защищает медленно стартующие приложения: пока она не прошла, livenessProbe не активируется и не перезапускает контейнер по ошибке во время долгой загрузки.

### Job — одноразовые задачи
Job (batch) — ресурс для задач, которые должны **завершиться успешно**, а не работать постоянно (в отличие от Deployment). Типичные примеры: миграции базы данных, пакетная обработка данных, запуск одноразового скрипта.

Job создаёт поды по заданному шаблону, следит, как они отработали, и считается выполненным только когда нужное количество запусков завершилось успешно.

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: example-job
spec:
  completions: 1            # сколько успешных подов нужно завершить
  parallelism: 1            # сколько подов можно запускать одновременно
  template:
    spec:
      containers:
      - name: job-container
        image: busybox
        command: ["sh", "-c", "echo Hello; sleep 5"]
      restartPolicy: Never   # как вести себя при ошибке контейнера
```

Как работает этот Job:
1. Kubernetes создаёт один под по шаблону.
2. Pod запускает контейнер busybox и выполняет команду: печатает `Hello`, ждёт пять секунд (`sleep 5`).
3. Job отслеживает завершение пода: если под завершился успешно — Job выполнен; если под упал — Job может создать новый (в зависимости от restartPolicy и parallelism).
4. Job завершится после того, как один под успешно завершился (`completions: 1`).

```bash
kubectl apply -f job.yaml
kubectl get jobs
kubectl get pods -l job-name=example-job
kubectl logs <pod>    # логи одноразовой задачи
```

### CronJob — задачи по расписанию
Job в Kubernetes используется для одноразовых задач, которые должны успешно завершиться определённым числом подов. Когда такую задачу нужно запускать регулярно по расписанию, вместо ручного создания новых Job используют **CronJob**.

CronJob по сути создаёт Job по расписанию: каждый раз, когда наступает время запуска, Kubernetes автоматически создаёт новый Job. Так CronJob сочетает логику Job с возможностью автоматического планирования повторяющихся задач.

Особенности CronJob:
- расписание задаётся в стандартном cron-формате;
- можно управлять тем, что делать, если предыдущий Job ещё не завершился;
- каждый запуск CronJob — это отдельный Job, со своими подами и логами.

CronJob часто применяют в резервном копировании, периодических отчётах, очистке данных, синхронизации.

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: example-cronjob
spec:
  schedule: "0 * * * *"        # каждая полная часовая отметка
  concurrencyPolicy: Allow     # что делать, если предыдущий Job ещё не завершён
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: cron-container
            image: busybox
            command: ["sh", "-c", "echo Hello; sleep 5"]
          restartPolicy: Never
```

```bash
kubectl apply -f cronjob.yaml
kubectl get cronjobs
kubectl get jobs -l cronjob-name=example-cronjob
```


### StatefulSet — приложения с состоянием
**StatefulSet** — ресурс для подов, которым нужны уникальные стабильные имена и постоянные тома. В отличие от Deployment, поды стартуют/останавливаются в строгом порядке и сохраняют идентичность при перезапуске.

Подходит для **Stateful**-приложений: базы данных, очереди сообщений, кластеры с мастером и репликами.

```yaml
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: db
spec:
  serviceName: db          # headless-сервис для стабильных DNS-имён подов
  replicas: 2
  selector:
    matchLabels:
      app: db
  template:
    metadata:
      labels:
        app: db
    spec:
      containers:
      - name: db
        image: postgres:16
  volumeClaimTemplates:    # автоматически создаёт PVC для каждого пода
  - metadata:
      name: data
    spec:
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: 1Gi
```

> Поды StatefulSet получают стабильные имена вида `<name>-0`, `<name>-1` и собственные тома. Порядок старта/остановки гарантирован. Обычный выбор для баз данных, когда нужна «запоминающая» идентичность подов.


### DaemonSet — под на каждом узле
**DaemonSet** — ресурс, который гарантирует, что на каждом узле кластера (или на выбранных по селектору) работает **по одному поду**.

Подходит для агентов уровня кластера: сбор логов, мониторинг (node-exporter), сетевые и системные агенты.

```yaml
apiVersion: apps/v1
kind: DaemonSet
metadata:
  name: node-exporter
spec:
  selector:
    matchLabels:
      app: node-exporter
  template:
    metadata:
      labels:
        app: node-exporter
    spec:
      containers:
      - name: node-exporter
        image: prom/node-exporter:latest
      hostNetwork: true     # под работает в сети узла
```

> При появлении нового узла DaemonSet автоматически запускает на нём под; при удалении узла — останавливает. Не стоит использовать для статeless-приложений с множеством реплик — для этого есть Deployment.

### Метки и селекторы (labels / selectors)
Метки — ключевой механизм группировки ресурсов. Service, ReplicaSet и другие «цепляются» к подам по меткам.

```bash
kubectl get pods -l app=my-app
kubectl label pod <pod> version=v2
kubectl get pods --show-labels
```

---

## Урок 7. Надёжность и автоматизация в Kubernetes

### Самовосстановление
Kubernetes сам перезапускает упавшие поды, пересоздаёт их на живых нодах. Это встроенное самовосстановление из модели желаемого состояния.

### Ресурсы: requests / limits
Квотирование ресурсов защищает кластер: под получает минимум (requests) и не может съесть больше лимита (limits).

```yaml
resources:
  requests:
    cpu: 100m
    memory: 128Mi
  limits:
    cpu: 500m
    memory: 512Mi
```

> `cpu: 100m` = 0.1 ядра (milicpu). Requests — резервирование, limits — жёсткий потолок. Не задать limits при перегрузке — плохой сосед в кластере.

### Horizontal Pod Autoscaler (HPA)
Автоматическое масштабирование по нагрузке CPU/памяти.

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: my-app-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: my-app
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
```
```bash
kubectl apply -f hpa.yaml
kubectl get hpa
```

### Ресурсы декларативно и GitOps
Главная практика надёжности — вся конфигурация хранится как код (манифесты), версионируется в git, выкатывается автоматически (Argo CD, Flux). Тогда состояние кластера воспроизводимо и отслеживаемо.

### PodDisruptionBudget (PDB)
Ограничение: сколько подов может недоступно одновременно при плановых обслуживаниях (эвакуация нод).

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: my-app-pdb
spec:
  minAvailable: 2
  selector:
    matchLabels:
      app: my-app
```

---

## Ключевые понятия

| Понятие | Что это |
|---|---|
| Pod | минимальная единица (контейнер + его окружение) |
| Deployment | декларативное описание «сколько реплик и какой образ» |
| ReplicaSet | поддерживает число реплик |
| Service | стабильная точка входа к подам (балансировка) |
| Ingress | внешний HTTP-доступ по доменам/путям + TLS |
| ConfigMap / Secret | конфигурация и секреты вне кода |
| PV / PVC | постоянное хранилище |
| Namespace | логическая изоляция кластера |
| HPA | автоскейлинг по нагрузке |
| PDB | гарантия доступности при обслуживании |

> Команды `kubectl` — на странице [Kubernetes: команды с подробным описанием](k8s-commands.md).
> Мини-шпаргалка: [Kubernetes: шпаргалка топ-20 команд](k8s-cheatsheet.md).
> Удобный TUI-обозреватель кластера: [k9s — быстрая навигация по кластеру](k9s.md).

# Fonbet Line Parser

## Стек

- NestJS
- Prisma 7
- PostgreSQL 15
- pnpm workspaces
- RabbitMQ
- Docker Compose

## Запуск

### Docker Compose

Для запуска всего приложения вместе с PostgreSQL и RabbitMQ:

```bash
docker compose up -d --build
```

### Prisma studio:
```bash
cd libs/prisma
npx -y prisma@7 studio --port 5555 --url "postgresql://fonbet:fonbet@postgres:5432/fonbet?schema=public" --browser none
```

Если база уже содержит таблицы, но ещё не отслеживается Prisma Migrate, один раз привяжите существующую схему к начальным миграциям, не сбрасывая данные:

```bash
docker compose run --rm --no-deps migrate pnpm --filter @interview/prisma exec prisma migrate resolve --applied 20261203000000_init
docker compose run --rm --no-deps migrate pnpm --filter @interview/prisma exec prisma migrate resolve --applied 20261203120000_optional_event_participants
docker compose run --rm migrate
docker compose up -d
```

### Локальный запуск

Требуются Node.js и pnpm. PostgreSQL и RabbitMQ можно поднять через Docker:

```bash
docker compose up -d postgres rabbitmq
pnpm install
```

Создайте `.env` на основе `.env.example`, укажите параметры подключения и выполните:

```bash
pnpm db:generate
pnpm db:migrate
pnpm dev
```

## API

После запуска:
- Swagger: `http://localhost:3000/docs`
- Scalar: `http://localhost:3000/reference`
- Healthcheck: `http://localhost:3000/api/health`

Основные эндпоинты показаны в документации

## Синхронизация

сервис периодически запрашивает prematch-линию Fonbet по ТЗ раз в минуту, преобразует ответ API в доменную модель и обновляет данные в PostgreSQL.
В ходе синхронизации фиксируются:
новын события
исчезнувшие события
изменение коэффициентов

Изменения сохраняются в LineChange и отправляются в очередь RabbitMQ.

События, которые больше не приходят от Fonbet, не удаляются из БД: им устанавливается статус `closed` и признак `blocked = true`. Это позволяет сохранять историю и учитывать исчезновение события при формировании diff.

## Хранение данных

Основные данные события (вид спорта, турнир, участники и время начала) хранятся отдельно от коэффициентов. Коэффициенты вынесены в отдельную сущность `Factor`, связанную с событием. История изменений хранится в LineChange.

Пример файла настроек находится в `.env.example`.

## Fonbet API

Для получения prematch-линии используется endpoint:
/ma/events/list?lang=ru&version=0&scopeMarket=1600

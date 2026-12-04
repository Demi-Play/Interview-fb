FROM node:24-alpine

WORKDIR /app

# Устанавливаем pnpm
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate

# Копируем все файлы монорепозитория
COPY . .

# Устанавливаем строго по зафиксированному lockfile
RUN pnpm install --frozen-lockfile

# Генерируем Prisma Client
RUN pnpm --filter @interview/prisma prisma:generate
RUN pnpm exec tsc --build libs/prisma/tsconfig.json

# Собираем приложение
RUN pnpm --filter @interview/parsing build

EXPOSE 3000

CMD ["pnpm", "--filter", "@interview/parsing", "start:prod"]

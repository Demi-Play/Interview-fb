import { registerAs } from '@nestjs/config';

export const fonbetConfig = registerAs('fonbet', () => ({
  base: process.env.FONBET_API_BASE ?? 'https://line-lb61.bk6bba-resources.com',
  endpoint: process.env.FONBET_API_ENDPOINT ?? '/ma/events/list',
  lang: process.env.FONBET_API_LANG ?? 'ru',
  scopeMarket: process.env.FONBET_API_SCOPE_MARKET ?? '1600',
}));

export const syncConfig = registerAs('sync', () => ({
  intervalMs: Number(process.env.SYNC_INTERVAL_MS ?? 60000),
}));

export const databaseConfig = registerAs('database', () => ({
  url: process.env.DATABASE_URL ?? 'postgresql://fonbet:fonbet@localhost:5432/fonbet?schema=public',
}));

export const rabbitmqConfig = registerAs('rabbitmq', () => ({
  url: process.env.RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672',
  queue: process.env.RABBITMQ_QUEUE ?? 'fonbet.line.changes',
  exchange: process.env.RABBITMQ_EXCHANGE ?? 'fonbet.line',
}));

export const appConfig = registerAs('app', () => ({
  port: Number(process.env.PORT ?? 3000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
}));

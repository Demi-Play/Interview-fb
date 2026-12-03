import { config as loadDotEnv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'prisma/config';

if (!process.env.DATABASE_URL) {
  loadDotEnv({
    path: resolve(dirname(fileURLToPath(import.meta.url)), '../../.env'),
  });
}

export default defineConfig({
  datasource: {
    url: process.env.DATABASE_URL,
  },
});

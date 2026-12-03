import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  fonbetConfig,
  syncConfig,
  databaseConfig,
  rabbitmqConfig,
  appConfig,
} from './config/configuration.js';
import { PrismaModule } from '@interview/prisma';
import { FonbetModule } from './fonbet/fonbet.module.js';
import { SyncModule } from './sync/sync.module.js';
import { RabbitMQModule } from './rabbitmq/rabbitmq.module.js';
import { LineModule } from './line/line.module.js';
import { HealthController } from './health.controller.js';

@Module({
  controllers: [HealthController],
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [
        fonbetConfig,
        syncConfig,
        databaseConfig,
        rabbitmqConfig,
        appConfig,
      ],
      envFilePath: ['.env'],
    }),
    PrismaModule,
    FonbetModule,
    SyncModule,
    RabbitMQModule,
    LineModule,
  ],
})
export class AppModule {}

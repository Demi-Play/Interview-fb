import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '@interview/prisma';
import { FonbetModule } from '../fonbet/fonbet.module.js';
import { RabbitMQModule } from '../rabbitmq/rabbitmq.module.js';
import { SyncService } from './sync.service.js';
import { SyncCron } from './sync.cron.js';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    FonbetModule,
    RabbitMQModule,
  ],
  providers: [SyncService, SyncCron],
  exports: [SyncService, SyncCron],
})
export class SyncModule {}

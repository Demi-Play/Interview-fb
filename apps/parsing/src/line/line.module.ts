import { Module } from '@nestjs/common';
import { PrismaModule } from '@interview/prisma';
import { SyncModule } from '../sync/sync.module.js';
import { LineController } from './line.controller.js';

// модуль подключения призмы и синхронизации линии Fonbet
@Module({
  imports: [PrismaModule, SyncModule],
  controllers: [LineController],
})
export class LineModule {}

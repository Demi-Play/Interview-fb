import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { FonbetClient } from './client/fonbet.client.js';
import { FonbetMapper } from './mapper/fonbet.mapper.js';
import { FonbetService } from './fonbet.service.js';

@Module({
  imports: [ConfigModule],
  providers: [FonbetClient, FonbetMapper, FonbetService],
  exports: [FonbetService, FonbetMapper],
})
export class FonbetModule {}

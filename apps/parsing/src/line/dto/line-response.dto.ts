import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional } from 'class-validator';
import { Transform } from 'class-transformer';
import type { LineChangeMessage } from '../../rabbitmq/dto/line-change.dto.js';

// DTO для API ответов линии
export class EventResponseDto {
  @ApiProperty({ description: 'Внутренний ID события в БД' })
  id: number;

  @ApiProperty({ description: 'ID события в Fonbet API' })
  fonbetId: number;

  @ApiProperty({ description: 'Название команды 1' })
  team1: string;

  @ApiProperty({ description: 'Название команды 2' })
  team2: string;

  @ApiProperty({ description: 'Время начала (ISO)' })
  startTimeIso: string;

  @ApiProperty({ description: 'Статус: prematch | closed | live' })
  status: string;

  @ApiPropertyOptional({ description: 'Заблокировано' })
  blocked?: boolean;

  @ApiPropertyOptional({ description: 'ID вида спорта' })
  sportId?: number;

  @ApiPropertyOptional({ description: 'ID турнира' })
  tournamentId?: number;
}

export class PrematchResponseDto {
  @ApiProperty({ description: 'Количество prematch-событий' })
  count: number;

  @ApiProperty({ description: 'Список событий' })
  events: EventResponseDto[];
}

export class ChangesResponseDto {
  @ApiProperty({ description: 'Количество изменений' })
  count: number;

  @ApiProperty({ description: 'Список изменений' })
  changes: unknown[];
}

export class SyncResponseDto {
  @ApiProperty({ description: 'Хост, с которого загружены данные' }) // хочу сверить данные на актуальность
  host: string;

  @ApiProperty({ description: 'Статистика синхронизации' })
  counts: {
    sports: number;
    tournaments: number;
    teams: number;
    events: number;
    skippedEvents: number;
    prematchEvents: number;
    factors: number;
    changes: number;
  };

  @ApiProperty({ description: 'Список изменений (для RabbitMQ)' })
  changes: LineChangeMessage[];
}

export class SyncQueryDto {
  @ApiPropertyOptional({
    description: 'Версия с которой загружать (0 = полная)',
  })
  @IsOptional()
  @Transform(({ value }) => Number(value ?? 0))
  @IsNumber()
  version?: number;
}

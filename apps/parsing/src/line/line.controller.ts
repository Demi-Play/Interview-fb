import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  Inject,
  forwardRef,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiBody,
} from '@nestjs/swagger';
import { SyncCron } from '../sync/sync.cron.js';
import {
  PrematchResponseDto,
  ChangesResponseDto,
  SyncResponseDto,
  SyncQueryDto,
} from './dto/line-response.dto.js';
import { PrismaService } from '@interview/prisma';
import type { Prisma } from '@interview/prisma';

const lineEventSelect = {
  id: true,
  fonbetId: true,
  team1: true,
  team2: true,
  team1Name: true,
  team2Name: true,
  startTime: true,
  status: true,
  blocked: true,
  sportId: true,
  tournamentId: true,
} satisfies Prisma.EventSelect;

type LineEvent = Prisma.EventGetPayload<{ select: typeof lineEventSelect }>;

// REST API для работы с prematch-линией Fonbet.
// Подключён Swagger + Scalar API Reference.
@ApiTags('line')
@Controller('line')
export class LineController {
  constructor(
    @Inject(forwardRef(() => SyncCron)) private readonly syncCron: SyncCron,
    private readonly prisma: PrismaService,
  ) {}

  // Получить текущие prematch-события только с именами команд, без лайвов
  @Get('prematch')
  @ApiOperation({ summary: 'Список prematch-событий Fonbet' })
  @ApiResponse({
    status: 200,
    type: PrematchResponseDto,
    description: 'Список актуальных prematch-событий',
  })
  async getPrematch(): Promise<PrematchResponseDto> {
    const events: LineEvent[] = await this.prisma.event.findMany({
      where: { status: 'prematch', blocked: false },
      select: lineEventSelect,
      orderBy: { startTime: 'asc' },
      take: 1000,
    });

    return {
      count: events.length,
      events: events.map((e) => ({
        id: e.id,
        fonbetId: e.fonbetId,
        team1: e.team1?.name || e.team1Name || '',
        team2: e.team2?.name || e.team2Name || '',
        startTimeIso: e.startTime.toISOString(),
        status: e.status,
        blocked: e.blocked,
        sportId: e.sportId,
        tournamentId: e.tournamentId ?? undefined,
      })),
    };
  }

  // Получить все события включая closed/live для дифа
  // их все равно нужно держать, так как прематч со временем станет лайвом или закроется
  @Get('events')
  @ApiOperation({
    summary: 'Все события линии (для отслеживания смены статуса)',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: 'prematch | closed | live',
  })
  @ApiResponse({ status: 200, description: 'Список событий' })
  async getEvents(@Query('status') status?: string) {
    const where = status ? { status } : {};
    const events: LineEvent[] = await this.prisma.event.findMany({
      where,
      select: lineEventSelect,
      orderBy: { startTime: 'desc' },
      take: 500,
    });
    return {
      count: events.length,
      events: events.map((event) => ({
        ...event,
        startTimeIso: event.startTime.toISOString(),
      })),
    };
  }

  // Запустить ручную синхронизацию линии
  @Post('sync')
  @ApiOperation({ summary: 'Ручная синхронизация prematch линии' })
  @ApiBody({ type: SyncQueryDto })
  @ApiResponse({ status: 200, type: SyncResponseDto })
  async manualSync(
    @Body() dto: SyncQueryDto = { version: 0 },
  ): Promise<SyncResponseDto> {
    const result = await this.syncCron.triggerSync(dto.version ?? 0);
    return {
      host: result.host,
      counts: result.counts,
      changes: result.changes,
    };
  }

  // Получить последние изменения линии
  @Get('changes')
  @ApiOperation({ summary: 'Последние изменения линии для RabbitMQ' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Лимит записей',
    type: Number,
  })
  @ApiResponse({ status: 200, type: ChangesResponseDto })
  async getChanges(@Query('limit') limit?: string) {
    const take = limit ? Number(limit) : 100;

    const syncLogs = await this.prisma.syncLog.findMany({
      orderBy: { startedAt: 'desc' },
      take: 1,
    });

    const lineChanges = await this.prisma.lineChange.findMany({
      orderBy: { createdAt: 'desc' },
      take,
    });

    return {
      count: lineChanges.length,
      changes: lineChanges,
      lastSync: syncLogs[0] ?? null,
    };
  }

  // cтатистика по линиям
  @Get('stats')
  @ApiOperation({ summary: 'Статистика по событиям и коэффициентам' })
  @ApiResponse({ status: 200, description: 'Статистика' })
  async getStats() {
    const [
      totalEvents,
      prematchEvents,
      closedEvents,
      liveEvents,
      totalFactors,
      totalSyncs,
    ] = await Promise.all([
      this.prisma.event.count(),
      this.prisma.event.count({ where: { status: 'prematch' } }),
      this.prisma.event.count({ where: { status: 'closed' } }),
      this.prisma.event.count({ where: { status: 'live' } }),
      this.prisma.factor.count(),
      this.prisma.syncLog.count(),
    ]);

    return {
      totalEvents,
      prematchEvents,
      closedEvents,
      liveEvents,
      totalFactors,
      totalSyncs,
    };
  }
}

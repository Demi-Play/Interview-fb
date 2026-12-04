import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@interview/prisma'
import { PrismaService } from '@interview/prisma';
import { FonbetService } from '../fonbet/fonbet.service.js';
import { RabbitMQService } from '../rabbitmq/rabbitmq.service.js';
import type { NormalizedData } from '../fonbet/dto/normalized.dto.js';
import type { SyncResult, LineChangeMessage } from './dto/sync-result.dto.js';

interface SyncStats {
  eventsAdded: number;
  eventsUpdated: number;
  factorsAdded: number;
  factorsUpdated: number;
}

interface UpsertResult {
  changes: LineChangeMessage[];
  skippedEvents: number;
  stats: SyncStats;
}

interface ExistingEvent {
  id: number;
  fonbetId: number;
  status: string;
  blocked: boolean;
  startTime: Date;
  team1Id: number | null;
  team2Id: number | null;
  team1Name: string | null;
  team2Name: string | null;
  updatedAt: Date;
}

interface ExistingFactor {
  id: number;
  fonbetId: number;
  eventId: number;
  value: number;
  handicap: number | null;
  point: string | null;
}

/**
 * Сервис синхронизации prematch-линии.
 * Оркестрирует: загрузка -> нормализация -> дифф -> запись в БД -> публикация изменений в RabbitMQ.
 */
@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  private lastPacketVersion: number | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly fonbetService: FonbetService,
    private readonly rabbitMQ: RabbitMQService,
  ) {}

  /**
   * Выполняет один цикл синхронизации. Без версии продолжает с последнего пакета.
   */
  async sync(version?: number): Promise<SyncResult> {
    const startedAt = new Date();
    this.logger.log('Начало цикла синхронизации prematch-линии...');

    // 1. Загрузить и нормализовать (слой интеграции: клиент + маппер)
    const { normalized, host } = await this.fonbetService.fetchAndNormalize(
      version ?? this.lastPacketVersion ?? 0,
    );

    // 2. Упсерт статики и событий в БД, собрать изменения (дифф)
    const { changes, skippedEvents, stats } =
      await this.upsertAndDiff(normalized);
    this.lastPacketVersion =
      typeof normalized.meta.packetVersion === 'number'
        ? normalized.meta.packetVersion
        : this.lastPacketVersion;

    if (changes.length > 0) {
      await this.prisma.lineChange.createMany({
        data: changes.map((change) => ({
          eventFonbetId: change.eventFonbetId,
          type: change.type,
          field: change.field,
          oldValue: change.oldValue == null ? undefined : change.oldValue,
          newValue: change.newValue == null ? undefined : change.newValue,
          createdAt: new Date(change.changedAt),
        })),
      });
    }

    // 3. Записать лог синхронизации
    const finishedAt = new Date();
    await this.prisma.syncLog.create({
      data: {
        startedAt,
        finishedAt,
        ...stats,
        status: 'success',
      },
    });

    // 4. Опубликовать изменения в RabbitMQ (только изменения)
    if (this.rabbitMQ.isConnected() && changes.length > 0) {
      await this.rabbitMQ.publishChanges(changes);
    } else if (changes.length > 0) {
      this.logger.warn(
        `RabbitMQ недоступен, ${changes.length} изменений не опубликованы`,
      );
    }

    const result: SyncResult = {
      host,
      meta: normalized.meta,
      counts: {
        sports: normalized.sports.length,
        tournaments: normalized.tournaments.length,
        teams: normalized.teams.length,
        events: normalized.events.length,
        skippedEvents,
        prematchEvents: normalized.prematchEvents.length,
        factors: normalized.factors.length,
        changes: changes.length,
      },
      changes,
    };

    this.logger.log(
      `Синхронизация завершена: ${result.counts.events} событий, ` +
        `пропущено: ${result.counts.skippedEvents}, ` +
        `${result.counts.prematchEvents} prematch, ${result.counts.factors} котировок, ` +
        `${result.counts.changes} изменений`,
    );

    return result;
  }

  /**
   * Упсерт статики и событий в БД + вычисление диффа относительно предыдущего состояния.
   * Разделение на статику и динамику: событие не перезаписывается при каждом изменении коэффициента.
   */
  private async upsertAndDiff(
    normalized: NormalizedData,
  ): Promise<UpsertResult> {
    const changes: LineChangeMessage[] = [];
    const stats: SyncStats = {
      eventsAdded: 0,
      eventsUpdated: 0,
      factorsAdded: 0,
      factorsUpdated: 0,
    };
    let skippedEvents = 0;
    const now = new Date().toISOString();

    // --- Предзагрузка спортов ---
    const sportMap = new Map<number, number>(); // fonbetId -> prisma id
    const dbSports = await this.prisma.sport.findMany({
      select: { id: true, fonbetId: true },
    });
    for (const s of dbSports) {
      sportMap.set(s.fonbetId, s.id);
    }

    // --- Статика: виды спорта ---
    for (const sport of normalized.sports) {
      const existing = sportMap.get(sport.id);
      if (existing) {
        await this.prisma.sport.update({
          where: { id: existing },
          data: {
            name: sport.name,
            alias: sport.alias,
            sortOrder: sport.sortOrder,
            updatedAt: new Date(),
          },
        });
      } else {
        const created = await this.prisma.sport.create({
          data: {
            fonbetId: sport.id,
            name: sport.name,
            alias: sport.alias,
            sortOrder: sport.sortOrder,
          },
        });
        sportMap.set(sport.id, created.id);
      }
    }

    // --- Статика: турниры / сегменты ---
    // Сортируем по глубине иерархии, чтобы родительский сегмент создавался раньше дочернего
    const tournamentMap = new Map<
      number,
      { id: number; parentId: number | null }
    >();
    for (const t of normalized.tournaments) {
      tournamentMap.set(t.id, { id: t.id, parentId: t.parentId });
    }
    const depthCache = new Map<number, number>();
    const getDepth = (id: number, visited: Set<number> = new Set()): number => {
      const cached = depthCache.get(id);
      if (cached !== undefined) return cached;
      if (visited.has(id)) return 0;
      visited.add(id);
      const t = tournamentMap.get(id);
      const depth =
        t && t.parentId !== null ? getDepth(t.parentId, visited) + 1 : 0;
      depthCache.set(id, depth);
      return depth;
    };
    const sortedTournaments = [...normalized.tournaments].sort(
      (a, b) => getDepth(a.id) - getDepth(b.id),
    );

    // DB id турнира по fonbetId (включая созданные в этом цикле)
    const tournamentDbMap = new Map<number, number>();
    const dbTournaments = await this.prisma.tournament.findMany({
      select: { id: true, fonbetId: true },
    });
    for (const t of dbTournaments) {
      tournamentDbMap.set(t.fonbetId, t.id);
    }

    for (const tournament of sortedTournaments) {
      const sportDbId = sportMap.get(tournament.sportId);
      if (sportDbId === undefined) {
        this.logger.warn(
          `Пропускаю турнир Fonbet ${tournament.id}: вид спорта ${tournament.sportId} не найден`,
        );
        continue;
      }

      // parentId проставляем только если родитель уже известен (создан в этом или предыдущем цикле)
      const parentDbId = tournament.parentId
        ? tournamentDbMap.get(tournament.parentId)
        : undefined;

      const tournamentRecord = await this.prisma.tournament.upsert({
        where: { fonbetId: tournament.id },
        update: {
          name: tournament.name,
          parentId: parentDbId ?? undefined,
          sportId: sportDbId,
          regionId: tournament.regionId ?? undefined,
          tournamentInfoId: tournament.tournamentInfoId ?? undefined,
          sportCategoryId: tournament.sportCategoryId ?? undefined,
          geoCategoryId: tournament.geoCategoryId ?? undefined,
          updatedAt: new Date(),
        },
        create: {
          fonbetId: tournament.id,
          name: tournament.name,
          parentId: parentDbId ?? undefined,
          sportId: sportDbId,
          regionId: tournament.regionId ?? undefined,
          tournamentInfoId: tournament.tournamentInfoId ?? undefined,
          sportCategoryId: tournament.sportCategoryId ?? undefined,
          geoCategoryId: tournament.geoCategoryId ?? undefined,
        },
      });
      tournamentDbMap.set(tournament.id, tournamentRecord.id);
    }

    // Предзагрузка команд
    const teamMap = new Map<number, number>(); // fonbetId -> prisma id
    const dbTeams = await this.prisma.team.findMany({
      select: { id: true, fonbetId: true },
    });
    for (const t of dbTeams) {
      teamMap.set(t.fonbetId, t.id);
    }

    // --- Статика: команды ---
    for (const team of normalized.teams) {
      const existing = teamMap.get(team.id);
      if (existing) {
        await this.prisma.team.update({
          where: { id: existing },
          data: {
            name: team.name,
            short: team.short ?? undefined,
            short2: team.short2 ?? undefined,
            regionId: team.regionId ?? undefined,
            updatedAt: new Date(),
          },
        });
      } else {
        const created = await this.prisma.team.create({
          data: {
            fonbetId: team.id,
            name: team.name,
            short: team.short ?? undefined,
            short2: team.short2 ?? undefined,
            regionId: team.regionId ?? undefined,
          },
        });
        teamMap.set(team.id, created.id);
      }
    }

    // Предзагрузка существующих событий для диффа
    const existingEvents: ExistingEvent[] = await this.prisma.event.findMany({
      select: {
        id: true,
        fonbetId: true,
        status: true,
        blocked: true,
        startTime: true,
        team1Id: true,
        team2Id: true,
        team1Name: true,
        team2Name: true,
        updatedAt: true,
      },
    });
    const existingEventMap = new Map<number, ExistingEvent>();
    for (const e of existingEvents) {
      existingEventMap.set(e.fonbetId, e);
    }

    // Предзагрузка существующих коэффициентов для диффа
    const existingFactors: ExistingFactor[] = await this.prisma.factor.findMany(
      {
        select: {
          id: true,
          fonbetId: true,
          eventId: true,
          value: true,
          handicap: true,
          point: true,
        },
      },
    );

    // --- Статика: события (без котировок) ---
    // События, ушедшие с линии (были в БД, пропали из API) — помечаем как closed
    const currentFonbetIds = new Set(normalized.events.map((e) => e.id));
    const removedEvents = existingEvents.filter(
      (e) => !currentFonbetIds.has(e.fonbetId),
    );

    for (const removed of removedEvents) {
      await this.prisma.event.update({
        where: { id: removed.id },
        data: { status: 'closed', blocked: true, updatedAt: new Date() },
      });
      stats.eventsUpdated++;
      changes.push({
        type: 'event_removed',
        eventFonbetId: removed.fonbetId,
        field: 'status',
        oldValue: { status: removed.status },
        newValue: { status: 'closed', blocked: true },
        changedAt: now,
        reason: 'removed_from_line',
      });
    }

    // Упсерт текущих событий + дифф по статусу
    for (const event of normalized.events) {
      const team1DbId =
        event.team1Id === null ? null : (teamMap.get(event.team1Id) ?? null);
      const team2DbId =
        event.team2Id === null ? null : (teamMap.get(event.team2Id) ?? null);
      let tournamentDbId: number | undefined;
      if (event.tournamentId) {
        const t = await this.prisma.tournament.findUnique({
          where: { fonbetId: event.tournamentId },
          select: { id: true },
        });
        tournamentDbId = t?.id;
      }

      const existing = existingEventMap.get(event.id);

      if (!existing) {
        const sportDbId = sportMap.get(event.sportId);
        if (sportDbId === undefined) {
          skippedEvents++;
          this.logger.warn(
            `Пропускаю новое событие Fonbet ${event.id}: ` +
              `sportId=${event.sportId} -> не найден`,
          );
          continue;
        }

        // Новое событие
        await this.prisma.event.create({
          data: {
            fonbetId: event.id,
            sportId: sportDbId,
            team1Id: team1DbId,
            team2Id: team2DbId,
            team1Name: event.team1 || undefined,
            team2Name: event.team2 || undefined,
            tournamentId: tournamentDbId ?? undefined,
            startTime: new Date(event.startTime * 1000),
            status: event.status,
            blocked: event.blocked,
          },
        });
        stats.eventsAdded++;
        if (event.status === 'prematch') {
          changes.push({
            type: 'new_event',
            eventFonbetId: event.id,
            field: 'status',
            oldValue: null,
            newValue: { status: event.status },
            changedAt: now,
          });
        }
      } else {
        // Существующее событие — проверяем изменение статуса/полей
        const updateData: Prisma.EventUncheckedUpdateInput = {
          updatedAt: new Date(),
        };

        if (existing.status !== event.status) {
          updateData.status = event.status;
          changes.push({
            type: 'status_changed',
            eventFonbetId: event.id,
            field: 'status',
            oldValue: { status: existing.status },
            newValue: { status: event.status },
            changedAt: now,
          });
        }
        if (existing.blocked !== event.blocked) {
          updateData.blocked = event.blocked;
        }
        if (
          existing.startTime.getTime() !==
          new Date(event.startTime * 1000).getTime()
        ) {
          updateData.startTime = new Date(event.startTime * 1000);
        }
        if (existing.team1Id !== team1DbId) {
          updateData.team1Id = team1DbId;
        }
        if (existing.team2Id !== team2DbId) {
          updateData.team2Id = team2DbId;
        }
        const team1Name = event.team1 || null;
        const team2Name = event.team2 || null;
        if (existing.team1Name !== team1Name) {
          updateData.team1Name = team1Name;
        }
        if (existing.team2Name !== team2Name) {
          updateData.team2Name = team2Name;
        }

        if (Object.keys(updateData).length > 1) {
          await this.prisma.event.update({
            where: { id: existing.id },
            data: updateData,
          });
          stats.eventsUpdated++;
        }
      }
    }

    // --- Динамика: котировки ---
    const fonbetEventIdByDbId = new Map<number, number>(
      existingEvents.map((event) => [event.id, event.fonbetId] as const),
    );
    const currentFactorKeys = new Set(
      normalized.factors.map((f) => `${f.eventId}:${f.factorId}`),
    );

    const existingFactorMap = new Map<
      string,
      { factor: ExistingFactor; eventFonbetId: number }
    >();
    for (const factor of existingFactors) {
      const eventFonbetId = fonbetEventIdByDbId.get(factor.eventId);
      if (eventFonbetId === undefined) {
        this.logger.warn(
          `Пропускаю коэффициент ${factor.id}: событие БД ${factor.eventId} не найдено`,
        );
        continue;
      }
      existingFactorMap.set(`${eventFonbetId}:${factor.fonbetId}`, {
        factor,
        eventFonbetId,
      });
    }

    // Удалённые коэффициенты
    for (const [key, existing] of existingFactorMap) {
      if (!currentFactorKeys.has(key)) {
        await this.prisma.factor.delete({
          where: { id: existing.factor.id },
        });
        changes.push({
          type: 'factor_changed',
          eventFonbetId: existing.eventFonbetId,
          field: 'value',
          oldValue: {
            value: existing.factor.value,
            handicap: existing.factor.handicap,
            point: existing.factor.point,
          },
          newValue: null,
          changedAt: now,
          reason: 'factor_removed',
        });
      }
    }

    // Упсерт текущих коэффициентов
    for (const factor of normalized.factors) {
      const event = await this.prisma.event.findUnique({
        where: { fonbetId: factor.eventId },
        select: { id: true },
      });
      if (!event) continue;

      const existing = existingFactorMap.get(
        `${factor.eventId}:${factor.factorId}`,
      )?.factor;

      if (!existing) {
        await this.prisma.factor.create({
          data: {
            fonbetId: factor.factorId,
            eventId: event.id,
            value: factor.value,
            handicap: factor.handicap ?? undefined,
            point: factor.point ?? undefined,
          },
        });
        stats.factorsAdded++;
        changes.push({
          type: 'factor_changed',
          eventFonbetId: factor.eventId,
          field: 'value',
          oldValue: null,
          newValue: {
            value: factor.value,
            handicap: factor.handicap,
            point: factor.point,
          },
          changedAt: now,
        });
      } else {
        if (
          existing.value !== factor.value ||
          existing.handicap !== factor.handicap ||
          existing.point !== factor.point
        ) {
          await this.prisma.factor.update({
            where: { id: existing.id },
            data: {
              value: factor.value,
              handicap: factor.handicap ?? undefined,
              point: factor.point ?? undefined,
              updatedAt: new Date(),
            },
          });
          stats.factorsUpdated++;
          changes.push({
            type: 'factor_changed',
            eventFonbetId: factor.eventId,
            field: 'value',
            oldValue: {
              value: existing.value,
              handicap: existing.handicap,
              point: existing.point,
            },
            newValue: {
              value: factor.value,
              handicap: factor.handicap,
              point: factor.point,
            },
            changedAt: now,
          });
        }
      }
    }

    return { changes, skippedEvents, stats };
  }
}

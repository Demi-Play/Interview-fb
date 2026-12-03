import { Injectable, Logger } from '@nestjs/common';
import type {
  FonbetEventDto,
  FonbetEventBlockDto,
  FonbetLiveEventInfoDto,
  FonbetRawResponseDto,
  FonbetSportDto,
} from '../dto/fonbet-raw.dto.js';
import {
  NormalizedData,
  SportDto,
  TournamentDto,
  TeamDto,
  EventDto,
  FactorDto,
} from '../dto/normalized.dto.js';

/**
 * Маппер Fonbet.
 * Превращает сырой ответ /ma/events/list во внутреннюю доменную схему,
 * разделяя данные на статику (события, команды, виды спорта, турниры)
 * и динамику (котировки).
 */
@Injectable()
export class FonbetMapper {
  private readonly logger = new Logger(FonbetMapper.name);

  /**
   * Нормализовать ответ Fonbet.
   */
  normalize(raw: FonbetRawResponseDto): NormalizedData {
    const sportsRaw: FonbetSportDto[] = Array.isArray(raw.sports)
      ? raw.sports
      : [];
    const sportById = new Map(
      sportsRaw.map((sport) => [Number(sport.id), sport]),
    );
    const resolveSportId = (id: number): number | undefined => {
      let current = sportById.get(id);
      const visited = new Set<number>();

      while (current && !visited.has(Number(current.id))) {
        visited.add(Number(current.id));
        if (current.kind === 'sport') return Number(current.id);

        const parentIds = [
          current.parentId,
          ...(current.parentIds ?? []).slice().reverse(),
        ].filter((parentId): parentId is number => parentId !== undefined);
        current = parentIds
          .map((parentId) => sportById.get(Number(parentId)))
          .find((parent) => parent !== undefined);
      }

      return undefined;
    };
    const eventsRaw: FonbetEventDto[] = Array.isArray(raw.events)
      ? raw.events
      : [];
    const customFactorsRaw = Array.isArray(raw.customFactors)
      ? raw.customFactors
      : [];
    const eventBlocksRaw: FonbetEventBlockDto[] = Array.isArray(raw.eventBlocks)
      ? raw.eventBlocks
      : [];
    const liveEventInfosRaw: FonbetLiveEventInfoDto[] = Array.isArray(
      raw.liveEventInfos,
    )
      ? raw.liveEventInfos
      : [];

    const blockedEventIds = new Set<number>(
      eventBlocksRaw
        .map((b) => Number(b.eventId))
        .filter((id) => Number.isFinite(id)),
    );
    const liveEventIds = new Set<number>(
      liveEventInfosRaw
        .map((li) => Number(li.eventId))
        .filter((id) => Number.isFinite(id)),
    );

    // --- Статика: виды спорта (kind === 'sport') ---
    const sports: SportDto[] = sportsRaw
      .filter((s) => s.kind === 'sport')
      .map((s) => ({
        id: Number(s.id),
        name: String(s.name ?? ''),
        alias: s.alias ?? null,
        sortOrder: String(s.sortOrder ?? ''),
      }));

    // --- Статика: турниры / сегменты (kind === 'segment') ---
    const tournaments: TournamentDto[] = sportsRaw.flatMap((s) => {
      if (s.kind !== 'segment') return [];
      const sportId = resolveSportId(Number(s.id));
      if (sportId === undefined) {
        this.logger.warn(
          `Пропускаю сегмент Fonbet ${s.id}: корневой вид спорта не найден`,
        );
        return [];
      }
      return [
        {
          id: Number(s.id),
          name: String(s.name ?? ''),
          sportId,
          parentId: s.parentId ? Number(s.parentId) : null,
          regionId: s.regionId ? Number(s.regionId) : null,
          tournamentInfoId: s.tournamentInfoId
            ? Number(s.tournamentInfoId)
            : null,
          sportCategoryId: s.sportCategoryId ? Number(s.sportCategoryId) : null,
          geoCategoryId: s.geoCategoryId ? Number(s.geoCategoryId) : null,
        },
      ];
    });

    // --- Статика: команды ---
    const teamMap = this.extractTeams(eventsRaw);
    const teams: TeamDto[] = Array.from(teamMap.values()).sort(
      (a, b) => a.id - b.id,
    );

    // --- Статика: события (без котировок) ---
    const teamLookup = new Map(teamMap);
    const events: EventDto[] = eventsRaw.map((ev) =>
      this.mapEvent(
        ev,
        blockedEventIds,
        liveEventIds,
        teamLookup,
        sportById,
        resolveSportId,
      ),
    );

    const prematchEvents: EventDto[] = events.filter(
      (e) => e.status === 'prematch',
    );

    // --- Динамика: котировки ---
    const factors: FactorDto[] = [];
    for (const cf of customFactorsRaw) {
      const eventId = Number(cf.e);
      if (!Number.isFinite(eventId)) continue;
      const factorList = Array.isArray(cf.factors) ? cf.factors : [];
      for (const f of factorList) {
        factors.push({
          eventId,
          factorId: Number(f.f),
          value: Number(f.v),
          handicap: f.p !== undefined && f.p !== null ? Number(f.p) : null,
          point: f.pt !== undefined && f.pt !== null ? String(f.pt) : null,
        });
      }
    }

    // meta — версии пакета для диффа / инкрементальной подкачки
    const meta: Record<string, unknown> = {
      packetVersion: raw.packetVersion,
      fetchedAt: new Date().toISOString(),
    };

    return {
      sports,
      tournaments,
      teams,
      events,
      prematchEvents,
      factors,
      meta,
    };
  }

  /**
   * Извлечь уникальные команды из событий.
   */
  private extractTeams(events: FonbetEventDto[]): Map<
    number,
    {
      id: number;
      name: string;
      short: string | null;
      short2: string | null;
      regionId: number | null;
    }
  > {
    const map = new Map<
      number,
      {
        id: number;
        name: string;
        short: string | null;
        short2: string | null;
        regionId: number | null;
      }
    >();
    for (const ev of events) {
      const add = (
        id: number | undefined,
        name: string | undefined,
        short: string | undefined,
        short2: string | undefined,
        regionId: number | undefined,
      ) => {
        const teamId = Number(id);
        if (!Number.isFinite(teamId) || teamId <= 0 || map.has(teamId)) return;
        map.set(teamId, {
          id: teamId,
          name: name ?? '',
          short: short ?? '',
          short2: short2 ?? '',
          regionId: regionId ?? null,
        });
      };
      add(ev.team1Id, ev.team1, ev.team1m, ev.team1s, ev.team1RegionId);
      add(ev.team2Id, ev.team2, ev.team2m, ev.team2s, ev.team2RegionId);
    }
    return map;
  }

  /**
   * Построить объект события со статусом prematch/closed/live.
   */
  private mapEvent(
    ev: FonbetEventDto,
    blockedEventIds: Set<number>,
    liveEventIds: Set<number>,
    teamLookup: Map<number, { name: string }>,
    sportById: Map<number, FonbetSportDto>,
    resolveSportId: (id: number) => number | undefined,
  ): EventDto {
    const isBlocked = blockedEventIds.has(Number(ev.id));
    const isLive = liveEventIds.has(Number(ev.id));
    let status: 'prematch' | 'closed' | 'live' = 'prematch';
    if (isBlocked || ev.place !== 'line') status = 'closed';
    if (isLive) status = 'live';

    const team1Id = Number(ev.team1Id);
    const team2Id = Number(ev.team2Id);
    const validTeam1Id =
      Number.isFinite(team1Id) && team1Id > 0 ? team1Id : null;
    const validTeam2Id =
      Number.isFinite(team2Id) && team2Id > 0 ? team2Id : null;
    const t1 = validTeam1Id === null ? undefined : teamLookup.get(validTeam1Id);
    const t2 = validTeam2Id === null ? undefined : teamLookup.get(validTeam2Id);

    const startTime = Number(ev.startTime) || 0;
    const rawSportId = Number(ev.sportId);
    const sportNode = sportById.get(rawSportId);
    const rawTournamentInfoId = Number(ev.tournamentInfoId);
    const tournamentInfoNode = sportById.get(rawTournamentInfoId);

    return {
      id: Number(ev.id),
      sportId: resolveSportId(rawSportId) ?? rawSportId,
      team1Id: validTeam1Id,
      team2Id: validTeam2Id,
      team1: t1?.name || ev.team1 || '',
      team2: t2?.name || ev.team2 || '',
      startTime,
      status,
      blocked: isBlocked,
      tournamentId:
        sportNode?.kind === 'segment'
          ? rawSportId
          : tournamentInfoNode?.kind === 'segment'
            ? rawTournamentInfoId
            : null,
    };
  }
}

// Доменные модели (внутренняя схема, не зависящая от формата внешнего API Fonbet)
export interface SportDto {
  id: number;
  name: string;
  alias: string | null;
  sortOrder: string;
}

export interface TournamentDto {
  id: number;
  name: string;
  sportId: number;
  parentId: number | null;
  regionId: number | null;
  tournamentInfoId: number | null;
  sportCategoryId: number | null;
  geoCategoryId: number | null;
}

export interface TeamDto {
  id: number;
  name: string;
  short: string | null;
  short2: string | null;
  regionId: number | null;
}

export interface EventDto {
  id: number;
  sportId: number;
  team1Id: number | null;
  team2Id: number | null;
  team1: string;
  team2: string;
  startTime: number;
  status: 'prematch' | 'closed' | 'live';
  blocked: boolean;
  tournamentId: number | null;
}

export interface FactorDto {
  eventId: number;
  factorId: number;
  value: number;
  handicap: number | null;
  point: string | null;
}

export interface NormalizedData {
  sports: SportDto[];
  tournaments: TournamentDto[];
  teams: TeamDto[];
  events: EventDto[];
  prematchEvents: EventDto[];
  factors: FactorDto[];
  meta: Record<string, any>;
}

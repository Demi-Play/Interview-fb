export interface FonbetSportDto {
  id: number;
  kind: 'sport' | 'segment';
  sortOrder: string;
  name: string;
  alias?: string;
  parentId?: number;
  parentIds?: number[];
  regionId?: number;
  tournamentInfoId?: number;
  geoCategoryId?: number;
  sportCategoryId?: number;
  searchKeyWords?: string;
}

export interface FonbetEventDto {
  id: number;
  sportId: number;
  team1Id?: number;
  team2Id?: number;
  team1?: string;
  team1m?: string;
  team1s?: string;
  team2?: string;
  team2m?: string;
  team2s?: string;
  team1RegionId?: number;
  team2RegionId?: number;
  startTime: number;
  place: string;
  tournamentInfoId?: number;
}

export interface FonbetEventBlockDto {
  eventId: number;
}

export interface FonbetLiveEventInfoDto {
  eventId: number;
}

export interface FonbetCustomFactorDto {
  e: number;
  factors: Array<{
    f: number;
    v: number;
    p?: number;
    pt?: string;
  }>;
}

export interface FonbetRawResponseDto {
  packetVersion?: number;
  sports?: FonbetSportDto[];
  events?: FonbetEventDto[];
  eventBlocks?: FonbetEventBlockDto[];
  liveEventInfos?: FonbetLiveEventInfoDto[];
  customFactors?: FonbetCustomFactorDto[];
}

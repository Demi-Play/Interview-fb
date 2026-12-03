import type { LineChangeMessage } from '../../rabbitmq/dto/line-change.dto.js';

export type { LineChangeMessage } from '../../rabbitmq/dto/line-change.dto.js';

//  DTO для результата синхронизации
export interface SyncResult {
  host: string;
  meta: Record<string, unknown>;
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
  changes: LineChangeMessage[];
}

import { Injectable, Logger } from '@nestjs/common';
import { FonbetClient } from './client/fonbet.client.js';
import { FonbetMapper } from './mapper/fonbet.mapper.js';
import { NormalizedData } from './dto/normalized.dto.js';

/**
 * Сервис Fonbet — загрузка и нормализация prematch-линии.
 */
@Injectable()
export class FonbetService {
  private readonly logger = new Logger(FonbetService.name);

  constructor(
    private readonly fonbetClient: FonbetClient,
    private readonly fonbetMapper: FonbetMapper,
  ) {}

  /**
   * Загрузить и нормализовать prematch-линию.
   * @param version — версия с которой качать (0 = полная выгрузка)
   */
  async fetchAndNormalize(version = 0): Promise<{ normalized: NormalizedData; host: string }> {
    const { data: raw, host } = await this.fonbetClient.fetchPrematchLineWithFallback(version);
    const normalized = this.fonbetMapper.normalize(raw);

    this.logger.log(
      `Нормализовано: ${normalized.sports.length} спорт, ${normalized.tournaments.length} тур, ` +
        `${normalized.teams.length} команды, ${normalized.events.length} события (prematch: ${normalized.prematchEvents.length}), ` +
        `${normalized.factors.length} котировки`
    );

    return { normalized, host };
  }
}

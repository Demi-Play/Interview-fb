import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FonbetRawResponseDto } from '../dto/fonbet-raw.dto.js';


// Клиент Fonbet prematch-линии
// Пробует первичный хост, при неудаче резервные
// скачивает сырые ответы АПИ
@Injectable()
export class FonbetClient implements OnModuleInit {
  private readonly logger = new Logger(FonbetClient.name);

  private primaryHost: string;
  private fallbackHosts: string[] = [];

  private readonly headers: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'ru-RU,ru;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    Origin: 'https://fon.bet',
    Referer: 'https://fon.bet/',
    Connection: 'keep-alive',
  };

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    this.primaryHost =
      this.configService.get<string>('fonbet.base') ??
      'https://line-lb61.bk6bba-resources.com';
    // Резервные хосты из конфига сайта fon.bet (lineQueues / line)
    this.fallbackHosts = [
      'https://line-lb61.bk6bba-resources.ru',
      'https://line-lb51.bk6bba-resources.ru',
      'https://line-lb51.bk6bba-resources.com',
      'https://line-vk01-w.bk6bba-resources.ru',
    ].filter((host) => host !== this.primaryHost);
  }

  //  Грузит всю линию.
  //  @param version — версия с которой качать (0 = полная выгрузка)
  //  @returns { data, host }
  async fetchPrematchLine(version = 0): Promise<{ data: FonbetRawResponseDto; host: string }> {
    const endpoint = this.configService.get<string>('fonbet.endpoint') ?? '/ma/events/list';
    const lang = this.configService.get<string>('fonbet.lang') ?? 'ru';
    const scopeMarket = this.configService.get<string>('fonbet.scopeMarket') ?? '1600';

    const url = `${this.primaryHost}${endpoint}?lang=${lang}&version=${version}&scopeMarket=${scopeMarket}`;

    try {
      const response = await fetch(url, {
        headers: this.headers,
        signal: AbortSignal.timeout(60000),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const text = await response.text();
      const data: FonbetRawResponseDto = JSON.parse(text);

      return { data, host: this.primaryHost };
    } catch (err) {
      this.logger.warn(`Хост АПИ ${this.primaryHost} недоступен: ${(err as Error).message}`);
      throw err;
    }
  }

  //  Загрузить линию с авто фолбэком на резервы
  async fetchPrematchLineWithFallback(version = 0): Promise<{
    data: FonbetRawResponseDto;
    host: string;
    attempts: Array<{ host: string; error: string }>;
  }> {
    const attempts: Array<{ host: string; error: string }> = [];
    const hosts = [this.primaryHost, ...this.fallbackHosts];

    for (const host of hosts) {
      try {
        const endpoint = this.configService.get<string>('fonbet.endpoint') ?? '/ma/events/list';
        const lang = this.configService.get<string>('fonbet.lang') ?? 'ru';
        const scopeMarket = this.configService.get<string>('fonbet.scopeMarket') ?? '1600';

        const url = `${host}${endpoint}?lang=${lang}&version=${version}&scopeMarket=${scopeMarket}`;

        const response = await fetch(url, {
          headers: this.headers,
          signal: AbortSignal.timeout(60000),
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const text = await response.text();
        const data: FonbetRawResponseDto = JSON.parse(text);

        return { data, host, attempts };
      } catch (err) {
        attempts.push({ host, error: (err as Error).message });
        this.logger.warn(`Хост ${host} недоступен: ${(err as Error).message}`);
      }
    }

    throw new Error(`Все хосты Fonbet недоступны. Попытки: ${JSON.stringify(attempts)}`);
  }
}

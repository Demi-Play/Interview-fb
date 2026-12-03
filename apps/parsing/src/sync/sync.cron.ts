import {
  ConflictException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { SyncService } from './sync.service.js';
import { ConfigService } from '@nestjs/config';

/**
 * Планировщик периодического опроса линии Fonbet.
 */
@Injectable()
export class SyncCron implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SyncCron.name);
  private readonly intervalName = 'fonbet-line-sync';
  private readonly intervalMs: number;
  private syncInProgress = false;

  constructor(
    private readonly syncService: SyncService,
    private readonly configService: ConfigService,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {
    this.intervalMs = Number(
      this.configService.get<string>('sync.intervalMs') ?? 60000,
    );
  }

  async onModuleInit() {
    if (!Number.isSafeInteger(this.intervalMs) || this.intervalMs <= 0) {
      throw new Error(
        `Некорректный интервал синхронизации: ${this.intervalMs}`,
      );
    }

    const interval = setInterval(() => {
      void this.handleSync();
    }, this.intervalMs);
    this.schedulerRegistry.addInterval(this.intervalName, interval);
    this.logger.log(
      `Планировщик синхронизации инициализирован. Интервал: ${this.intervalMs} мс`,
    );
  }

  onModuleDestroy() {
    if (this.schedulerRegistry.doesExist('interval', this.intervalName)) {
      this.schedulerRegistry.deleteInterval(this.intervalName);
    }
  }

  /**
   * Выполнить плановую синхронизацию.
   */
  async handleSync() {
    this.logger.log('Запуск плановой синхронизации prematch-линии...');
    try {
      await this.runSync();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.logger.error(
        `Ошибка плановой синхронизации: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * Ручной запуск синхронизации (вызывается из API контроллера).
   */
  async triggerSync(version = 0) {
    return this.runSync(version);
  }

  private async runSync(version?: number) {
    if (this.syncInProgress) {
      throw new ConflictException('Синхронизация уже выполняется');
    }

    this.syncInProgress = true;
    try {
      return await this.syncService.sync(version);
    } finally {
      this.syncInProgress = false;
    }
  }
}

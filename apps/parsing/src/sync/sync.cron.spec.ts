import { ConfigService } from '@nestjs/config';
import type { SchedulerRegistry } from '@nestjs/schedule';
import type { SyncService } from './sync.service.js';
import { SyncCron } from './sync.cron.js';

vi.mock('./sync.service.js', () => ({ SyncService: class SyncService {} }));

describe('SyncCron', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the configured interval and clears it on shutdown', async () => {
    vi.useFakeTimers();
    const intervals = new Map<string, NodeJS.Timeout>();
    const addInterval = vi.fn((name: string, interval: NodeJS.Timeout) => {
      intervals.set(name, interval);
    });
    const deleteInterval = vi.fn((name: string) => {
      const interval = intervals.get(name);
      if (interval) clearInterval(interval);
      intervals.delete(name);
    });
    const schedulerRegistry = {
      addInterval,
      doesExist: vi.fn(
        (type: string, name: string) =>
          type === 'interval' && intervals.has(name),
      ),
      deleteInterval,
    } as unknown as SchedulerRegistry;
    const configService = {
      get: vi.fn().mockReturnValue('2500'),
    } as unknown as ConfigService;
    const sync = vi.fn().mockResolvedValue({});
    const syncService = { sync } as unknown as SyncService;
    const cron = new SyncCron(syncService, configService, schedulerRegistry);

    await cron.onModuleInit();

    expect(addInterval).toHaveBeenCalledWith(
      'fonbet-line-sync',
      expect.anything(),
    );
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(2499);
    expect(sync).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledTimes(1);

    cron.onModuleDestroy();

    expect(vi.getTimerCount()).toBe(0);
    expect(deleteInterval).toHaveBeenCalledWith('fonbet-line-sync');
  });

  it('passes a requested version through to SyncService', async () => {
    const sync = vi.fn().mockResolvedValue({});
    const syncService = { sync } as unknown as SyncService;
    const configService = {
      get: vi.fn().mockReturnValue('60000'),
    } as unknown as ConfigService;
    const schedulerRegistry = {} as SchedulerRegistry;
    const cron = new SyncCron(syncService, configService, schedulerRegistry);

    await cron.triggerSync(42);

    expect(sync).toHaveBeenCalledWith(42);
  });

  it('rejects overlapping manual syncs', async () => {
    let finishSync: (() => void) | undefined;
    const sync = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishSync = resolve;
        }),
    );
    const syncService = { sync } as unknown as SyncService;
    const configService = {
      get: vi.fn().mockReturnValue('60000'),
    } as unknown as ConfigService;
    const cron = new SyncCron(
      syncService,
      configService,
      {} as SchedulerRegistry,
    );

    const runningSync = cron.triggerSync(1);
    await expect(cron.triggerSync(2)).rejects.toThrow(
      'Синхронизация уже выполняется',
    );
    finishSync?.();
    await runningSync;

    expect(sync).toHaveBeenCalledTimes(1);
  });
});

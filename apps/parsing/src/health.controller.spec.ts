import type { PrismaService } from '@interview/prisma';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('checks PostgreSQL before reporting healthy', async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ '?column?': 1 }]);
    const controller = new HealthController({
      $queryRaw: queryRaw,
    } as unknown as PrismaService);

    await expect(controller.check()).resolves.toEqual({ status: 'ok' });
    expect(queryRaw).toHaveBeenCalledOnce();
  });

  it('does not report healthy when PostgreSQL is unavailable', async () => {
    const queryRaw = vi.fn().mockRejectedValue(new Error('database offline'));
    const controller = new HealthController({
      $queryRaw: queryRaw,
    } as unknown as PrismaService);

    await expect(controller.check()).rejects.toThrow('database offline');
  });
});

import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '@interview/prisma';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { LineController } from '../src/line/line.controller.js';
import { SyncCron } from '../src/sync/sync.cron.js';

vi.mock('@interview/prisma', () => ({
  PrismaService: class PrismaService {},
}));

describe('LineController (e2e)', () => {
  let app: INestApplication<App>;
  let triggerSync: ReturnType<typeof vi.fn>;
  let eventFindMany: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    triggerSync = vi.fn().mockResolvedValue({
      host: 'https://fonbet.example',
      meta: {},
      counts: {
        sports: 1,
        tournaments: 0,
        teams: 2,
        events: 1,
        skippedEvents: 0,
        prematchEvents: 1,
        factors: 2,
        changes: 0,
      },
      changes: [],
    });
    eventFindMany = vi.fn().mockResolvedValue([]);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [LineController],
      providers: [
        { provide: SyncCron, useValue: { triggerSync } },
        {
          provide: PrismaService,
          useValue: { event: { findMany: eventFindMany } },
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('forwards the requested version to a manual sync', async () => {
    await request(app.getHttpServer())
      .post('/api/line/sync')
      .send({ version: 42 })
      .expect(201);

    expect(triggerSync).toHaveBeenCalledWith(42);
  });

  it('uses stored participant names when the event has no team relations', async () => {
    eventFindMany.mockResolvedValue([
      {
        id: 1,
        fonbetId: 500,
        team1: null,
        team2: null,
        team1Name: 'Competitor A',
        team2Name: 'Competitor B',
        startTime: new Date('2026-12-03T18:00:00.000Z'),
        startTimeIso: null,
        status: 'prematch',
        blocked: false,
        sportId: 2,
        tournamentId: 12,
      },
    ]);

    await request(app.getHttpServer())
      .get('/api/line/prematch')
      .expect(200)
      .expect({
        count: 1,
        events: [
          {
            id: 1,
            fonbetId: 500,
            team1: 'Competitor A',
            team2: 'Competitor B',
            startTimeIso: '2026-12-03T18:00:00.000Z',
            status: 'prematch',
            blocked: false,
            sportId: 2,
            tournamentId: 12,
          },
        ],
      });
  });
});

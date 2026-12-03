import type { PrismaService } from '@interview/prisma';
import type { FonbetService } from '../fonbet/fonbet.service.js';
import type { NormalizedData } from '../fonbet/dto/normalized.dto.js';
import type { RabbitMQService } from '../rabbitmq/rabbitmq.service.js';
import { SyncService } from './sync.service.js';

vi.mock('@interview/prisma', () => ({ PrismaService: class PrismaService {} }));
vi.mock('../fonbet/fonbet.service.js', () => ({
  FonbetService: class FonbetService {},
}));
vi.mock('../rabbitmq/rabbitmq.service.js', () => ({
  RabbitMQService: class RabbitMQService {},
}));

describe('SyncService', () => {
  it('creates an event when Fonbet does not provide participant IDs', async () => {
    const normalized: NormalizedData = {
      sports: [],
      tournaments: [],
      teams: [
        { id: 2, name: 'Team 2', short: null, short2: null, regionId: null },
      ],
      events: [
        {
          id: 100,
          sportId: 1,
          team1Id: null,
          team2Id: 2,
          team1: 'Competitor A',
          team2: 'Competitor B',
          startTime: 1_700_000_000,
          status: 'prematch',
          blocked: false,
          tournamentId: null,
        },
      ],
      prematchEvents: [],
      factors: [],
      meta: {},
    };

    const eventCreate = vi.fn().mockResolvedValue({ id: 501 });
    const lineChangeCreateMany = vi.fn().mockResolvedValue({ count: 0 });
    const prisma = {
      sport: { findMany: vi.fn().mockResolvedValue([{ id: 1, fonbetId: 1 }]) },
      tournament: { findMany: vi.fn().mockResolvedValue([]) },
      team: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: 20 }),
      },
      event: {
        findMany: vi.fn().mockResolvedValue([]),
        create: eventCreate,
      },
      factor: { findMany: vi.fn().mockResolvedValue([]) },
      lineChange: { createMany: lineChangeCreateMany },
      syncLog: { create: vi.fn().mockResolvedValue(undefined) },
    } as unknown as PrismaService;
    const fetchAndNormalize = vi.fn().mockResolvedValue({
      normalized,
      host: 'https://fonbet.example',
    });
    const fonbetService = { fetchAndNormalize } as unknown as FonbetService;
    const rabbitMQ = {
      isConnected: vi.fn().mockReturnValue(false),
    } as unknown as RabbitMQService;
    const service = new SyncService(prisma, fonbetService, rabbitMQ);

    const result = await service.sync();

    expect(eventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          fonbetId: 100,
          sportId: 1,
          team1Id: null,
          team2Id: 20,
          team1Name: 'Competitor A',
          team2Name: 'Competitor B',
        }),
      }),
    );
    expect(result.counts.skippedEvents).toBe(0);
    expect(result.counts.events).toBe(1);
    expect(lineChangeCreateMany).toHaveBeenCalled();
  });

  it('uses the database sport ID and persists changes for a new event', async () => {
    const eventCreate = vi.fn().mockResolvedValue({ id: 501 });
    const tournamentUpsert = vi.fn().mockResolvedValue({ id: 701 });
    const lineChangeCreateMany = vi.fn().mockResolvedValue({ count: 1 });
    const normalized: NormalizedData = {
      sports: [],
      tournaments: [
        {
          id: 77,
          name: 'League',
          sportId: 42,
          parentId: 900,
          regionId: null,
          tournamentInfoId: null,
          sportCategoryId: null,
          geoCategoryId: null,
        },
      ],
      teams: [],
      events: [
        {
          id: 9001,
          sportId: 42,
          team1Id: 100,
          team2Id: 200,
          team1: 'Team 1',
          team2: 'Team 2',
          startTime: 1_700_000_000,
          status: 'prematch',
          blocked: false,
          tournamentId: 77,
        },
      ],
      prematchEvents: [],
      factors: [],
      meta: {},
    };
    const prisma = {
      sport: { findMany: vi.fn().mockResolvedValue([{ id: 7, fonbetId: 42 }]) },
      tournament: {
        findMany: vi.fn().mockResolvedValue([]),
        upsert: tournamentUpsert,
        findUnique: vi.fn().mockResolvedValue({ id: 701 }),
      },
      team: {
        findMany: vi.fn().mockResolvedValue([
          { id: 101, fonbetId: 100 },
          { id: 202, fonbetId: 200 },
        ]),
      },
      event: { findMany: vi.fn().mockResolvedValue([]), create: eventCreate },
      factor: { findMany: vi.fn().mockResolvedValue([]) },
      lineChange: { createMany: lineChangeCreateMany },
      syncLog: { create: vi.fn().mockResolvedValue(undefined) },
    } as unknown as PrismaService;
    const fetchAndNormalize = vi.fn().mockResolvedValue({
      normalized,
      host: 'https://fonbet.example',
    });
    const fonbetService = { fetchAndNormalize } as unknown as FonbetService;
    const rabbitMQ = {
      isConnected: vi.fn().mockReturnValue(false),
    } as unknown as RabbitMQService;
    const service = new SyncService(prisma, fonbetService, rabbitMQ);

    await service.sync(88);

    expect(fetchAndNormalize).toHaveBeenCalledWith(88);
    expect(eventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          fonbetId: 9001,
          sportId: 7,
          team1Id: 101,
          team2Id: 202,
          tournamentId: 701,
        }),
      }),
    );
    expect(tournamentUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          fonbetId: 77,
          sportId: 7,
        }),
      }),
    );
    expect(lineChangeCreateMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          eventFonbetId: 9001,
          type: 'new_event',
          field: 'status',
        }),
      ],
    });
  });

  it('matches existing factors by Fonbet event ID, not the database event ID', async () => {
    const factorDelete = vi.fn();
    const factorCreate = vi.fn();
    const factorUpdate = vi.fn();
    const normalized: NormalizedData = {
      sports: [],
      tournaments: [],
      teams: [],
      events: [
        {
          id: 9001,
          sportId: 42,
          team1Id: 100,
          team2Id: 200,
          team1: 'Team 1',
          team2: 'Team 2',
          startTime: 1_700_000_000,
          status: 'prematch',
          blocked: false,
          tournamentId: null,
        },
      ],
      prematchEvents: [],
      factors: [
        {
          eventId: 9001,
          factorId: 45,
          value: 1.8,
          handicap: null,
          point: null,
        },
      ],
      meta: {},
    };
    const prisma = {
      sport: { findMany: vi.fn().mockResolvedValue([{ id: 7, fonbetId: 42 }]) },
      tournament: { findMany: vi.fn().mockResolvedValue([]) },
      team: { findMany: vi.fn().mockResolvedValue([]) },
      event: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 123,
            fonbetId: 9001,
            status: 'prematch',
            blocked: false,
            startTime: new Date(1_700_000_000 * 1000),
            team1Id: null,
            team2Id: null,
            team1Name: 'Team 1',
            team2Name: 'Team 2',
            updatedAt: new Date(),
          },
        ]),
        findUnique: vi.fn().mockResolvedValue({ id: 123 }),
      },
      factor: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 1,
            fonbetId: 45,
            eventId: 123,
            value: 1.8,
            handicap: null,
            point: null,
          },
        ]),
        delete: factorDelete,
        create: factorCreate,
        update: factorUpdate,
      },
      lineChange: { createMany: vi.fn().mockResolvedValue({ count: 0 }) },
      syncLog: { create: vi.fn().mockResolvedValue(undefined) },
    } as unknown as PrismaService;
    const fonbetService = {
      fetchAndNormalize: vi.fn().mockResolvedValue({
        normalized,
        host: 'https://fonbet.example',
      }),
    } as unknown as FonbetService;
    const rabbitMQ = {
      isConnected: vi.fn().mockReturnValue(false),
    } as unknown as RabbitMQService;
    const service = new SyncService(prisma, fonbetService, rabbitMQ);

    await service.sync();

    expect(factorDelete).not.toHaveBeenCalled();
    expect(factorCreate).not.toHaveBeenCalled();
    expect(factorUpdate).not.toHaveBeenCalled();
  });
});

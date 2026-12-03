import { ConfigService } from '@nestjs/config';
import type { FonbetRawResponseDto } from '../dto/fonbet-raw.dto.js';
import { FonbetClient } from './fonbet.client.js';

describe('FonbetClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses the configured primary host and requested packet version', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: vi.fn().mockResolvedValue('{"packetVersion":12}'),
    });
    vi.stubGlobal('fetch', fetchMock);
    const configService = {
      get: vi.fn((key: string) =>
        ({
          'fonbet.base': 'https://primary.example',
          'fonbet.endpoint': '/ma/events/list',
          'fonbet.lang': 'ru',
          'fonbet.scopeMarket': '1600',
        })[key],
      ),
    } as unknown as ConfigService;
    const client = new FonbetClient(configService);
    client.onModuleInit();

    const result = await client.fetchPrematchLineWithFallback(42);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://primary.example/ma/events/list?lang=ru&version=42&scopeMarket=1600',
    );
    expect(result.host).toBe('https://primary.example');
    expect((result.data as FonbetRawResponseDto).packetVersion).toBe(12);
  });

  it('falls back to another configured Fonbet host after a failed request', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('primary unavailable'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: vi.fn().mockResolvedValue('{"packetVersion":13}'),
      });
    vi.stubGlobal('fetch', fetchMock);
    const configService = {
      get: vi.fn((key: string) =>
        ({
          'fonbet.base': 'https://primary.example',
          'fonbet.endpoint': '/ma/events/list',
          'fonbet.lang': 'ru',
          'fonbet.scopeMarket': '1600',
        })[key],
      ),
    } as unknown as ConfigService;
    const client = new FonbetClient(configService);
    client.onModuleInit();

    const result = await client.fetchPrematchLineWithFallback(0);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.host).toBe('https://line-lb61.bk6bba-resources.ru');
    expect(result.attempts).toEqual([
      {
        host: 'https://primary.example',
        error: 'primary unavailable',
      },
    ]);
  });
});

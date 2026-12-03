import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqplib from 'amqplib';
import type { Channel, ChannelModel } from 'amqplib';
import type { LineChangeMessage } from './dto/line-change.dto.js';

// сервис rabbitmmq для пуша изменений линии
// лтправляет только изменения - новые, смена статуса или котировок)
@Injectable()
export class RabbitMQService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitMQService.name);

  private connection: ChannelModel | null = null;
  private channel: Channel | null = null;

  private readonly queue: string;
  private readonly exchange: string;

  constructor(private readonly configService: ConfigService) {
    this.queue =
      this.configService.get<string>('rabbitmq.queue') ?? 'fonbet.line.changes';
    this.exchange =
      this.configService.get<string>('rabbitmq.exchange') ?? 'fonbet.line';
  }

  async onModuleInit() {
    try {
      const url =
        this.configService.get<string>('rabbitmq.url') ??
        'amqp://guest:guest@localhost:5672';
      const connection = await amqplib.connect(url);
      this.connection = connection;
      const channel = await connection.createChannel();
      this.channel = channel;

      await channel.assertExchange(this.exchange, 'topic', {
        durable: true,
      });
      await channel.assertQueue(this.queue, { durable: true });
      await channel.bindQueue(this.queue, this.exchange, 'line.#');

      this.logger.log(
        `rabbitmq подключён. Очередь: ${this.queue}, exchanges: ${this.exchange}`,
      );
    } catch (err) {
      this.logger.error(
        `Не удалось подключиться к rabbitmq: ${(err as Error).message}`,
      );
    }
  }

  async onModuleDestroy() {
    try {
      await this.channel?.close();
      await this.connection?.close();
      this.logger.log('RabbitMQ соединение закрыто');
    } catch (err) {
      this.logger.error(`Ошибка закрытия RabbitMQ: ${(err as Error).message}`);
    }
  }

  // запушить 1 ченж линии
  async publishChange(message: LineChangeMessage): Promise<void> {
    if (!this.channel) {
      this.logger.warn(
        'Канал rabbitmq не инициализирован, сообщение не отправлено',
      );
      return;
    }

    const routingKey = `line.${message.type}`;
    const payload = Buffer.from(JSON.stringify(message));

    this.channel.publish(this.exchange, routingKey, payload, {
      persistent: true,
      type: message.type,
      timestamp: Date.now(),
    });

    this.logger.debug(
      `Опубликовано изменение: ${message.type} eventId=${message.eventFonbetId}`,
    );
  }

  
  // запушить батч изменений
  async publishChanges(messages: LineChangeMessage[]): Promise<void> {
    if (!this.channel || messages.length === 0) {
      return;
    }

    for (const message of messages) {
      await this.publishChange(message);
    }

    this.logger.log(`Опубликовано ${messages.length} изменений в RabbitMQ`);
  }

  isConnected(): boolean {
    return this.channel !== null;
  }
}

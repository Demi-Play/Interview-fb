import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Global prefix
  app.setGlobalPrefix('api');

  // Swagger документация
  const config = new DocumentBuilder()
    .setTitle('Fonbet Prematch Line Parser API')
    .setDescription(
      'REST API для парсинга prematch-линии букмекера Fonbet (fon.bet). ' +
        'Разделение на статику (события, команды, виды спорта) и динамику (котировки). ' +
        'Изменения между циклами синхронизации публикуются в RabbitMQ.'
    )
    .setVersion('1.0.0')
    .addTag('line', 'Работа с линией Fonbet')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  // Scalar API Reference (красивая документация вместо Swagger UI)
  app.use(
    '/reference',
    apiReference({
      spec: {
        content: document,
      },
      theme: 'alternate',
      defaultHttpClient: {
        targetKey: 'node',
        clientKey: 'fetch',
      },
    })
  );

  await app.listen(process.env.PORT ?? 3000);
  console.log(`Application is running on: http://localhost:${process.env.PORT ?? 3000}/api`);
  console.log(`SwaggerUI: http://localhost:${process.env.PORT ?? 3000}/docs`);
  console.log(`Scalar: http://localhost:${process.env.PORT ?? 3000}/reference`);
}
bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});

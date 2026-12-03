import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import type { AppConfig } from './config';

export async function createApp(config: AppConfig) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
    logger: config.NODE_ENV === 'test' ? ['error'] : ['log', 'warn', 'error'],
  });
  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.enableCors({
    origin: config.WEB_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Requested-With', 'X-Workory-Client'],
  });
  app.useBodyParser('json', { limit: '256kb' });
  if (config.ENABLE_SWAGGER && config.NODE_ENV !== 'production') {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Workory API')
        .setDescription('워커리 업무 기록·보고서 API. 조직 데이터는 /orgs/{orgId} 하위에서 서버가 소속·권한을 검증합니다.')
        .setVersion('0.1.0')
        .addBearerAuth()
        .addCookieAuth('workory_session')
        .build(),
    );
    SwaggerModule.setup('api/docs', app, doc, { jsonDocumentUrl: 'api/docs.json' });
  }
  return app;
}

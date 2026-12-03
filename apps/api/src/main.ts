import { Logger } from '@nestjs/common';
import { createApp } from './app.factory';
import { loadConfig } from './config';

async function bootstrap() {
  const config = loadConfig();
  const app = await createApp(config);
  app.enableShutdownHooks();
  await app.listen(config.API_PORT);
  Logger.log(`Workory API listening on :${config.API_PORT} (docs: /api/docs)`, 'Bootstrap');
}

void bootstrap();

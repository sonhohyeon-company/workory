import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { createPrismaClient, type DbClient } from '@workory/database';
import { APP_CONFIG, type AppConfig } from '../config';

@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly db: DbClient;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.db = createPrismaClient(config.DATABASE_URL);
  }

  async onModuleDestroy() {
    await this.db.$disconnect();
  }
}

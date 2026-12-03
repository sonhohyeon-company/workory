import { DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AiController } from './ai/ai.controller';
import { AiService } from './ai/ai.service';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';
import { AuditService } from './common/audit.service';
import { GlobalExceptionFilter } from './common/errors';
import { IdempotencyService } from './common/idempotency.service';
import { PrismaService } from './common/prisma.service';
import { APP_CONFIG, type AppConfig } from './config';
import { DashboardController } from './dashboard/dashboard.controller';
import { GlossariesController } from './glossaries/glossaries.controller';
import { HealthController } from './health.controller';
import { OrgsController } from './orgs/orgs.controller';
import { ProjectsController } from './projects/projects.controller';
import { DailyReportsService } from './reports/daily-reports.service';
import { ExportService } from './reports/export.service';
import { ReportsController } from './reports/reports.controller';
import { WeeklyReportsService } from './reports/weekly-reports.service';
import { WorkLogsController } from './work-logs/work-logs.controller';
import { WorkLogsService } from './work-logs/work-logs.service';

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ name: 'default', ttl: 60_000, limit: config.NODE_ENV === 'test' ? 100_000 : 300 }],
        }),
      ],
      controllers: [
        HealthController,
        AuthController,
        OrgsController,
        ProjectsController,
        GlossariesController,
        WorkLogsController,
        AiController,
        ReportsController,
        DashboardController,
      ],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        PrismaService,
        AuditService,
        IdempotencyService,
        AuthService,
        WorkLogsService,
        AiService,
        DailyReportsService,
        WeeklyReportsService,
        ExportService,
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: GlobalExceptionFilter },
      ],
    };
  }
}

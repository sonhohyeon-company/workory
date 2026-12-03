import { Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { confirmReportTextSchema, rewriteRequestSchema, type ConfirmReportTextInput, type ReportStyle } from '@workory/shared';
import { Org, OrgRoles, type OrgContext } from '../common/context';
import { ApiZodBody, parseId, ZodBody } from '../common/zod';
import { OrgGuard } from '../orgs/org.guard';
import { AiService } from './ai.service';

@ApiTags('ai')
@UseGuards(OrgGuard)
@Controller('orgs/:orgId')
export class AiController {
  constructor(private readonly ai: AiService) {}

  /** 업무 기록 → 전문 보고 문장 + 추천 태그 (미선택). 저장하지 않는 미리보기 */
  @Post('work-logs/:id/rewrite')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiZodBody(rewriteRequestSchema)
  rewrite(@Org() ctx: OrgContext, @Param('id') id: string, @ZodBody(rewriteRequestSchema) body: { style: ReportStyle }) {
    return this.ai.rewrite(ctx, parseId(id), body.style);
  }

  /** 사용자가 확인한 보고 문장 저장 */
  @Put('work-logs/:id/report-text')
  @ApiZodBody(confirmReportTextSchema)
  confirm(@Org() ctx: OrgContext, @Param('id') id: string, @ZodBody(confirmReportTextSchema) body: ConfirmReportTextInput) {
    return this.ai.confirm(ctx, parseId(id), body);
  }

  @Get('ai/usage')
  @OrgRoles('OWNER', 'ADMIN')
  usage(@Org() ctx: OrgContext) {
    return this.ai.usage(ctx);
  }
}

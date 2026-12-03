import { Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { glossarySchema, updateGlossarySchema, type GlossaryInput } from '@workory/shared';
import { z } from 'zod';
import { AuditService } from '../common/audit.service';
import { Org, OrgRoles, type OrgContext } from '../common/context';
import { badRequest, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { ApiZodBody, parseId, ZodBody } from '../common/zod';
import { OrgGuard } from '../orgs/org.guard';

/** 회사별 용어 사전. 변경 이력은 감사 로그에 전후 값으로 남긴다. */
@ApiTags('glossaries')
@UseGuards(OrgGuard)
@Controller('orgs/:orgId/glossaries')
export class GlossariesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  list(@Org() ctx: OrgContext) {
    return this.prisma.db.glossary.findMany({
      where: { organizationId: ctx.orgId },
      orderBy: [{ isActive: 'desc' }, { term: 'asc' }],
      include: { team: { select: { id: true, name: true } }, project: { select: { id: true, name: true } } },
    });
  }

  @Post()
  @OrgRoles('OWNER', 'ADMIN')
  @ApiZodBody(glossarySchema)
  async create(@Org() ctx: OrgContext, @ZodBody(glossarySchema) body: GlossaryInput) {
    await this.assertScope(ctx, body.teamId, body.projectId);
    const row = await this.prisma.db.glossary.create({
      data: { organizationId: ctx.orgId, ...body, createdById: ctx.userId, updatedById: ctx.userId },
    });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'glossary.create', entityType: 'glossary', entityId: row.id, metadata: { after: body } });
    return row;
  }

  @Patch(':id')
  @OrgRoles('OWNER', 'ADMIN')
  @ApiZodBody(updateGlossarySchema)
  async update(@Org() ctx: OrgContext, @Param('id') idRaw: string, @ZodBody(updateGlossarySchema) body: z.infer<typeof updateGlossarySchema>) {
    const id = parseId(idRaw);
    const before = await this.prisma.db.glossary.findFirst({ where: { id, organizationId: ctx.orgId } });
    if (!before) throw notFound();
    await this.assertScope(ctx, body.teamId, body.projectId);
    const row = await this.prisma.db.glossary.update({ where: { id }, data: { ...body, updatedById: ctx.userId } });
    await this.audit.record({
      organizationId: ctx.orgId,
      actorId: ctx.userId,
      action: 'glossary.update',
      entityType: 'glossary',
      entityId: id,
      metadata: { before: { term: before.term, expression: before.expression, synonyms: before.synonyms, isActive: before.isActive }, after: body },
    });
    return row;
  }

  @Delete(':id')
  @OrgRoles('OWNER', 'ADMIN')
  async remove(@Org() ctx: OrgContext, @Param('id') idRaw: string) {
    const id = parseId(idRaw);
    const before = await this.prisma.db.glossary.findFirst({ where: { id, organizationId: ctx.orgId } });
    if (!before) throw notFound();
    await this.prisma.db.glossary.delete({ where: { id } });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'glossary.delete', entityType: 'glossary', entityId: id, metadata: { before: { term: before.term, expression: before.expression } } });
    return { ok: true };
  }

  private async assertScope(ctx: OrgContext, teamId?: string | null, projectId?: string | null) {
    if (teamId && !(await this.prisma.db.team.findFirst({ where: { id: teamId, organizationId: ctx.orgId } }))) {
      throw badRequest('팀을 찾을 수 없습니다.');
    }
    if (projectId && !(await this.prisma.db.project.findFirst({ where: { id: projectId, organizationId: ctx.orgId } }))) {
      throw badRequest('프로젝트를 찾을 수 없습니다.');
    }
  }
}

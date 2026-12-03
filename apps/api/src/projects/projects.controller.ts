import { Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createProjectSchema, updateProjectSchema, type CreateProjectInput } from '@workory/shared';
import { z } from 'zod';
import { AuditService } from '../common/audit.service';
import { Org, OrgRoles, type OrgContext } from '../common/context';
import { badRequest, notFound } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { ApiZodBody, parseId, ZodBody } from '../common/zod';
import { OrgGuard } from '../orgs/org.guard';

function toData<T extends Partial<CreateProjectInput>>(body: T) {
  const { plannedHours, startDate, endDate, ...rest } = body;
  return {
    ...rest,
    ...(plannedHours !== undefined ? { plannedMinutes: plannedHours * 60 } : {}),
    ...(startDate !== undefined ? { startDate: new Date(startDate) } : {}),
    ...(endDate !== undefined ? { endDate: new Date(endDate) } : {}),
  };
}

@ApiTags('projects')
@UseGuards(OrgGuard)
@Controller('orgs/:orgId/projects')
export class ProjectsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list(@Org() ctx: OrgContext, @Query('status') status?: string) {
    const statusFilter = status === 'all' ? {} : { status: { notIn: ['ARCHIVED' as const] } };
    const projects = await this.prisma.db.project.findMany({
      where: { organizationId: ctx.orgId, ...statusFilter },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
      include: { team: { select: { id: true, name: true } } },
    });
    return projects;
  }

  @Get(':projectId')
  async get(@Org() ctx: OrgContext, @Param('projectId') idRaw: string) {
    const project = await this.prisma.db.project.findFirst({ where: { id: parseId(idRaw), organizationId: ctx.orgId }, include: { team: true } });
    if (!project) throw notFound('프로젝트를 찾을 수 없습니다.');
    return project;
  }

  @Post()
  @OrgRoles('OWNER', 'ADMIN')
  @ApiZodBody(createProjectSchema)
  async create(@Org() ctx: OrgContext, @ZodBody(createProjectSchema) body: CreateProjectInput) {
    await this.assertTeam(ctx, body.teamId);
    this.assertDates(body.startDate, body.endDate);
    const project = await this.prisma.db.project.create({ data: { organizationId: ctx.orgId, ...toData(body), name: body.name, code: body.code } });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'project.create', entityType: 'project', entityId: project.id });
    return project;
  }

  @Patch(':projectId')
  @OrgRoles('OWNER', 'ADMIN')
  @ApiZodBody(updateProjectSchema)
  async update(@Org() ctx: OrgContext, @Param('projectId') idRaw: string, @ZodBody(updateProjectSchema) body: z.infer<typeof updateProjectSchema>) {
    const id = parseId(idRaw);
    const existing = await this.prisma.db.project.findFirst({ where: { id, organizationId: ctx.orgId } });
    if (!existing) throw notFound('프로젝트를 찾을 수 없습니다.');
    await this.assertTeam(ctx, body.teamId);
    this.assertDates(body.startDate, body.endDate);
    const project = await this.prisma.db.project.update({ where: { id }, data: toData(body) });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'project.update', entityType: 'project', entityId: id, metadata: { fields: Object.keys(body) } });
    return project;
  }

  private async assertTeam(ctx: OrgContext, teamId?: string) {
    if (!teamId) return;
    const team = await this.prisma.db.team.findFirst({ where: { id: teamId, organizationId: ctx.orgId } });
    if (!team) throw badRequest('팀을 찾을 수 없습니다.');
  }

  private assertDates(start?: string, end?: string) {
    if (start && end && end < start) throw badRequest('종료 예정일은 시작일 이후여야 합니다.');
  }
}

'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PROJECT_STATUS_LABELS, PROJECT_STATUSES, type ProjectStatus } from '@workory/shared';
import { FolderKanban, Plus } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { isOrgAdminRole, useOrg } from '@/lib/org';
import { useProjects } from '@/lib/queries';
import type { Project } from '@/lib/types';

const STATUS_TONE: Record<string, 'success' | 'neutral' | 'warning' | 'brand'> = {
  ACTIVE: 'success',
  PLANNED: 'brand',
  ON_HOLD: 'warning',
  COMPLETED: 'neutral',
  ARCHIVED: 'neutral',
};

function ProjectDialog({
  open,
  onClose,
  project,
}: {
  open: boolean;
  onClose: () => void;
  project: Project | null;
}) {
  const org = useOrg();
  const qc = useQueryClient();
  const [form, setForm] = useState({
    name: '',
    code: '',
    clientName: '',
    teamId: '',
    status: 'ACTIVE' as ProjectStatus,
    plannedHours: '',
    aliases: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [initFor, setInitFor] = useState<string | null>(null);
  const key = open ? (project?.id ?? 'new') : null;
  if (key !== initFor) {
    setInitFor(key);
    setError(null);
    setForm(
      project
        ? {
            name: project.name,
            code: project.code,
            clientName: project.clientName ?? '',
            teamId: project.teamId ?? '',
            status: project.status as ProjectStatus,
            plannedHours: project.plannedMinutes
              ? String(Math.round(project.plannedMinutes / 60))
              : '',
            aliases: project.aliases.join(', '),
          }
        : {
            name: '',
            code: '',
            clientName: '',
            teamId: '',
            status: 'ACTIVE',
            plannedHours: '',
            aliases: '',
          },
    );
  }
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name.trim(),
        code: form.code.trim(),
        ...(form.clientName.trim() ? { clientName: form.clientName.trim() } : {}),
        ...(form.teamId ? { teamId: form.teamId } : {}),
        status: form.status,
        ...(form.plannedHours ? { plannedHours: Number(form.plannedHours) } : {}),
        aliases: form.aliases
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
      };
      return project
        ? api(`/orgs/${org.orgId}/projects/${project.id}`, { method: 'PATCH', body })
        : api(`/orgs/${org.orgId}/projects`, { method: 'POST', body });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['projects'] });
      toast.success('프로젝트를 저장했습니다.');
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={project ? '프로젝트 수정' : '프로젝트 추가'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            취소
          </Button>
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={!form.name.trim() || !form.code.trim()}
          >
            저장
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="프로젝트명" htmlFor="p-name">
          <Input id="p-name" value={form.name} onChange={set('name')} />
        </Field>
        <Field label="코드" htmlFor="p-code" hint="영문/숫자/-/_">
          <Input id="p-code" value={form.code} onChange={set('code')} />
        </Field>
        <Field label="고객사" htmlFor="p-client">
          <Input id="p-client" value={form.clientName} onChange={set('clientName')} />
        </Field>
        <Field label="담당 팀" htmlFor="p-team">
          <Select id="p-team" value={form.teamId} onChange={set('teamId')}>
            <option value="">전체</option>
            {org.data?.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="상태" htmlFor="p-status">
          <Select id="p-status" value={form.status} onChange={set('status')}>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="계획 공수 (시간)" htmlFor="p-hours">
          <Input
            id="p-hours"
            type="number"
            min={0}
            value={form.plannedHours}
            onChange={set('plannedHours')}
          />
        </Field>
        <Field
          label="별칭"
          htmlFor="p-alias"
          hint="쉼표로 구분. 자연어 입력에서 프로젝트를 찾는 데 사용"
          className="sm:col-span-2"
        >
          <Input
            id="p-alias"
            value={form.aliases}
            onChange={set('aliases')}
            placeholder="삼성, SEC"
          />
        </Field>
      </div>
      {error && (
        <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}

export default function ProjectsPage() {
  const org = useOrg();
  const admin = isOrgAdminRole(org.data?.myRole);
  const q = useProjects(true);
  const [editing, setEditing] = useState<Project | null>(null);
  const [creating, setCreating] = useState(false);
  return (
    <div>
      <PageHeader
        title="프로젝트"
        description="업무 기록과 보고서 집계의 기준입니다."
        actions={
          admin && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> 프로젝트 추가
            </Button>
          )
        }
      />
      <Card>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={errorMessage(q.error)} />
        ) : q.data.length === 0 ? (
          <Empty
            icon={<FolderKanban className="h-6 w-6" />}
            title="프로젝트가 없습니다"
            description={
              admin
                ? '프로젝트를 추가하면 팀원이 업무를 연결할 수 있습니다.'
                : '관리자에게 프로젝트 등록을 요청하세요.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2.5 font-medium">프로젝트</th>
                  <th className="px-4 py-2.5 font-medium">고객사</th>
                  <th className="px-4 py-2.5 font-medium">팀</th>
                  <th className="px-4 py-2.5 font-medium">상태</th>
                  <th className="px-4 py-2.5 text-right font-medium">계획 공수</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {q.data.map((p) => (
                  <tr
                    key={p.id}
                    className={admin ? 'cursor-pointer hover:bg-surface-2' : undefined}
                    onClick={() => admin && setEditing(p)}
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium">{p.name}</p>
                      <p className="text-xs text-fg-3">{p.code}</p>
                    </td>
                    <td className="px-4 py-3 text-fg-2">{p.clientName ?? '-'}</td>
                    <td className="px-4 py-3 text-fg-2">{p.team?.name ?? '전체'}</td>
                    <td className="px-4 py-3">
                      <Badge tone={STATUS_TONE[p.status] ?? 'neutral'}>
                        {PROJECT_STATUS_LABELS[p.status as ProjectStatus] ?? p.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular text-fg-2">
                      {p.plannedMinutes ? `${Math.round(p.plannedMinutes / 60)}h` : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <ProjectDialog
        open={creating || !!editing}
        project={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      />
    </div>
  );
}

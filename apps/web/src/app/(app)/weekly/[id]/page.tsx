'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Download } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { BarList } from '@/components/ui/bar-list';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, Stat } from '@/components/ui/card';
import { Select } from '@/components/ui/form';
import { ErrorState, Loading } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { formatHm } from '@/lib/format';
import { useOrg } from '@/lib/org';
import type { WeeklyReport } from '@/lib/types';

function diffLabel(sec: number) {
  if (sec === 0) return '전주와 동일';
  return `전주 대비 ${sec > 0 ? '+' : '−'}${formatHm(Math.abs(sec))}`;
}

export default function WeeklyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const org = useOrg();
  const qc = useQueryClient();
  const [version, setVersion] = useState<number | null>(null);
  const q = useQuery({
    queryKey: ['weekly', org.orgId, id, version],
    queryFn: () =>
      api<WeeklyReport>(
        `/orgs/${org.orgId}/weekly-reports/${id}${version ? `?version=${version}` : ''}`,
      ),
    enabled: !!org.orgId,
  });
  const approve = useMutation({
    mutationFn: () => api(`/orgs/${org.orgId}/weekly-reports/${id}/approve`, { method: 'POST' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['weekly'] });
      await qc.invalidateQueries({ queryKey: ['weekly-list'] });
      toast.success('주간보고를 승인했습니다.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const r = q.data;
  const d = r.data;
  const exportUrl = `/api/v1/orgs/${org.orgId}/weekly-reports/${id}/export.xlsx?version=${r.version}`;

  return (
    <div>
      <button
        onClick={() => router.push('/weekly')}
        className="mb-3 flex items-center gap-1 text-sm text-fg-3 hover:text-fg"
      >
        <ArrowLeft className="h-4 w-4" /> 주간보고 목록
      </button>
      <PageHeader
        title={`${r.team.name} 주간보고`}
        description={`${r.periodStart} ~ ${r.periodEnd} · ${r.styleLabel} · v${r.version}`}
        actions={
          <>
            <StatusBadge status={r.status} />
            {r.versions.length > 1 && (
              <Select
                value={r.version}
                onChange={(e) => setVersion(Number(e.target.value))}
                className="w-24"
                aria-label="버전"
              >
                {r.versions.map((v) => (
                  <option key={v.version} value={v.version}>
                    v{v.version}
                  </option>
                ))}
              </Select>
            )}
            <a href={exportUrl} download>
              <Button variant="secondary">
                <Download className="h-4 w-4" /> Excel
              </Button>
            </a>
            {r.canManage && r.status === 'DRAFT' && r.version === r.currentVersion && (
              <Button onClick={() => approve.mutate()} loading={approve.isPending}>
                <Check className="h-4 w-4" /> 승인
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="총 업무 시간"
          value={formatHm(d.totals.totalSec)}
          sub={diffLabel(d.totals.diffSec)}
        />
        <Stat
          label="M/D"
          value={d.totals.manDays}
          sub={`1M/D = ${d.criteria.manHour.hoursPerManDay}시간`}
        />
        <Stat
          label="미제출 보고"
          value={d.missingReports.length}
          tone={d.missingReports.length ? 'warning' : 'default'}
          sub="평일 기준"
        />
        <Stat
          label="미해결 이슈"
          value={d.openIssues}
          tone={d.openIssues ? 'warning' : 'default'}
        />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader
              title="요약"
              description={
                d.narrative.provider === 'mock' || d.narrative.fallback
                  ? '확인된 보고 문장으로 규칙 기반 작성'
                  : undefined
              }
            />
            <CardBody>
              <p
                className="text-sm leading-relaxed whitespace-pre-wrap"
                data-testid="weekly-overview"
              >
                {d.narrative.overview}
              </p>
            </CardBody>
          </Card>
          {d.projects.map((p) => (
            <Card key={p.projectId ?? 'none'}>
              <CardHeader
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    {p.name}
                    {p.clientName && <Badge>{p.clientName}</Badge>}
                  </span>
                }
                description={`${formatHm(p.totalSec)} · ${p.manDays} M/D · ${diffLabel(p.totalSec - p.prevSec)}`}
              />
              <CardBody className="space-y-3">
                {p.highlights.length > 0 && (
                  <ul className="space-y-1 text-sm">
                    {p.highlights.map((h) => (
                      <li key={h} className="flex gap-1.5">
                        <span className="text-fg-3">•</span> {h}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-fg-3">
                  투입: {p.members.map((m) => `${m.name} ${formatHm(m.sec)}`).join(', ')}
                </p>
                {p.issues.length > 0 && (
                  <ul className="space-y-1 rounded-lg bg-surface-2 px-3 py-2 text-[13px]">
                    {p.issues.map((i) => (
                      <li key={i.workLogId}>
                        <span className={i.resolution ? 'text-fg-2' : 'text-warning'}>
                          {i.resolution ? '해결' : '미해결'}
                        </span>{' '}
                        · {i.text}
                        {i.resolution && <span className="text-fg-3"> → {i.resolution}</span>}
                        <span className="text-fg-3">
                          {' '}
                          ({i.userName}, {i.date.slice(5)})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          ))}
          <Card>
            <CardHeader title="차주 계획" />
            <CardBody>
              {d.nextWeekPlan.length ? (
                <ul className="list-disc pl-5 text-sm">
                  {d.nextWeekPlan.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-fg-3">{d.nextWeekPlanNote}</p>
              )}
            </CardBody>
          </Card>
        </div>
        <div className="space-y-5">
          <Card>
            <CardHeader title="팀원별 시간" />
            <CardBody>
              <BarList
                label="팀원별 업무 시간"
                items={d.members.map((m) => ({
                  key: m.userId,
                  name: `${m.name} (${m.submittedDays}일)`,
                  sec: m.totalSec,
                }))}
              />
            </CardBody>
          </Card>
          {d.missingReports.length > 0 && (
            <Card>
              <CardHeader title="미제출 일일보고" />
              <CardBody>
                <ul className="space-y-1 text-sm">
                  {d.missingReports.map((m) => (
                    <li key={`${m.userId}-${m.date}`} className="flex justify-between">
                      <span>{m.name}</span>
                      <span className="tabular text-fg-3">{m.date.slice(5)}</span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="집계 기준" />
            <CardBody className="space-y-1 text-xs text-fg-3">
              <p>포함 상태: {d.criteria.statuses.join(', ')}</p>
              <p>{d.criteria.attribution}</p>
              <p>{d.criteria.expectedDays}</p>
              <p>생성: {new Date(d.generatedAt).toLocaleString('ko-KR')}</p>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

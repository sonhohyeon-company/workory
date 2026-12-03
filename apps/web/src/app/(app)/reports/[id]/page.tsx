'use client';
import { useQuery } from '@tanstack/react-query';
import type { DailySnapshot } from '@workory/shared';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { DecisionButtons } from '@/components/reports/decision-buttons';
import { SnapshotView } from '@/components/reports/snapshot-view';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Select } from '@/components/ui/form';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { fmtDateKo, fmtDateTime } from '@/lib/format';
import { useMe, useOrg } from '@/lib/org';
import type { DailyReportDetail } from '@/lib/types';

const ACTION_LABEL: Record<string, string> = { APPROVE: '승인', REJECT: '반려' };

export default function ReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const org = useOrg();
  const me = useMe();
  const tz = org.data?.organization.timezone ?? 'Asia/Seoul';
  const [version, setVersion] = useState<number | null>(null);
  const q = useQuery({
    queryKey: ['report', org.orgId, id],
    queryFn: () => api<DailyReportDetail>(`/orgs/${org.orgId}/daily-reports/${id}`),
    enabled: !!org.orgId,
  });
  const v = useQuery({
    queryKey: ['report-version', org.orgId, id, version],
    queryFn: () =>
      api<{ snapshot: DailySnapshot }>(
        `/orgs/${org.orgId}/daily-reports/${id}/versions/${version}`,
      ),
    enabled: !!org.orgId && version !== null && version !== q.data?.currentVersion,
  });

  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const r = q.data;
  const snapshot = version !== null && version !== r.currentVersion ? v.data?.snapshot : r.snapshot;

  return (
    <div>
      <button
        onClick={() => router.back()}
        className="mb-3 flex items-center gap-1 text-sm text-fg-3 hover:text-fg"
      >
        <ArrowLeft className="h-4 w-4" /> 뒤로
      </button>
      <PageHeader
        title={`${r.user.name} · ${fmtDateKo(r.date)}`}
        description={`${r.team.name} 일일보고`}
        actions={
          <>
            <StatusBadge status={r.status} />
            {r.canDecide && <DecisionButtons reportId={r.id} userName={r.user.name} />}
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card>
          <CardHeader
            title="보고 내용"
            description={
              r.status === 'DRAFT'
                ? '제출 취소된 보고입니다. 마지막 제출본을 표시합니다.'
                : `제출 ${fmtDateTime(r.submittedAt, tz)}`
            }
            action={
              r.versions.length > 1 ? (
                <Select
                  value={version ?? r.currentVersion}
                  onChange={(e) => setVersion(Number(e.target.value))}
                  className="w-28"
                  aria-label="버전"
                >
                  {r.versions.map((x) => (
                    <option key={x.version} value={x.version}>
                      v{x.version}
                    </option>
                  ))}
                </Select>
              ) : undefined
            }
          />
          <CardBody>
            {snapshot ? (
              <SnapshotView snapshot={snapshot} />
            ) : v.isPending ? (
              <Loading />
            ) : (
              <Empty title="제출된 내용이 없습니다" />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="처리 이력" />
          <CardBody>
            {r.status === 'REJECTED' && r.decisionComment && (
              <p className="mb-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                반려 사유: {r.decisionComment}
              </p>
            )}
            <ol className="space-y-2 text-sm">
              {r.versions
                .slice()
                .reverse()
                .map((x) => (
                  <li key={`v${x.version}`} className="flex justify-between gap-2">
                    <span>v{x.version} 제출</span>
                    <span className="text-xs text-fg-3">{fmtDateTime(x.createdAt, tz)}</span>
                  </li>
                ))}
              {r.approvals.map((a) => (
                <li key={a.id} className="flex justify-between gap-2">
                  <span>
                    v{a.version} {ACTION_LABEL[a.action] ?? a.action}
                    {a.actorName ? ` · ${a.actorName}` : ''}
                  </span>
                  <span className="text-xs text-fg-3">{fmtDateTime(a.createdAt, tz)}</span>
                </li>
              ))}
            </ol>
            {r.user.id === me.data?.user.id && r.status === 'REJECTED' && (
              <Link href={`/today?date=${r.date}`} className="mt-4 block">
                <Button variant="secondary" className="w-full">
                  기록 수정하러 가기
                </Button>
              </Link>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

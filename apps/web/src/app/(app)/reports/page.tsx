'use client';
import { useQuery } from '@tanstack/react-query';
import { addDays, toLocalDate } from '@workory/shared';
import { ChevronRight, FileText } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/app/page-header';
import { StatusBadge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { fmtDateKo } from '@/lib/format';
import { useOrg } from '@/lib/org';

interface MyReport {
  id: string;
  reportDate: string;
  status: string;
  currentVersion: number;
  decisionComment: string | null;
  team: { id: string; name: string };
}

export default function MyReportsPage() {
  const org = useOrg();
  const tz = org.data?.organization.timezone ?? 'Asia/Seoul';
  const today = toLocalDate(new Date(), tz);
  const from = addDays(today, -60);
  const q = useQuery({
    queryKey: ['my-reports', org.orgId, from],
    queryFn: () =>
      api<MyReport[]>(`/orgs/${org.orgId}/daily-reports/mine?from=${from}&to=${today}`),
    enabled: !!org.orgId,
  });
  return (
    <div>
      <PageHeader title="내 보고" description="최근 60일간 제출한 일일보고" />
      <Card>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        ) : q.data.length === 0 ? (
          <Empty
            icon={<FileText className="h-6 w-6" />}
            title="제출한 보고가 없습니다"
            description="오늘 기록에서 업무를 기록하고 제출하세요."
          />
        ) : (
          <ul className="divide-y divide-border">
            {q.data.map((r) => {
              const date = r.reportDate.slice(0, 10);
              return (
                <li key={r.id}>
                  <Link
                    href={r.status === 'DRAFT' ? `/today?date=${date}` : `/reports/${r.id}`}
                    className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{fmtDateKo(date)}</p>
                      <p className="truncate text-xs text-fg-3">
                        {r.team.name} · v{r.currentVersion}
                        {r.status === 'REJECTED' && r.decisionComment
                          ? ` · 반려: ${r.decisionComment}`
                          : ''}
                      </p>
                    </div>
                    <StatusBadge status={r.status} />
                    <ChevronRight className="h-4 w-4 text-fg-3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

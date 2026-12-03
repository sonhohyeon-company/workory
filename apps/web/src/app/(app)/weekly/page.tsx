'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  addDays,
  REPORT_STYLE_LABELS,
  REPORT_STYLES,
  toLocalDate,
  weekStartOf,
  type ReportStyle,
} from '@workory/shared';
import { CalendarCheck2, ChevronRight, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { TeamSelect } from '@/components/app/team-select';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/form';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { useSelectedTeam } from '@/lib/team';
import type { WeeklyReport } from '@/lib/types';

interface WeeklyRow {
  id: string;
  periodStart: string;
  periodEnd: string;
  status: string;
  currentVersion: number;
}

export default function WeeklyPage() {
  const router = useRouter();
  const { teams, teamId, setTeamId, org } = useSelectedTeam();
  const tz = org.data?.organization.timezone ?? 'Asia/Seoul';
  const today = toLocalDate(new Date(), tz);
  const lastWeek = weekStartOf(addDays(today, -7));
  const [weekStart, setWeekStart] = useState(lastWeek);
  const [style, setStyle] = useState<ReportStyle>('CONCISE');
  const [includeSubmitted, setIncludeSubmitted] = useState(true);
  const role = org.data?.myRole;
  const canGenerate =
    !!teamId &&
    (role === 'OWNER' || role === 'ADMIN' || (org.data?.managedTeamIds.includes(teamId) ?? false));

  const list = useQuery({
    queryKey: ['weekly-list', org.orgId, teamId],
    queryFn: () => api<WeeklyRow[]>(`/orgs/${org.orgId}/teams/${teamId}/weekly-reports`),
    enabled: !!org.orgId && !!teamId,
  });
  const generate = useMutation({
    mutationFn: () =>
      api<WeeklyReport>(`/orgs/${org.orgId}/weekly-reports/generate`, {
        method: 'POST',
        body: { teamId, weekStart: weekStartOf(weekStart), style, includeSubmitted },
        idempotent: true,
      }),
    onSuccess: (r) => {
      toast.success(`주간보고 v${r.version}를 생성했습니다.`);
      router.push(`/weekly/${r.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!teamId)
    return (
      <Empty icon={<CalendarCheck2 className="h-6 w-6" />} title="조회할 수 있는 팀이 없습니다" />
    );

  return (
    <div>
      <PageHeader
        title="주간보고"
        description="제출·승인된 일일보고만으로 집계합니다."
        actions={<TeamSelect teams={teams} value={teamId} onChange={setTeamId} />}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader title="보고서 목록" />
          {list.isPending ? (
            <Loading />
          ) : list.isError ? (
            <ErrorState message={errorMessage(list.error)} />
          ) : list.data.length === 0 ? (
            <Empty
              title="아직 생성된 주간보고가 없습니다"
              description={canGenerate ? '오른쪽에서 주간보고를 생성하세요.' : undefined}
            />
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {list.data.map((w) => (
                <li key={w.id}>
                  <Link
                    href={`/weekly/${w.id}`}
                    className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2"
                  >
                    <div className="flex-1">
                      <p className="text-sm font-medium tabular">
                        {w.periodStart.slice(0, 10)} ~ {w.periodEnd.slice(0, 10)}
                      </p>
                      <p className="text-xs text-fg-3">v{w.currentVersion}</p>
                    </div>
                    <StatusBadge status={w.status} />
                    <ChevronRight className="h-4 w-4 text-fg-3" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {canGenerate && (
          <Card className="lg:self-start">
            <CardHeader
              title="주간보고 생성"
              description="같은 주를 다시 생성하면 새 버전으로 저장됩니다."
            />
            <CardBody className="space-y-3">
              <Field label="주 (월요일 시작)" htmlFor="week">
                <Input
                  id="week"
                  type="date"
                  value={weekStart}
                  max={today}
                  onChange={(e) => e.target.value && setWeekStart(weekStartOf(e.target.value))}
                />
              </Field>
              <Field label="스타일" htmlFor="style">
                <Select
                  id="style"
                  value={style}
                  onChange={(e) => setStyle(e.target.value as ReportStyle)}
                >
                  {REPORT_STYLES.map((s) => (
                    <option key={s} value={s}>
                      {REPORT_STYLE_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={includeSubmitted}
                  onChange={(e) => setIncludeSubmitted(e.target.checked)}
                  className="h-4 w-4 accent-[var(--brand)]"
                />
                승인 대기(제출) 보고 포함
              </label>
              <Button
                className="w-full"
                onClick={() => generate.mutate()}
                loading={generate.isPending}
                data-testid="generate-weekly"
              >
                <Sparkles className="h-4 w-4" /> 생성
              </Button>
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}

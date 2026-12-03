'use client';
import { useQuery } from '@tanstack/react-query';
import { addDays, toLocalDate } from '@workory/shared';
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { TeamSelect } from '@/components/app/team-select';
import { DecisionButtons } from '@/components/reports/decision-buttons';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { BarList } from '@/components/ui/bar-list';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, Stat } from '@/components/ui/card';
import { Input } from '@/components/ui/form';
import { Empty, ErrorState, Loading } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtDateKo, formatHm } from '@/lib/format';
import { useMe } from '@/lib/org';
import { useSelectedTeam } from '@/lib/team';
import type { Dashboard, TeamDayStatus } from '@/lib/types';

interface Pending {
  id: string;
  reportDate: string;
  user: { id: string; name: string };
  versions: Array<{ totalSec: number }>;
}

export default function TeamPage() {
  const { teams, teamId, setTeamId, org } = useSelectedTeam();
  const me = useMe();
  const tz = org.data?.organization.timezone ?? 'Asia/Seoul';
  const today = toLocalDate(new Date(), tz);
  const [date, setDate] = useState(today);
  const [open, setOpen] = useState<string | null>(null);
  const enabled = !!org.orgId && !!teamId;

  const dash = useQuery({
    queryKey: ['dashboard', org.orgId, teamId, date],
    queryFn: () => api<Dashboard>(`/orgs/${org.orgId}/teams/${teamId}/dashboard?date=${date}`),
    enabled,
  });
  const status = useQuery({
    queryKey: ['team-status', org.orgId, teamId, date],
    queryFn: () =>
      api<TeamDayStatus>(`/orgs/${org.orgId}/teams/${teamId}/daily-reports?date=${date}`),
    enabled,
  });
  const pending = useQuery({
    queryKey: ['pending', org.orgId, teamId],
    queryFn: () => api<Pending[]>(`/orgs/${org.orgId}/teams/${teamId}/daily-reports/pending`),
    enabled,
  });

  if (!teamId) return <Empty icon={<Users className="h-6 w-6" />} title="관리하는 팀이 없습니다" />;
  const d = dash.data;

  return (
    <div>
      <PageHeader
        title="팀 현황"
        description={d ? `${fmtDateKo(date)} · ${d.dataNote}` : fmtDateKo(date)}
        actions={
          <>
            <TeamSelect teams={teams} value={teamId} onChange={setTeamId} />
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                aria-label="이전 날"
                onClick={() => setDate(addDays(date, -1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Input
                type="date"
                value={date}
                max={today}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="w-40"
                aria-label="날짜"
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label="다음 날"
                disabled={date >= today}
                onClick={() => setDate(addDays(date, 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </>
        }
      />

      {dash.isError ? (
        <ErrorState message={errorMessage(dash.error)} onRetry={() => dash.refetch()} />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="보고 제출"
            value={d ? `${d.submittedCount}/${d.memberCount}` : '–'}
            sub={d && d.notSubmitted.length ? `미제출 ${d.notSubmitted.length}명` : '전원 제출'}
            tone={d && d.notSubmitted.length ? 'warning' : 'default'}
          />
          <Stat
            label="승인 대기"
            value={d?.pendingApprovalCount ?? '–'}
            tone={d?.pendingApprovalCount ? 'warning' : 'default'}
          />
          <Stat
            label="해당일 업무 시간"
            value={d ? formatHm(d.dayTotalSec) : '–'}
            sub="제출·승인 기준"
          />
          <Stat
            label="주간 누적"
            value={d ? formatHm(d.weekTotalSec) : '–'}
            sub={d ? `${d.week.start.slice(5)} ~ ${d.week.end.slice(5)}` : undefined}
          />
        </div>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader
              title="팀원별 보고"
              description="제출된 보고의 전문 문장을 표시합니다. 원문은 펼쳐서 확인하세요."
            />
            <CardBody>
              {status.isPending ? (
                <Loading />
              ) : status.isError ? (
                <ErrorState message={errorMessage(status.error)} />
              ) : (
                <ul className="divide-y divide-border" data-testid="team-members">
                  {status.data.members.map((m) => {
                    const expanded = open === m.user.id;
                    return (
                      <li key={m.user.id} className="py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            onClick={() => setOpen(expanded ? null : m.user.id)}
                            aria-expanded={expanded}
                            disabled={m.items.length === 0}
                          >
                            <ChevronDown
                              className={cn(
                                'h-4 w-4 shrink-0 text-fg-3 transition-transform',
                                expanded && 'rotate-180',
                                m.items.length === 0 && 'opacity-0',
                              )}
                            />
                            <span className="font-medium">{m.user.name}</span>
                            {m.teamRole === 'MANAGER' && <Badge>팀장</Badge>}
                            <StatusBadge status={m.status} />
                            {m.totalSec > 0 && (
                              <span className="text-sm tabular text-fg-3">
                                {formatHm(m.totalSec)}
                              </span>
                            )}
                          </button>
                          {m.reportId && (
                            <Link
                              href={`/reports/${m.reportId}`}
                              className="text-[13px] text-brand hover:underline"
                            >
                              상세
                            </Link>
                          )}
                          {m.reportId &&
                            m.status === 'SUBMITTED' &&
                            m.user.id !== me.data?.user.id && (
                              <DecisionButtons
                                reportId={m.reportId}
                                userName={m.user.name}
                                size="sm"
                              />
                            )}
                        </div>
                        {!expanded && m.items.length > 0 && (
                          <p className="mt-1 truncate pl-6 text-[13px] text-fg-2">
                            {m.items
                              .flatMap((i) => (i.bullets.length ? i.bullets : [i.rawText]))
                              .slice(0, 2)
                              .join(' · ')}
                          </p>
                        )}
                        {expanded && (
                          <ul className="mt-2 space-y-2 pl-6">
                            {m.items.map((it, idx) => (
                              <li key={idx} className="text-sm">
                                <p className="text-xs text-fg-3">
                                  <span className="tabular">
                                    {it.start}–{it.end}
                                  </span>
                                  {it.project ? ` · ${it.project}` : ''}
                                </p>
                                {(it.bullets.length ? it.bullets : [it.rawText]).map((b) => (
                                  <p key={b}>• {b}</p>
                                ))}
                                {it.issue && (
                                  <p className="text-[13px] text-danger">이슈: {it.issue}</p>
                                )}
                                <details>
                                  <summary className="cursor-pointer text-xs text-fg-3">
                                    입력 원문
                                  </summary>
                                  <p className="text-[13px] text-fg-2">
                                    {it.rawText || '(내용 없음)'}
                                  </p>
                                </details>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="이번 주 프로젝트별 시간" description="제출·승인된 보고 기준" />
            <CardBody>
              {d ? (
                <BarList
                  label="프로젝트별 업무 시간"
                  items={d.byProject.map((p) => ({ key: p.name, name: p.name, sec: p.sec }))}
                />
              ) : (
                <Loading />
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="승인 대기" description="최근 60일" />
            <CardBody>
              {pending.data?.length ? (
                <ul className="space-y-2" data-testid="pending-list">
                  {pending.data.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/reports/${p.id}`}
                        className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2"
                      >
                        <span>
                          {p.user.name}{' '}
                          <span className="text-fg-3">· {p.reportDate.slice(5, 10)}</span>
                        </span>
                        <span className="tabular text-fg-3">
                          {formatHm(p.versions[0]?.totalSec ?? 0)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-fg-3">승인 대기 중인 보고가 없습니다.</p>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="이번 주 팀원별 시간" />
            <CardBody>
              {d ? (
                <BarList
                  label="팀원별 업무 시간"
                  items={d.byMember.map((m) => ({ key: m.userId, name: m.name, sec: m.sec }))}
                />
              ) : (
                <Loading />
              )}
            </CardBody>
          </Card>
          {d && d.issues.length > 0 && (
            <Card>
              <CardHeader title="이번 주 이슈" />
              <CardBody>
                <ul className="space-y-2 text-sm">
                  {d.issues.map((i, idx) => (
                    <li key={idx}>
                      <p className="flex gap-1.5">
                        <AlertTriangle
                          className={cn(
                            'mt-0.5 h-3.5 w-3.5 shrink-0',
                            i.resolution ? 'text-fg-3' : 'text-warning',
                          )}
                        />
                        <span>{i.text}</span>
                      </p>
                      <p className="pl-5 text-xs text-fg-3">
                        {i.userName} · {i.date.slice(5)} {i.project ? `· ${i.project}` : ''} ·{' '}
                        {i.resolution ? '해결' : '미해결'}
                      </p>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
          {d?.latestWeekly && (
            <Link href={`/weekly/${d.latestWeekly.id}`}>
              <Card className="px-4 py-3 text-sm hover:bg-surface-2">
                최근 주간보고 · {d.latestWeekly.periodStart} 주{' '}
                <StatusBadge status={d.latestWeekly.status} />
              </Card>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

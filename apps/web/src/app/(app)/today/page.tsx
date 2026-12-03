'use client';
import { useMutation } from '@tanstack/react-query';
import { addDays, dayOfWeek, toLocalDate } from '@workory/shared';
import { ChevronLeft, ChevronRight, Copy, Plus } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { LogDialog } from '@/components/today/log-dialog';
import { LogList } from '@/components/today/log-list';
import { NaturalInput } from '@/components/today/natural-input';
import { SubmitPanel } from '@/components/today/submit-panel';
import { TimerCard } from '@/components/today/timer-card';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/form';
import { ErrorState, Loading } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { fmtDateKo, formatHm } from '@/lib/format';
import { useOrg } from '@/lib/org';
import { useDay, useInvalidateWork } from '@/lib/queries';

function prevWorkday(date: string) {
  let d = addDays(date, -1);
  while (dayOfWeek(d) === 0 || dayOfWeek(d) === 6) d = addDays(d, -1);
  return d;
}

function TodayInner() {
  const router = useRouter();
  const params = useSearchParams();
  const org = useOrg();
  const tz = org.data?.organization.timezone ?? 'Asia/Seoul';
  const today = toLocalDate(new Date(), tz);
  const date =
    params.get('date') && /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '')
      ? (params.get('date') as string)
      : today;
  const day = useDay(date);
  const invalidate = useInvalidateWork();
  const [adding, setAdding] = useState(false);
  const go = (d: string) => router.replace(d === today ? '/today' : `/today?date=${d}`);

  const copy = useMutation({
    mutationFn: () =>
      api<{ created: number } | unknown[]>(`/orgs/${org.orgId}/work-logs/copy`, {
        method: 'POST',
        body: { fromDate: prevWorkday(date), toDate: date },
        idempotent: true,
      }),
    onSuccess: async () => {
      await invalidate();
      toast.success(
        '이전 근무일 기록을 복사했습니다. 실제 수행 여부와 보고 문장을 다시 확인하세요.',
      );
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const locked = day.data?.locked ?? false;
  const isToday = date === today;
  const isFuture = date > today;

  return (
    <div>
      <PageHeader
        title={isToday ? '오늘 기록' : '업무 기록'}
        description={fmtDateKo(date)}
        actions={
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="이전 날"
              onClick={() => go(addDays(date, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Input
              type="date"
              value={date}
              max={addDays(today, 7)}
              onChange={(e) => e.target.value && go(e.target.value)}
              className="w-40"
              aria-label="날짜 선택"
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label="다음 날"
              onClick={() => go(addDays(date, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            {!isToday && (
              <Button variant="secondary" size="sm" onClick={() => go(today)}>
                오늘
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {isToday && <TimerCard timezone={tz} />}

          <Card>
            <CardHeader
              title="기록"
              description={
                day.data
                  ? `업무 ${formatHm(day.data.totalWorkSec)} · ${day.data.logs.length}건`
                  : undefined
              }
              action={
                !locked && !isFuture ? (
                  <>
                    {day.data?.logs.length === 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => copy.mutate()}
                        loading={copy.isPending}
                      >
                        <Copy className="h-3.5 w-3.5" /> 이전 근무일 복사
                      </Button>
                    )}
                    <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
                      <Plus className="h-3.5 w-3.5" /> 직접 입력
                    </Button>
                  </>
                ) : undefined
              }
            />
            <CardBody>
              {day.isPending ? (
                <Loading />
              ) : day.isError ? (
                <ErrorState message={errorMessage(day.error)} onRetry={() => day.refetch()} />
              ) : (
                <LogList day={day.data} timezone={tz} />
              )}
            </CardBody>
          </Card>

          {!locked && !isFuture && <NaturalInput date={date} timezone={tz} />}
        </div>

        <div className="space-y-5 lg:sticky lg:top-6 lg:self-start">
          {day.data && <SubmitPanel day={day.data} isFuture={isFuture} />}
          {day.data && day.data.byProject.length > 0 && (
            <Card>
              <CardHeader title="프로젝트별 시간" />
              <CardBody>
                <ul className="space-y-2">
                  {day.data.byProject.map((p) => (
                    <li key={p.projectId ?? 'none'}>
                      <div className="flex justify-between text-sm">
                        <span className="truncate">{p.name}</span>
                        <span className="tabular text-fg-2">{formatHm(p.sec)}</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-surface-2">
                        <div
                          className="h-1.5 rounded-full bg-brand"
                          style={{
                            width: `${Math.min(100, (p.sec / Math.max(1, day.data.totalWorkSec)) * 100)}%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
        </div>
      </div>
      <LogDialog open={adding} onClose={() => setAdding(false)} date={date} timezone={tz} />
    </div>
  );
}

export default function TodayPage() {
  return (
    <Suspense fallback={<Loading />}>
      <TodayInner />
    </Suspense>
  );
}

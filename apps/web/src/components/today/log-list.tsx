'use client';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Clock, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Empty } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtTime, formatHm } from '@/lib/format';
import { useCurrentOrgId } from '@/lib/org';
import { useInvalidateWork } from '@/lib/queries';
import type { DaySummary, WorkLog } from '@/lib/types';
import { LogDialog } from './log-dialog';
import { ReportTextDialog } from './report-text-dialog';

export function LogList({ day, timezone }: { day: DaySummary; timezone: string }) {
  const orgId = useCurrentOrgId();
  const invalidate = useInvalidateWork();
  const [editing, setEditing] = useState<WorkLog | null>(null);
  const [reporting, setReporting] = useState<WorkLog | null>(null);
  const [deleting, setDeleting] = useState<WorkLog | null>(null);
  const overlapIds = new Set(day.overlaps.flatMap((o) => [o.aId, o.bId]));
  const missing = new Set(day.missingProjectLogIds);

  const remove = useMutation({
    mutationFn: (id: string) => api(`/orgs/${orgId}/work-logs/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await invalidate();
      toast.success('기록을 삭제했습니다.');
      setDeleting(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (day.logs.length === 0) {
    return (
      <Empty
        icon={<Clock className="h-6 w-6" />}
        title="아직 기록이 없습니다"
        description="타이머로 시작하거나, 한 번에 입력하거나, 직접 입력하세요."
      />
    );
  }

  // 빈 시간(15분 이상)을 기록 사이에 표시
  const gapAfter = new Map<string, number>();
  const ended = day.logs.filter((l) => l.endedAt);
  for (const g of day.gaps) {
    const prev = [...ended]
      .reverse()
      .find((l) => new Date(l.endedAt as string).getTime() <= new Date(g.start).getTime() + 1000);
    if (prev) gapAfter.set(prev.id, g.durationSec);
  }

  return (
    <>
      <ol className="space-y-2" data-testid="log-list">
        {day.logs.map((log) => {
          const isBreak = log.kind === 'BREAK';
          const confirmed = !!log.reportConfirmedAt;
          const editable = !day.locked && !log.running;
          return (
            <Fragment key={log.id}>
              <li
                className={cn(
                  'rounded-xl border bg-surface p-3.5 sm:p-4',
                  log.running
                    ? 'border-running/50'
                    : overlapIds.has(log.id)
                      ? 'border-danger/50'
                      : 'border-border',
                  isBreak && 'bg-surface-2/60',
                )}
                data-testid="log-item"
              >
                <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                  <div className="w-24 shrink-0 tabular">
                    <p className="text-sm font-medium">
                      {fmtTime(log.startedAt, timezone)}–
                      {log.running ? '진행 중' : fmtTime(log.endedAt, timezone)}
                    </p>
                    <p className="text-xs text-fg-3">{formatHm(log.elapsedSec)}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isBreak ? (
                        <Badge>휴식</Badge>
                      ) : log.project ? (
                        <Badge tone="brand">{log.project.name}</Badge>
                      ) : (
                        <Badge tone="warning">프로젝트 미지정</Badge>
                      )}
                      {log.running && <Badge tone="running">진행 중</Badge>}
                      {overlapIds.has(log.id) && <Badge tone="danger">시간 겹침</Badge>}
                      {!isBreak &&
                        !log.running &&
                        (confirmed ? (
                          <Badge tone="success">
                            <CheckCircle2 className="h-3 w-3" /> 문장 확인
                          </Badge>
                        ) : (
                          <Badge tone="warning">문장 미확인</Badge>
                        ))}
                    </div>
                    <p className={cn('mt-1 text-sm', confirmed ? 'text-fg-3' : 'text-fg')}>
                      {log.rawText || <span className="text-fg-3">(내용 없음)</span>}
                    </p>
                    {confirmed && log.reportBullets.length > 0 && (
                      <ul
                        className="mt-1.5 space-y-0.5 text-sm text-fg"
                        data-testid="report-bullets"
                      >
                        {log.reportBullets.map((b) => (
                          <li key={b} className="flex gap-1.5">
                            <span className="text-fg-3">•</span> {b}
                          </li>
                        ))}
                      </ul>
                    )}
                    {log.issue && (
                      <p className="mt-1.5 text-[13px] text-fg-2">
                        <span className="font-medium text-danger">이슈</span> {log.issue}
                        {log.resolution && <span className="text-fg-3"> → {log.resolution}</span>}
                      </p>
                    )}
                  </div>
                  {editable && (
                    <div className="flex items-center gap-1">
                      {!isBreak && (
                        <Button
                          size="sm"
                          variant={confirmed ? 'ghost' : 'primary'}
                          onClick={() => setReporting(log)}
                          data-testid="open-report-text"
                        >
                          <Sparkles className="h-3.5 w-3.5" />{' '}
                          {confirmed ? '문장 수정' : '보고 문장'}
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="기록 수정"
                        onClick={() => setEditing(log)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="기록 삭제"
                        onClick={() => setDeleting(log)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
                {missing.has(log.id) && !log.running && editable && (
                  <p className="mt-2 text-xs text-warning">제출하려면 프로젝트를 지정하세요.</p>
                )}
              </li>
              {gapAfter.has(log.id) && (
                <li
                  className="flex items-center gap-2 px-2 text-xs text-fg-3"
                  aria-label="기록 없는 시간"
                >
                  <span className="h-px flex-1 bg-border" /> 기록 없음{' '}
                  {formatHm(gapAfter.get(log.id) ?? 0)} <span className="h-px flex-1 bg-border" />
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>

      {reporting && (
        <ReportTextDialog
          open={!!reporting}
          log={reporting}
          timezone={timezone}
          onClose={() => setReporting(null)}
        />
      )}
      <LogDialog
        open={!!editing}
        log={editing}
        date={day.date}
        timezone={timezone}
        onClose={() => setEditing(null)}
      />
      <Dialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="기록 삭제"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              취소
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() => deleting && remove.mutate(deleting.id)}
            >
              삭제
            </Button>
          </>
        }
      >
        <p className="text-sm text-fg-2">이 기록을 삭제할까요? 삭제 이력은 남습니다.</p>
      </Dialog>
    </>
  );
}

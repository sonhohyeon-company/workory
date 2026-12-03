'use client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Lock, Send, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Textarea } from '@/components/ui/form';
import { toast } from '@/components/ui/toast';
import { api, ApiError, errorMessage } from '@/lib/api';
import { formatHm } from '@/lib/format';
import { useCurrentOrgId } from '@/lib/org';
import { useInvalidateWork } from '@/lib/queries';
import type { DaySummary, Problem } from '@/lib/types';

export function SubmitPanel({ day, isFuture }: { day: DaySummary; isFuture: boolean }) {
  const orgId = useCurrentOrgId();
  const invalidate = useInvalidateWork();
  const [note, setNote] = useState('');
  const status = day.report?.status ?? 'DRAFT';
  const canSubmit = !day.locked && !isFuture;

  const precheck = useQuery({
    queryKey: [
      'precheck',
      orgId,
      day.date,
      day.logs.length,
      day.unconfirmedLogIds.length,
      day.missingProjectLogIds.length,
      day.overlaps.length,
      !!day.running,
    ],
    queryFn: () =>
      api<{ ok: boolean; problems: Problem[] }>(
        `/orgs/${orgId}/daily-reports/precheck?date=${day.date}`,
      ),
    enabled: !!orgId && canSubmit,
  });

  const submit = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/daily-reports/submit`, {
        method: 'POST',
        body: { date: day.date, ...(note.trim() ? { note: note.trim() } : {}) },
        idempotent: true,
      }),
    onSuccess: async () => {
      await invalidate();
      setNote('');
      toast.success('일일보고를 제출했습니다.');
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'PRECHECK_FAILED') precheck.refetch();
      toast.error(errorMessage(e));
    },
  });
  const withdraw = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/daily-reports/withdraw`, { method: 'POST', body: { date: day.date } }),
    onSuccess: async () => {
      await invalidate();
      toast.success('제출을 취소했습니다. 수정 후 다시 제출하세요.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const problems = precheck.data?.problems ?? [];
  return (
    <Card>
      <CardHeader
        title="일일보고"
        description={`업무 ${formatHm(day.totalWorkSec)}${day.totalBreakSec ? ` · 휴식 ${formatHm(day.totalBreakSec)}` : ''}`}
        action={<StatusBadge status={status} />}
      />
      <CardBody className="space-y-3">
        {status === 'REJECTED' && day.report?.decisionComment && (
          <div className="rounded-lg bg-danger-soft px-3.5 py-2.5 text-sm text-danger">
            <p className="font-medium">반려 사유</p>
            <p className="mt-0.5">{day.report.decisionComment}</p>
          </div>
        )}
        {day.locked ? (
          <div className="space-y-3">
            <p className="flex items-center gap-1.5 text-sm text-fg-2">
              <Lock className="h-4 w-4" />{' '}
              {status === 'APPROVED'
                ? '승인된 보고입니다. 기록이 잠겨 있습니다.'
                : '제출된 보고입니다. 수정하려면 제출을 취소하세요.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {day.report && (
                <Link href={`/reports/${day.report.id}`}>
                  <Button variant="secondary" size="sm">
                    보고서 보기
                  </Button>
                </Link>
              )}
              {status === 'SUBMITTED' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => withdraw.mutate()}
                  loading={withdraw.isPending}
                >
                  <Undo2 className="h-4 w-4" /> 제출 취소
                </Button>
              )}
            </div>
          </div>
        ) : isFuture ? (
          <p className="text-sm text-fg-3">미래 날짜는 제출할 수 없습니다.</p>
        ) : (
          <>
            {problems.length > 0 ? (
              <ul className="space-y-1.5" aria-label="제출 전 점검" data-testid="precheck-problems">
                {problems.map((p) => (
                  <li key={p.code} className="flex gap-2 text-[13px] text-warning">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {p.message}
                      {p.workLogIds?.length ? ` (${p.workLogIds.length}건)` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            ) : precheck.data?.ok ? (
              <p className="flex items-center gap-1.5 text-[13px] text-success">
                <CheckCircle2 className="h-4 w-4" /> 제출 준비가 되었습니다.
              </p>
            ) : null}
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="팀장에게 남길 메모 (선택)"
              maxLength={2000}
              className="min-h-16"
              aria-label="보고 메모"
            />
            <Button
              className="w-full"
              onClick={() => submit.mutate()}
              loading={submit.isPending}
              disabled={!precheck.data?.ok}
              data-testid="submit-daily"
            >
              <Send className="h-4 w-4" /> {status === 'REJECTED' ? '다시 제출' : '제출하기'}
            </Button>
            <p className="text-xs text-fg-3">
              제출하면 그날 기록이 잠기며, 팀장은 제출된 내용만 볼 수 있습니다.
            </p>
          </>
        )}
      </CardBody>
    </Card>
  );
}

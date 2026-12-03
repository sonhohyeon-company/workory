'use client';
import { useMutation } from '@tanstack/react-query';
import { zonedToUtc, toLocalTime } from '@workory/shared';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { useCurrentOrgId } from '@/lib/org';
import { useInvalidateWork } from '@/lib/queries';
import type { WorkLog } from '@/lib/types';
import { ProjectSelect } from './project-select';

/** 수동 입력 / 기록 수정. 자정을 넘는 종료 시각은 다음 날로 계산한다. */
export function LogDialog({
  open,
  onClose,
  date,
  timezone,
  log,
}: {
  open: boolean;
  onClose: () => void;
  date: string;
  timezone: string;
  log?: WorkLog | null;
}) {
  const orgId = useCurrentOrgId();
  const invalidate = useInvalidateWork();
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('10:00');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [kind, setKind] = useState<'WORK' | 'BREAK'>('WORK');
  const [rawText, setRawText] = useState('');
  const [issue, setIssue] = useState('');
  const [resolution, setResolution] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (log) {
      setStart(toLocalTime(new Date(log.startedAt), timezone));
      setEnd(log.endedAt ? toLocalTime(new Date(log.endedAt), timezone) : '');
      setProjectId(log.projectId);
      setKind(log.kind);
      setRawText(log.rawText);
      setIssue(log.issue ?? '');
      setResolution(log.resolution ?? '');
    } else {
      setStart('09:00');
      setEnd('10:00');
      setProjectId(null);
      setKind('WORK');
      setRawText('');
      setIssue('');
      setResolution('');
    }
  }, [open, log, timezone]);

  const save = useMutation({
    mutationFn: () => {
      const baseDate = log?.localDate ?? date;
      const startedAt = zonedToUtc(baseDate, start, timezone);
      let endedAt = zonedToUtc(baseDate, end, timezone);
      if (endedAt <= startedAt) endedAt = new Date(endedAt.getTime() + 24 * 3600 * 1000);
      const body = {
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString(),
        projectId,
        kind,
        rawText: rawText.trim(),
        ...(log
          ? { issue: issue.trim() || null, resolution: resolution.trim() || null }
          : {
              ...(issue.trim() ? { issue: issue.trim() } : {}),
              ...(resolution.trim() ? { resolution: resolution.trim() } : {}),
            }),
      };
      return log
        ? api(`/orgs/${orgId}/work-logs/${log.id}`, { method: 'PATCH', body })
        : api(`/orgs/${orgId}/work-logs`, { method: 'POST', body, idempotent: true });
    },
    onSuccess: async () => {
      await invalidate();
      toast.success(log ? '기록을 수정했습니다.' : '기록을 추가했습니다.');
      onClose();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const runningEdit = log && !log.endedAt;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={log ? '기록 수정' : '기록 직접 입력'}
      description={
        log?.reportConfirmedAt
          ? '내용을 바꾸면 보고 문장을 다시 확인해야 할 수 있습니다.'
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            취소
          </Button>
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={!!runningEdit || !start || !end}
          >
            저장
          </Button>
        </>
      }
    >
      {runningEdit ? (
        <p className="text-sm text-fg-2">실행 중인 업무는 종료한 뒤 수정할 수 있습니다.</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Field label="시작" htmlFor="log-start">
              <Input
                id="log-start"
                type="time"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                required
              />
            </Field>
            <Field label="종료" htmlFor="log-end">
              <Input
                id="log-end"
                type="time"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                required
              />
            </Field>
            <Field label="구분" htmlFor="log-kind">
              <Select
                id="log-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as 'WORK' | 'BREAK')}
              >
                <option value="WORK">업무</option>
                <option value="BREAK">휴식</option>
              </Select>
            </Field>
          </div>
          {kind === 'WORK' && (
            <Field label="프로젝트" htmlFor="log-project">
              <ProjectSelect id="log-project" value={projectId} onChange={setProjectId} />
            </Field>
          )}
          <Field
            label="업무 내용"
            htmlFor="log-text"
            hint="키워드만 입력해도 됩니다. 예: 삼성전자 패치 지원"
          >
            <Input
              id="log-text"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              maxLength={2000}
            />
          </Field>
          {kind === 'WORK' && (
            <details className="rounded-lg border border-border px-3 py-2">
              <summary className="cursor-pointer text-[13px] font-medium text-fg-2">
                이슈·해결 내용 (선택)
              </summary>
              <div className="mt-3 space-y-3 pb-1">
                <Field label="이슈" htmlFor="log-issue">
                  <Textarea
                    id="log-issue"
                    value={issue}
                    onChange={(e) => setIssue(e.target.value)}
                    maxLength={2000}
                    className="min-h-16"
                  />
                </Field>
                <Field
                  label="해결/조치"
                  htmlFor="log-resolution"
                  hint="해결되지 않았다면 비워두세요."
                >
                  <Textarea
                    id="log-resolution"
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value)}
                    maxLength={2000}
                    className="min-h-16"
                  />
                </Field>
              </div>
            </details>
          )}
          {error && (
            <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
